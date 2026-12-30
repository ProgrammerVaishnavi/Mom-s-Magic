-- ============================================================================
-- Mom's Magic — Migration 006: Admin Dashboard Upgrades & Image Storage
-- STATUS: READY FOR OWNER REVIEW — NOT YET APPLIED TO LIVE SUPABASE.
-- Non-breaking, idempotent migration (preserves all existing tables & data).
-- Run this in Supabase Dashboard → SQL Editor → New query → Run.
--
-- Phase 2 Safety Fixes & Hardening:
--   1. Adds `daily_tiffin_menus.status` nullable first, then safely backfills:
--        - active = false                                  -> 'unavailable'
--        - active = true with empty items/delivery_slots   -> 'draft'
--        - active = true with items AND delivery_slots     -> 'published'
--      Legacy incomplete menus are preserved intact but hidden from public.
--   2. Updates RLS policy `daily_tiffin_public_read` so public users CANNOT
--      read 'draft' or 'unavailable' rows even if active = true.
--   3. Expands allowed daily menu slots to all 6 sections (preserves 4 slots).
--   4. Scopes atomic `available_portions` reservation (`FOR UPDATE`) STRICTLY
--      to `one-day` subscriptions where `start_date = menu_date`, recording
--      `"portion_reserved": true` in the saved slot snapshot.
--      - Weekly & monthly subscriptions DO NOT decrement a single menu_date's
--        portions (multi-day portion tracking requires a future
--        `tiffin_deliveries` per-date table — out of scope for 006).
--      - `cancel_tiffin_subscription` restores +1 ONLY for slots flagged
--        `"portion_reserved": true` (no double-restore or inflation).
--   5. Rejects ordering any slot with missing `items` or `delivery_slots`.
--   6. Hardens `search_path = public, pg_temp` and revokes default PUBLIC/anon
--      EXECUTE on authenticated-only customer RPCs.
--   7. Creates/updates public-read, admin-write-only `menu-images` Storage bucket
--      (5 MB max, image/jpeg, image/png, image/webp).
-- ============================================================================

-- 1. Optional metadata columns on existing tables (zero duplicate tables)
alter table public.dishes
  add column if not exists prep_time text,
  add column if not exists serving_size text;

alter table public.orders
  add column if not exists cancel_reason text;

alter table public.daily_tiffin_menus
  add column if not exists description text default '',
  add column if not exists image_url text,
  add column if not exists available_portions integer check (available_portions is null or available_portions >= 0);

-- Add `status` nullable first so legacy rows backfill accurately without losing state
alter table public.daily_tiffin_menus
  add column if not exists status text;

update public.daily_tiffin_menus
set status = case
  when not active then 'unavailable'
  when jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then 'draft'
  when jsonb_typeof(delivery_slots) <> 'array' or jsonb_array_length(delivery_slots) = 0 then 'draft'
  else 'published'
end
where status is null;

alter table public.daily_tiffin_menus
  alter column status set default 'draft',
  alter column status set not null;

alter table public.daily_tiffin_menus
  drop constraint if exists daily_tiffin_menus_status_check;

alter table public.daily_tiffin_menus
  add constraint daily_tiffin_menus_status_check
  check (status in ('draft', 'published', 'unavailable'));

-- Keep drafts & unavailable rows private even if active=true
drop policy if exists "daily_tiffin_public_read" on public.daily_tiffin_menus;
create policy "daily_tiffin_public_read"
  on public.daily_tiffin_menus for select
  using ((active = true and status = 'published') or public.is_admin());

-- Expand allowed daily menu slots to all 6 sections (preserves existing 4 slots)
alter table public.daily_tiffin_menus
  drop constraint if exists daily_tiffin_menus_slot_check;

alter table public.daily_tiffin_menus
  add constraint daily_tiffin_menus_slot_check
  check (slot in ('breakfast', 'brunch', 'lunch', 'evening-snacks', 'salads-fruits', 'dinner'));

-- 2. Upgrade create_tiffin_subscription:
--    - Requires active = true AND status = 'published' AND non-empty items & delivery_slots
--    - Enforces & decrements available_portions atomically (`FOR UPDATE`) ONLY
--      for `one-day` plans matching `start_date = menu_date`
--    - Preserves all 005 validations (email, IST dates, 9 PM cutoff, roti/spice checks)
create or replace function public.create_tiffin_subscription(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_idem text := nullif(trim(coalesce(p_payload ->> 'idempotency_key', '')), '');
  v_existing public.tiffin_subscriptions%rowtype;
  v_name text := trim(coalesce(p_payload ->> 'customer_name', ''));
  v_email text := lower(trim(coalesce(p_payload ->> 'customer_email', '')));
  v_address text := trim(coalesce(p_payload ->> 'delivery_address', ''));
  v_delivery_time text := trim(coalesce(p_payload ->> 'delivery_time', ''));
  v_menu_date date;
  v_plan_type text := coalesce(p_payload ->> 'plan_type', 'one-day');
  v_start_date date;
  v_weekdays integer[];
  v_pause_from date := null;
  v_pause_to date := null;
  v_pause_cutoff timestamptz;
  v_slots jsonb := p_payload -> 'slots';
  v_slot_in jsonb;
  v_menu_row public.daily_tiffin_menus%rowtype;
  v_roti_extra_price integer := 10;
  v_roti_count integer;
  v_roti_type text;
  v_spice text;
  v_salad boolean;
  v_achar_id text;
  v_extra_id text;
  v_valid_extras text[] := '{}'::text[];
  v_slot_extra integer;
  v_slot_total integer;
  v_per_day integer := 0;
  v_scheduled_days integer := 1;
  v_total_price integer := 0;
  v_opt_price integer;
  v_d integer;
  v_reserve_portion boolean;
  v_saved_slots jsonb := '[]'::jsonb;
  v_sub public.tiffin_subscriptions%rowtype;
begin
  -- Prevent duplicate submissions on double-click / retry (before any portion change)
  if v_idem is not null then
    select * into v_existing from public.tiffin_subscriptions where idempotency_key = v_idem;
    if found then
      if v_existing.user_id is distinct from v_user_id then
        raise exception 'Duplicate subscription reference.';
      end if;
      return jsonb_build_object(
        'id', v_existing.id,
        'plan_code', v_existing.plan_code,
        'per_day_price', v_existing.per_day_price,
        'scheduled_days', v_existing.scheduled_days,
        'total_price', v_existing.total_price,
        'status', v_existing.status,
        'pause_status', v_existing.pause_status,
        'duplicate', true
      );
    end if;
  end if;

  if v_email <> '' and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    raise exception 'Please provide a valid email address.';
  end if;
  if char_length(v_address) = 0 then
    raise exception 'Delivery address is required.';
  end if;
  if v_plan_type not in ('one-day', 'weekly', 'monthly') then
    raise exception 'Invalid plan type.';
  end if;

  v_menu_date := coalesce(nullif(p_payload ->> 'menu_date', '')::date, v_today_ist);
  v_start_date := coalesce(nullif(p_payload ->> 'start_date', '')::date, v_today_ist);

  if v_start_date < v_today_ist then
    raise exception 'Start date cannot be in the past (India time).';
  end if;

  -- Optional pause range (enforces 9:00 PM IST day-before cutoff)
  if nullif(trim(coalesce(p_payload ->> 'pause_from', '')), '') is not null then
    v_pause_from := (p_payload ->> 'pause_from')::date;
  end if;
  if nullif(trim(coalesce(p_payload ->> 'pause_to', '')), '') is not null then
    v_pause_to := (p_payload ->> 'pause_to')::date;
  end if;
  if (v_pause_from is not null and v_pause_to is null) or (v_pause_from is null and v_pause_to is not null) then
    raise exception 'Please provide both pause start and end dates.';
  end if;
  if v_pause_from is not null and v_pause_to < v_pause_from then
    raise exception 'Pause end date must be on or after the start date.';
  end if;
  if v_pause_from is not null then
    v_pause_cutoff := ((v_pause_from - 1) + time '21:00:00') at time zone 'Asia/Kolkata';
    if now() >= v_pause_cutoff then
      raise exception 'Cutoff passed for this delivery.';
    end if;
  end if;

  -- Weekdays (0=Sun..6=Sat)
  if p_payload ? 'weekdays' and jsonb_typeof(p_payload -> 'weekdays') = 'array' then
    select coalesce(array_agg(distinct value::integer order by value::integer), '{}'::integer[])
    into v_weekdays
    from jsonb_array_elements_text(p_payload -> 'weekdays')
    where value ~ '^[0-6]$';
  else
    v_weekdays := '{1,2,3,4,5,6}';
  end if;

  if v_plan_type in ('weekly', 'monthly') and coalesce(array_length(v_weekdays, 1), 0) = 0 then
    raise exception 'Please select at least one delivery day.';
  end if;

  if v_slots is null or jsonb_typeof(v_slots) <> 'array' or jsonb_array_length(v_slots) = 0 then
    raise exception 'Please select at least one meal slot.';
  end if;

  -- Reject duplicate slot IDs inside a single subscription request
  if (select count(*) from jsonb_array_elements(v_slots) s) <>
     (select count(distinct s ->> 'slot') from jsonb_array_elements(v_slots) s) then
    raise exception 'Duplicate meal slot in request.';
  end if;

  select price into v_roti_extra_price from public.addons where id = 'tiffin-roti-extra' and available = true;
  v_roti_extra_price := coalesce(v_roti_extra_price, 10);

  for v_slot_in in select * from jsonb_array_elements(v_slots)
  loop
    select * into v_menu_row
    from public.daily_tiffin_menus
    where menu_date = v_menu_date
      and slot = (v_slot_in ->> 'slot')
      and active = true
      and status = 'published'
    for update;

    if not found then
      raise exception 'Tiffin slot % is not available for %.', coalesce(v_slot_in ->> 'slot', 'unknown'), v_menu_date;
    end if;

    -- Guard against ordering incomplete published menus (missing items or delivery windows)
    if jsonb_typeof(v_menu_row.items) <> 'array' or jsonb_array_length(v_menu_row.items) = 0 then
      raise exception 'Tiffin slot % has no menu items published for %.', v_menu_row.title, v_menu_date;
    end if;
    if jsonb_typeof(v_menu_row.delivery_slots) <> 'array' or jsonb_array_length(v_menu_row.delivery_slots) = 0 then
      raise exception 'Tiffin slot % has no delivery window configured for %.', v_menu_row.title, v_menu_date;
    end if;

    -- Reserve a portion ONLY for `one-day` orders matching that exact menu_date.
    -- Weekly/monthly multi-day reservations await a future per-date `tiffin_deliveries` table.
    v_reserve_portion := false;
    if v_plan_type = 'one-day'
       and v_start_date = v_menu_date
       and v_menu_row.available_portions is not null then
      if v_menu_row.available_portions <= 0 then
        raise exception 'Sorry, % is sold out for %.', v_menu_row.title, v_menu_date;
      end if;
      update public.daily_tiffin_menus
      set available_portions = available_portions - 1
      where id = v_menu_row.id;
      v_reserve_portion := true;
    end if;

    v_slot_extra := 0;

    v_roti_type := lower(coalesce(v_slot_in ->> 'roti_type', 'roti'));
    if not exists (
      select 1 from public.addons
      where scope = 'tiffin' and group_name = 'roti_type'
        and id = 'tiffin-roti-type-' || v_roti_type and available = true
    ) then
      v_roti_type := 'roti';
    end if;

    v_spice := lower(coalesce(v_slot_in ->> 'spice_level', 'medium'));
    if not exists (
      select 1 from public.addons
      where scope = 'tiffin' and group_name = 'spice_level'
        and id = 'tiffin-spice-' || v_spice and available = true
    ) then
      v_spice := 'medium';
    end if;

    v_roti_count := v_menu_row.default_roti_count;
    if v_slot_in ? 'roti_count' and (v_slot_in ->> 'roti_count') ~ '^\d+$' then
      v_roti_count := least(greatest((v_slot_in ->> 'roti_count')::integer, 0), 6);
    end if;
    if v_roti_count > v_menu_row.default_roti_count then
      v_slot_extra := v_slot_extra + ((v_roti_count - v_menu_row.default_roti_count) * v_roti_extra_price);
    end if;

    v_salad := coalesce((v_slot_in ->> 'salad')::boolean, false);
    if v_salad then
      select price into v_opt_price from public.addons where id = 'tiffin-salad' and available = true;
      v_slot_extra := v_slot_extra + coalesce(v_opt_price, 0);
    end if;

    v_achar_id := coalesce(v_slot_in ->> 'achar_id', 'none');
    if v_achar_id <> 'none' then
      select price into v_opt_price
      from public.addons
      where scope = 'tiffin' and group_name = 'achar' and id = 'tiffin-achar-' || v_achar_id and available = true;
      if found then
        v_slot_extra := v_slot_extra + v_opt_price;
      else
        v_achar_id := 'none';
      end if;
    end if;

    v_valid_extras := '{}'::text[];
    if v_slot_in ? 'extra_ids' and jsonb_typeof(v_slot_in -> 'extra_ids') = 'array' then
      for v_extra_id in select distinct value from jsonb_array_elements_text(v_slot_in -> 'extra_ids')
      loop
        select price into v_opt_price
        from public.addons
        where scope = 'tiffin' and group_name = 'extra' and id = 'tiffin-extra-' || v_extra_id and available = true;
        if found then
          v_slot_extra := v_slot_extra + v_opt_price;
          v_valid_extras := array_append(v_valid_extras, v_extra_id);
        end if;
      end loop;
    end if;

    v_slot_total := greatest(0, v_menu_row.base_price + v_slot_extra);
    v_per_day := v_per_day + v_slot_total;

    v_saved_slots := v_saved_slots || jsonb_build_array(
      jsonb_build_object(
        'slot', v_menu_row.slot,
        'title', v_menu_row.title,
        'base_price', v_menu_row.base_price,
        'roti_type', v_roti_type,
        'roti_count', v_roti_count,
        'spice_level', v_spice,
        'salad', v_salad,
        'achar_id', v_achar_id,
        'extra_ids', to_jsonb(v_valid_extras),
        'slot_total', v_slot_total,
        'portion_reserved', v_reserve_portion
      )
    );
  end loop;

  if v_plan_type = 'one-day' then
    v_scheduled_days := 1;
  else
    v_scheduled_days := 0;
    for v_d in 0 .. (case when v_plan_type = 'weekly' then 6 else 29 end)
    loop
      if extract(dow from (v_start_date + v_d))::integer = any(v_weekdays) then
        v_scheduled_days := v_scheduled_days + 1;
      end if;
    end loop;
    v_scheduled_days := greatest(v_scheduled_days, 1);
  end if;

  v_total_price := v_per_day * v_scheduled_days;

  insert into public.tiffin_subscriptions (
    user_id, idempotency_key, customer_name, customer_email, delivery_address,
    delivery_time, menu_date, plan_type, start_date, weekdays, slots,
    per_day_price, scheduled_days, total_price,
    pause_from, pause_to, pause_status,
    payment_method, payment_status, status
  )
  values (
    v_user_id, v_idem, v_name, v_email, v_address,
    v_delivery_time, v_menu_date, v_plan_type, v_start_date, v_weekdays, v_saved_slots,
    v_per_day, v_scheduled_days, v_total_price,
    v_pause_from, v_pause_to, case when v_pause_from is not null then 'requested' else 'none' end,
    'cod', 'pending', 'pending'
  )
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_sub.id,
    'plan_code', v_sub.plan_code,
    'per_day_price', v_sub.per_day_price,
    'scheduled_days', v_sub.scheduled_days,
    'total_price', v_sub.total_price,
    'status', v_sub.status,
    'pause_status', v_sub.pause_status,
    'duplicate', false
  );
end;
$$;

-- 3. Upgrade cancel_tiffin_subscription: restore +1 ONLY for slots flagged
--    `portion_reserved = true` (one-day plans matching menu_date).
create or replace function public.cancel_tiffin_subscription(p_subscription_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
  v_slot jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please log in to cancel your tiffin plan.';
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = p_subscription_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Tiffin plan not found.';
  end if;
  if v_sub.status in ('cancelled', 'completed') then
    raise exception 'This plan is already %.', v_sub.status;
  end if;

  update public.tiffin_subscriptions
  set status = 'cancelled'
  where id = v_sub.id
  returning * into v_sub;

  if v_sub.plan_type = 'one-day' and jsonb_typeof(v_sub.slots) = 'array' then
    for v_slot in select * from jsonb_array_elements(v_sub.slots)
    loop
      if coalesce((v_slot ->> 'portion_reserved')::boolean, false) = true then
        update public.daily_tiffin_menus
        set available_portions = available_portions + 1
        where menu_date = v_sub.menu_date
          and slot = (v_slot ->> 'slot')
          and available_portions is not null;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_sub.id,
    'plan_code', v_sub.plan_code,
    'status', v_sub.status
  );
end;
$$;

-- 4. Defense-in-depth RPC execute grants (revoke default PUBLIC execute on auth-only RPCs)
revoke execute on function public.cancel_order(uuid) from public, anon;
revoke execute on function public.request_tiffin_pause(uuid, date, date) from public, anon;
revoke execute on function public.cancel_tiffin_subscription(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.request_tiffin_pause(uuid, date, date) to authenticated;
grant execute on function public.cancel_tiffin_subscription(uuid) to authenticated;
grant execute on function public.create_tiffin_subscription(jsonb) to anon, authenticated;

-- 5. Public-read, admin-write-only Storage bucket for uploaded food photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-images',
  'menu-images',
  true,
  5242880, -- 5 MB max
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Storage RLS policies (anyone can view photos; ONLY database admins can upload/change/delete)
drop policy if exists "menu_images_public_read" on storage.objects;
create policy "menu_images_public_read"
  on storage.objects for select
  using (bucket_id = 'menu-images');

drop policy if exists "menu_images_admin_insert" on storage.objects;
create policy "menu_images_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'menu-images' and public.is_admin());

drop policy if exists "menu_images_admin_update" on storage.objects;
create policy "menu_images_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'menu-images' and public.is_admin())
  with check (bucket_id = 'menu-images' and public.is_admin());

drop policy if exists "menu_images_admin_delete" on storage.objects;
create policy "menu_images_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'menu-images' and public.is_admin());

-- ============================================================================
-- Mom's Magic — Migration 008: Approved Business Rules & COD Settlement
-- TARGET APPROVED BY OWNER: moms-magic-staging ONLY (cgoyeohykdtbfceiyluc)
-- DO NOT RUN ON LIVE (adrbdmqrhqnprvavxpio) WITHOUT SEPARATE APPROVAL.
-- LOCATION: supabase/proposals/ (prevents accidental live auto-deploy)
--
-- Non-breaking, idempotent migration (zero DROP TABLE, zero DELETE, zero data loss).
-- Dependencies: migrations 001, 002, 003, 004, 005, and 006 MUST be applied first.
--
-- ENFORCES ALL APPROVED RULES SERVER-SIDE (cannot be bypassed by API/RPC calls):
--   1. Delivery Window Validation trigger (`trg_daily_tiffin_validate_windows`)
--      on `public.daily_tiffin_menus` for `status = 'published'` (start < end,
--      valid 12-hour IST AM/PM format). Confirmed orders stay immutable.
--   2. Same-Day 2-Hour IST Order Cutoff enforced DIRECTLY inside
--      `public.create_tiffin_subscription()` (Asia/Kolkata). Rejects past dates
--      and expired same-day windows even on direct RPC calls. Allows advance dates.
--   3. Duplicate Pause Guard in `public.request_tiffin_pause()` (9 PM IST cutoff,
--      blocks duplicate requested/approved pauses, blocks completed/cancelled plans).
--   4. Admin-only `public.approve_tiffin_pause(uuid)` approves ONCE atomically,
--      counting matching skipped weekdays and extending `extended_end_date` with
--      ZERO additional charges.
--   5. Weekly/Monthly COD Settlement enforced in `public.cancel_tiffin_subscription()`:
--      - Charges ONLY for delivered meals (`delivered_days * agreed per_day_price`,
--        NEVER current menu price).
--      - Zero charge for eligible cancelled future service days.
--      - Accounts for `amount_collected` (`balance_due = settlement_amount - amount_collected`)
--        to prevent duplicate billing (negative = credit/refund owed).
--      - Restores `one-day` `portion_reserved = true` EXACTLY ONCE; never inflates
--        weekly/monthly daily portion inventory.
--      - Idempotent & locked `FOR UPDATE` (prevents repeated cancel / double settlement).
--   6. Admin-only `public.record_tiffin_delivery_progress()` updates delivered_days
--      & amount_collected safely (blocked for non-admins & already-settled plans).
--   7. `cancel_order` hardened with `set search_path = public, pg_temp` (enforces
--      <= 10 min AND status in ('pending','confirmed') — rejects once preparing starts).
--
-- Rollback script: supabase/proposals/008_rollback_reference.sql
-- ============================================================================

-- 1. Non-breaking columns on public.tiffin_subscriptions
alter table public.tiffin_subscriptions
  add column if not exists extended_days integer not null default 0 check (extended_days >= 0),
  add column if not exists extended_end_date date,
  add column if not exists pause_processed_at timestamptz,
  add column if not exists delivered_days integer not null default 0 check (delivered_days >= 0),
  add column if not exists amount_collected integer not null default 0 check (amount_collected >= 0),
  add column if not exists settlement_amount integer check (settlement_amount is null or settlement_amount >= 0),
  add column if not exists balance_due integer,
  add column if not exists settled_at timestamptz;

-- 2. Delivery window parsing & validation helpers (Asia/Kolkata IST)
create or replace function public.parse_delivery_window_start(p_window text)
returns time
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_clean text := trim(regexp_replace(coalesce(p_window, ''), '\([^)]*\)', '', 'g'));
  v_m text[];
  v_sh integer;
  v_sm integer;
  v_eh integer;
  v_em integer;
begin
  v_m := regexp_match(
    v_clean,
    '^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$',
    'i'
  );
  if v_m is null then
    return null;
  end if;

  v_sh := v_m[1]::integer;
  v_sm := coalesce(nullif(v_m[2], ''), '0')::integer;
  v_eh := v_m[4]::integer;
  v_em := coalesce(nullif(v_m[5], ''), '0')::integer;

  if v_sh < 1 or v_sh > 12 or v_sm > 59 or v_eh < 1 or v_eh > 12 or v_em > 59 then
    return null;
  end if;

  if upper(v_m[3]) = 'AM' then
    v_sh := case when v_sh = 12 then 0 else v_sh end;
  else
    v_sh := case when v_sh = 12 then 12 else v_sh + 12 end;
  end if;

  if upper(v_m[6]) = 'AM' then
    v_eh := case when v_eh = 12 then 0 else v_eh end;
  else
    v_eh := case when v_eh = 12 then 12 else v_eh + 12 end;
  end if;

  if (v_sh * 60 + v_sm) >= (v_eh * 60 + v_em) then
    return null;
  end if;

  return make_time(v_sh, v_sm, 0);
end;
$$;

create or replace function public.is_valid_delivery_window(p_window text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select public.parse_delivery_window_start(p_window) is not null;
$$;

create or replace function public.is_same_day_window_closed(
  p_delivery_date date,
  p_window text,
  p_now timestamptz default now()
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_today_ist date := (p_now at time zone 'Asia/Kolkata')::date;
  v_start_time time;
  v_cutoff timestamptz;
begin
  if p_delivery_date < v_today_ist then
    return true;
  end if;
  if p_delivery_date > v_today_ist then
    return false;
  end if;

  v_start_time := public.parse_delivery_window_start(p_window);
  if v_start_time is null then
    return false;
  end if;

  v_cutoff := ((p_delivery_date + v_start_time) at time zone 'Asia/Kolkata') - interval '2 hours';
  return p_now >= v_cutoff;
end;
$$;

create or replace function public.is_slot_closed_for_date(
  p_delivery_date date,
  p_delivery_slots jsonb,
  p_selected_window text default null,
  p_now timestamptz default now()
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_today_ist date := (p_now at time zone 'Asia/Kolkata')::date;
  v_win text;
  v_parseable integer := 0;
  v_closed integer := 0;
begin
  if p_delivery_date < v_today_ist then
    return true;
  end if;
  if p_delivery_date > v_today_ist then
    return false;
  end if;

  -- If caller picked a specific valid window matching the slot, enforce that window's cutoff
  if nullif(trim(coalesce(p_selected_window, '')), '') is not null
     and public.is_valid_delivery_window(p_selected_window) then
    return public.is_same_day_window_closed(p_delivery_date, p_selected_window, p_now);
  end if;

  if jsonb_typeof(p_delivery_slots) <> 'array' or jsonb_array_length(p_delivery_slots) = 0 then
    return false;
  end if;

  for v_win in select jsonb_array_elements_text(p_delivery_slots)
  loop
    if public.is_valid_delivery_window(v_win) then
      v_parseable := v_parseable + 1;
      if public.is_same_day_window_closed(p_delivery_date, v_win, p_now) then
        v_closed := v_closed + 1;
      end if;
    end if;
  end loop;

  return v_parseable > 0 and v_closed = v_parseable;
end;
$$;

-- 3. Trigger: validate delivery_slots on published daily menus (confirmed orders unaffected)
create or replace function public.validate_daily_tiffin_windows()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_win text;
begin
  if new.status = 'published' then
    if jsonb_typeof(new.delivery_slots) <> 'array' or jsonb_array_length(new.delivery_slots) = 0 then
      raise exception 'Published menu must include at least one delivery window.';
    end if;
    for v_win in select jsonb_array_elements_text(new.delivery_slots)
    loop
      if not public.is_valid_delivery_window(v_win) then
        raise exception 'Invalid delivery window: "%". Use format like "12:00 PM - 2:00 PM".', v_win;
      end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_daily_tiffin_validate_windows on public.daily_tiffin_menus;
create trigger trg_daily_tiffin_validate_windows
  before insert or update on public.daily_tiffin_menus
  for each row execute function public.validate_daily_tiffin_windows();

-- 4. Enforce 2-hour IST same-day order cutoff DIRECTLY in create_tiffin_subscription()
--    Preserves ALL 006 safeguards (published check, non-empty items/windows, duplicate
--    slot block, FOR UPDATE portion lock for one-day matching menu_date ONLY, weekly/monthly
--    portion isolation, 9 PM pause cutoff, idempotency, server pricing).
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
  v_now timestamptz := now();
begin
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

  -- Optional pause range (9:00 PM IST day-before cutoff)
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
    if v_now >= v_pause_cutoff then
      raise exception 'Cutoff passed for this delivery.';
    end if;
  end if;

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

    if jsonb_typeof(v_menu_row.items) <> 'array' or jsonb_array_length(v_menu_row.items) = 0 then
      raise exception 'Tiffin slot % has no menu items published for %.', v_menu_row.title, v_menu_date;
    end if;
    if jsonb_typeof(v_menu_row.delivery_slots) <> 'array' or jsonb_array_length(v_menu_row.delivery_slots) = 0 then
      raise exception 'Tiffin slot % has no delivery window configured for %.', v_menu_row.title, v_menu_date;
    end if;

    -- Server-side 2-hour IST same-day order cutoff (cannot be bypassed by direct RPC calls!)
    if v_start_date = v_today_ist then
      if public.is_slot_closed_for_date(
        v_start_date,
        v_menu_row.delivery_slots,
        case when v_delivery_time <> '' and v_menu_row.delivery_slots ? v_delivery_time then v_delivery_time else null end,
        v_now
      ) then
        raise exception 'Ordering is closed for % on % (2-hour cutoff before delivery window).', v_menu_row.title, v_start_date;
      end if;
    end if;

    -- Reserve a portion ONLY for `one-day` orders matching that exact menu_date.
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

-- 5. Hardened cancel_order with explicit safe search_path (preserves <= 10 min & pre-prep rule)
create or replace function public.cancel_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please log in to cancel an order.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;
  if v_order.order_status not in ('pending', 'confirmed') then
    raise exception 'Cancellation window closed.';
  end if;
  if now() > v_order.created_at + interval '10 minutes' then
    raise exception 'Cancellation window closed.';
  end if;

  update public.orders
  set order_status = 'cancelled'
  where id = v_order.id
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'order_status', v_order.order_status
  );
end;
$$;

-- 6. Duplicate pause guard in request_tiffin_pause()
create or replace function public.request_tiffin_pause(
  p_subscription_id uuid,
  p_pause_from date,
  p_pause_to date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
  v_cutoff timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Please log in to request a pause.';
  end if;
  if p_pause_from is null or p_pause_to is null then
    raise exception 'Please choose both pause start and end dates.';
  end if;
  if p_pause_to < p_pause_from then
    raise exception 'Pause end date must be on or after the start date.';
  end if;

  v_cutoff := ((p_pause_from - 1) + time '21:00:00') at time zone 'Asia/Kolkata';
  if now() >= v_cutoff then
    raise exception 'Cutoff passed for this delivery.';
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
    raise exception 'Cannot pause a % plan.', v_sub.status;
  end if;
  if v_sub.pause_status in ('requested', 'approved') then
    raise exception 'A pause request is already % for this plan.', v_sub.pause_status;
  end if;

  update public.tiffin_subscriptions
  set pause_from = p_pause_from,
      pause_to = p_pause_to,
      pause_status = 'requested'
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_sub.id,
    'plan_code', v_sub.plan_code,
    'pause_from', v_sub.pause_from,
    'pause_to', v_sub.pause_to,
    'pause_status', v_sub.pause_status
  );
end;
$$;

-- 7. Admin-only approve_tiffin_pause: approves ONCE and extends service end date
--    by exact matching skipped weekdays with zero extra charge.
create or replace function public.approve_tiffin_pause(p_subscription_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
  v_d date;
  v_skip_days integer := 0;
  v_range_days integer;
  v_base_end date;
  v_ext_end date;
  v_added integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Only admins can approve pause requests.';
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = p_subscription_id
  for update;

  if not found then
    raise exception 'Tiffin plan not found.';
  end if;
  if v_sub.status in ('cancelled', 'completed') then
    raise exception 'Cannot modify a % plan.', v_sub.status;
  end if;
  if v_sub.pause_status <> 'requested' or v_sub.pause_processed_at is not null then
    raise exception 'No pending pause request to approve (or already processed).';
  end if;

  v_d := v_sub.pause_from;
  while v_d <= v_sub.pause_to loop
    if extract(dow from v_d)::integer = any(v_sub.weekdays) then
      v_skip_days := v_skip_days + 1;
    end if;
    v_d := v_d + 1;
  end loop;

  v_range_days := case
    when v_sub.plan_type = 'one-day' then 0
    when v_sub.plan_type = 'weekly' then 6
    else 29
  end;
  v_base_end := coalesce(v_sub.extended_end_date, v_sub.start_date + v_range_days);

  v_ext_end := v_base_end;
  while v_added < v_skip_days loop
    v_ext_end := v_ext_end + 1;
    if extract(dow from v_ext_end)::integer = any(v_sub.weekdays) then
      v_added := v_added + 1;
    end if;
  end loop;

  update public.tiffin_subscriptions
  set pause_status = 'approved',
      extended_days = v_sub.extended_days + v_skip_days,
      extended_end_date = v_ext_end,
      pause_processed_at = now()
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_sub.id,
    'plan_code', v_sub.plan_code,
    'pause_status', v_sub.pause_status,
    'skipped_service_days', v_skip_days,
    'extended_days', v_sub.extended_days,
    'extended_end_date', v_sub.extended_end_date,
    'total_price', v_sub.total_price
  );
end;
$$;

-- 8. Admin-only record_tiffin_delivery_progress (for accurate COD settlement tracking)
create or replace function public.record_tiffin_delivery_progress(
  p_subscription_id uuid,
  p_delivered_days integer,
  p_amount_collected integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only admins can update delivery progress.';
  end if;
  if p_delivered_days is null or p_delivered_days < 0 then
    raise exception 'Delivered days must be 0 or more.';
  end if;
  if p_amount_collected is null or p_amount_collected < 0 then
    raise exception 'Amount collected must be 0 or more.';
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = p_subscription_id
  for update;

  if not found then
    raise exception 'Tiffin plan not found.';
  end if;
  if v_sub.settled_at is not null or v_sub.status in ('cancelled', 'completed') then
    raise exception 'Cannot update progress for a % or settled plan.', v_sub.status;
  end if;
  if p_delivered_days > v_sub.scheduled_days then
    raise exception 'Delivered days cannot exceed scheduled days (%).', v_sub.scheduled_days;
  end if;

  update public.tiffin_subscriptions
  set delivered_days = p_delivered_days,
      amount_collected = p_amount_collected
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_sub.id,
    'plan_code', v_sub.plan_code,
    'delivered_days', v_sub.delivered_days,
    'amount_collected', v_sub.amount_collected,
    'per_day_price', v_sub.per_day_price,
    'scheduled_days', v_sub.scheduled_days
  );
end;
$$;

-- 9. Upgrade cancel_tiffin_subscription:
--    - Restores one-day portion_reserved=true EXACTLY ONCE (no weekly/monthly inflation)
--    - Computes COD settlement using AGREED subscription per_day_price * delivered_days ONLY
--    - Subtracts previously collected amount (balance_due = settlement - collected)
--    - Locked FOR UPDATE and strictly idempotent (double cancel rejected cleanly)
create or replace function public.cancel_tiffin_subscription(p_subscription_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
  v_slot jsonb;
  v_chargeable_days integer := 0;
  v_settlement integer := 0;
  v_balance integer := 0;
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

  -- Approved COD settlement rule: charge ONLY delivered meals at AGREED per_day_price
  v_chargeable_days := least(greatest(v_sub.delivered_days, 0), greatest(v_sub.scheduled_days, 1));
  v_settlement := v_sub.per_day_price * v_chargeable_days;
  v_balance := v_settlement - greatest(v_sub.amount_collected, 0);

  update public.tiffin_subscriptions
  set status = 'cancelled',
      settlement_amount = v_settlement,
      balance_due = v_balance,
      settled_at = now()
  where id = v_sub.id
  returning * into v_sub;

  -- Restore +1 portion ONLY for one-day slots explicitly flagged portion_reserved=true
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
    'status', v_sub.status,
    'per_day_price', v_sub.per_day_price,
    'scheduled_days', v_sub.scheduled_days,
    'delivered_days', v_sub.delivered_days,
    'settlement_amount', v_sub.settlement_amount,
    'amount_collected', v_sub.amount_collected,
    'balance_due', v_sub.balance_due,
    'settled_at', v_sub.settled_at
  );
end;
$$;

-- 10. Least-privilege execute grants
revoke execute on function public.cancel_order(uuid) from public, anon;
revoke execute on function public.request_tiffin_pause(uuid, date, date) from public, anon;
revoke execute on function public.cancel_tiffin_subscription(uuid) from public, anon;
revoke execute on function public.approve_tiffin_pause(uuid) from public, anon;
revoke execute on function public.record_tiffin_delivery_progress(uuid, integer, integer) from public, anon;

grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.request_tiffin_pause(uuid, date, date) to authenticated;
grant execute on function public.cancel_tiffin_subscription(uuid) to authenticated;
grant execute on function public.approve_tiffin_pause(uuid) to authenticated;
grant execute on function public.record_tiffin_delivery_progress(uuid, integer, integer) to authenticated;
grant execute on function public.create_tiffin_subscription(jsonb) to anon, authenticated;
grant execute on function public.is_valid_delivery_window(text) to anon, authenticated;
grant execute on function public.is_same_day_window_closed(date, text, timestamptz) to anon, authenticated;
grant execute on function public.is_slot_closed_for_date(date, jsonb, text, timestamptz) to anon, authenticated;

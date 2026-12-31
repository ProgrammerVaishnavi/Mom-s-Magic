-- ============================================================================
-- Mom's Magic — PROPOSAL 012: COD + Manual UPI & Demo Payment Mode
-- STATUS: PROPOSAL ONLY — test in isolation, then staging (cgoyeohykdtbfceiyluc),
--         then request explicit owner approval before production.
-- LOCATION: supabase/proposals/ (never auto-deployed).
--
-- Dependencies: 001–006, 008, 009, 010. Does NOT touch 007 or public.addresses.
--
-- SECURITY GUARANTEES:
-- 1. Demo Payment Mode is ENFORCED ON THE SERVER via `public.is_demo_payment_mode()`.
--    Customers CANNOT spoof or override `is_demo_payment`.
-- 2. Cross-table duplicate UPI reference prevention across BOTH `public.orders`
--    AND `public.tiffin_subscriptions` (advisory lock + unique partial indexes).
-- 3. Customers can ONLY submit/update a UPI reference on their own unpaid UPI
--    record (`submit_payment_reference`), setting status to `awaiting_verification`.
--    Customers can NEVER mark payments as `paid` or `refunded`.
-- 4. Defense-in-depth trigger blocks direct non-admin UPDATEs to payment columns.
-- 5. Only admins (`public.is_admin()`) can verify (`paid`), reject (`rejected`),
--    or confirm a refund (`refunded` requires `payment_status = 'paid'`,
--    `p_refund_confirmed = true`, and a non-empty refund confirmation note).
-- 6. Preserves ALL existing COD, delivery fee (₹30 / free >= ₹199), 10-min cancel,
--    2-hr IST tiffin cutoff, 9 PM IST pause cutoff, portion lock, idempotency,
--    and auth-only checkout (010) rules.
--
-- Rollback script: supabase/proposals/012_manual_upi_payments_rollback.sql
-- ============================================================================

-- 1. Server-enforced Demo Payment Mode flag (TRUE until owner explicitly switches live)
create or replace function public.is_demo_payment_mode()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select true;
$$;

-- 2. Additive, backward-compatible columns on public.orders & public.tiffin_subscriptions
alter table public.orders
  add column if not exists upi_reference text,
  add column if not exists is_demo_payment boolean not null default false,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists payment_verified_by uuid references public.profiles (id) on delete set null,
  add column if not exists payment_verification_note text;

alter table public.tiffin_subscriptions
  add column if not exists upi_reference text,
  add column if not exists is_demo_payment boolean not null default false,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists payment_verified_by uuid references public.profiles (id) on delete set null,
  add column if not exists payment_verification_note text;

-- 3. Expand payment_method & payment_status CHECK constraints idempotently
do $$
declare
  v_tbl text;
  v_con text;
begin
  foreach v_tbl in array array['orders', 'tiffin_subscriptions']
  loop
    for v_con in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = v_tbl
        and c.contype = 'c'
        and (
          pg_get_constraintdef(c.oid) ilike '%payment_method%'
          or pg_get_constraintdef(c.oid) ilike '%payment_status%'
        )
    loop
      execute format('alter table public.%I drop constraint if exists %I', v_tbl, v_con);
    end loop;

    execute format(
      'alter table public.%I add constraint %I check (payment_method in (''cod'', ''upi''))',
      v_tbl, v_tbl || '_payment_method_chk'
    );
    execute format(
      'alter table public.%I add constraint %I check (payment_status in (''pending'', ''awaiting_verification'', ''paid'', ''rejected'', ''refunded''))',
      v_tbl, v_tbl || '_payment_status_chk'
    );

    if not exists (
      select 1 from pg_constraint where conname = v_tbl || '_upi_reference_chk'
    ) then
      execute format(
        'alter table public.%I add constraint %I check (upi_reference is null or upi_reference ~ ''^[A-Za-z0-9._-]{6,40}$'')',
        v_tbl, v_tbl || '_upi_reference_chk'
      );
    end if;
  end loop;
end $$;

-- 4. Case-insensitive unique partial indexes for UPI references
create unique index if not exists idx_orders_upi_reference_unique
  on public.orders (lower(upi_reference))
  where upi_reference is not null;

create unique index if not exists idx_tiffin_subs_upi_reference_unique
  on public.tiffin_subscriptions (lower(upi_reference))
  where upi_reference is not null;

-- 5. Update column-level SELECT grant & view on tiffin_subscriptions (respects 009)
grant select (
  upi_reference,
  is_demo_payment,
  payment_verified_at,
  payment_verification_note
) on table public.tiffin_subscriptions to authenticated;

create or replace view public.customer_tiffin_subscriptions
with (security_invoker = true) as
select
  id, plan_code, user_id, customer_name, customer_email, delivery_address,
  delivery_time, menu_date, plan_type, start_date, weekdays, slots,
  per_day_price, scheduled_days, total_price,
  pause_from, pause_to, pause_status,
  extended_days, extended_end_date, delivered_days, amount_collected,
  settlement_amount, balance_due, settled_at,
  payment_method, payment_status, status, created_at, updated_at,
  upi_reference, is_demo_payment, payment_verified_at, payment_verification_note
from public.tiffin_subscriptions;

grant select on table public.customer_tiffin_subscriptions to authenticated;

-- 6. Cross-table UPI reference validator & advisory-locked uniqueness check
create or replace function public.assert_unique_upi_reference(
  p_ref text,
  p_exclude_kind text default null,
  p_exclude_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_clean text := upper(trim(coalesce(p_ref, '')));
begin
  if v_clean = '' then
    return null;
  end if;
  if v_clean !~ '^[A-Z0-9._-]{6,40}$' then
    raise exception 'Enter a valid UPI transaction reference (6–40 letters, digits, ., _, or -).';
  end if;

  -- Serialize concurrent submissions across BOTH orders and tiffin_subscriptions
  perform pg_advisory_xact_lock(hashtext('mm_upi_ref:' || lower(v_clean)));

  if exists (
    select 1 from public.orders
    where lower(upi_reference) = lower(v_clean)
      and not coalesce(p_exclude_kind = 'order' and id = p_exclude_id, false)
  ) or exists (
    select 1 from public.tiffin_subscriptions
    where lower(upi_reference) = lower(v_clean)
      and not coalesce(p_exclude_kind = 'tiffin' and id = p_exclude_id, false)
  ) then
    raise exception 'This UPI transaction reference has already been submitted.';
  end if;

  return v_clean;
end;
$$;

-- 7. Defense-in-depth trigger preventing non-admin direct payment tampering
create or replace function public.prevent_customer_payment_tampering()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('app.payment_rpc', true) = '1' then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  if current_setting('role', true) in ('service_role', 'postgres') then
    return new;
  end if;

  if new.payment_method is distinct from old.payment_method
     or new.payment_status is distinct from old.payment_status
     or new.is_demo_payment is distinct from old.is_demo_payment
     or new.upi_reference is distinct from old.upi_reference
     or new.payment_verified_at is distinct from old.payment_verified_at
     or new.payment_verified_by is distinct from old.payment_verified_by
     or new.payment_verification_note is distinct from old.payment_verification_note then
    raise exception 'You are not allowed to modify payment details directly.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_orders_prevent_payment_tampering on public.orders;
create trigger trg_orders_prevent_payment_tampering
  before update on public.orders
  for each row execute function public.prevent_customer_payment_tampering();

drop trigger if exists trg_tiffin_subs_prevent_payment_tampering on public.tiffin_subscriptions;
create trigger trg_tiffin_subs_prevent_payment_tampering
  before update on public.tiffin_subscriptions
  for each row execute function public.prevent_customer_payment_tampering();

-- 8. Upgrade place_order() — preserves ALL 004/006/010 rules + COD/UPI (server-enforced demo mode)
create or replace function public.place_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_idem text := nullif(trim(coalesce(p_payload ->> 'idempotency_key', '')), '');
  v_existing public.orders%rowtype;
  v_name text := trim(coalesce(p_payload ->> 'customer_name', ''));
  v_email text := lower(trim(coalesce(p_payload ->> 'customer_email', '')));
  v_phone text := trim(coalesce(p_payload ->> 'customer_phone', ''));
  v_phone_digits text := regexp_replace(v_phone, '\D', '', 'g');
  v_address text := trim(coalesce(p_payload ->> 'delivery_address', ''));
  v_notes text := nullif(trim(coalesce(p_payload ->> 'notes', '')), '');
  v_payment_method text := lower(trim(coalesce(nullif(p_payload ->> 'payment_method', ''), 'cod')));
  v_upi_ref_in text := trim(coalesce(p_payload ->> 'upi_reference', ''));
  v_upi_ref text := null;
  v_is_demo boolean := false;
  v_payment_status text := 'pending';
  v_tip integer := 0;
  v_free_above integer := 199;
  v_flat_fee integer := 30;
  v_delivery_fee integer := 0;
  v_items jsonb := p_payload -> 'items';
  v_item jsonb;
  v_dish public.dishes%rowtype;
  v_qty integer;
  v_cust jsonb;
  v_unit_extra integer;
  v_unit_total integer;
  v_line_total integer;
  v_subtotal integer := 0;
  v_order public.orders%rowtype;
  v_roti_default integer := 2;
  v_roti_count integer;
  v_roti_price integer := 10;
  v_opt_price integer;
  v_rice_id text;
  v_dal_include boolean;
  v_dal_type_id text;
  v_sabzi_id text;
  v_salad boolean;
  v_curd boolean;
  v_addon_id text;
  v_valid_addons text[] := '{}'::text[];
  v_normalized_cust jsonb;
  v_prepared_items jsonb := '[]'::jsonb;
  v_prep jsonb;
begin
  if v_user_id is null then
    raise exception 'Please log in to complete checkout.';
  end if;

  if v_idem is not null then
    select * into v_existing from public.orders where idempotency_key = v_idem;
    if found then
      if v_existing.user_id is distinct from v_user_id then
        raise exception 'Duplicate order reference.';
      end if;
      return jsonb_build_object(
        'id', v_existing.id,
        'order_code', v_existing.order_code,
        'subtotal', v_existing.subtotal,
        'tip_amount', v_existing.tip_amount,
        'delivery_fee', v_existing.delivery_fee,
        'total_amount', v_existing.total_amount,
        'order_status', v_existing.order_status,
        'payment_method', v_existing.payment_method,
        'payment_status', v_existing.payment_status,
        'upi_reference', v_existing.upi_reference,
        'is_demo_payment', v_existing.is_demo_payment,
        'duplicate', true
      );
    end if;
  end if;

  if v_payment_method not in ('cod', 'upi') then
    raise exception 'Invalid payment method.';
  end if;

  if char_length(v_name) = 0 then
    raise exception 'Customer name is required.';
  end if;
  if v_email = '' or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    raise exception 'A valid email address is required.';
  end if;
  if char_length(v_phone_digits) < 7 or char_length(v_phone_digits) > 15 then
    raise exception 'A valid phone number is required.';
  end if;
  if char_length(v_address) = 0 then
    raise exception 'Delivery address is required.';
  end if;
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;
  if jsonb_array_length(v_items) > 30 then
    raise exception 'Too many distinct items in a single order.';
  end if;

  if v_payment_method = 'upi' then
    -- ALWAYS computed on server — NEVER trust browser is_demo_payment
    v_is_demo := public.is_demo_payment_mode();
    if v_upi_ref_in <> '' then
      v_upi_ref := public.assert_unique_upi_reference(v_upi_ref_in, null, null);
      v_payment_status := 'awaiting_verification';
    else
      v_upi_ref := null;
      v_payment_status := 'pending';
    end if;
  else
    v_is_demo := false;
    v_upi_ref := null;
    v_payment_status := 'pending';
  end if;

  if p_payload ? 'tip_amount' and (p_payload ->> 'tip_amount') ~ '^\d+$' then
    v_tip := least(greatest((p_payload ->> 'tip_amount')::integer, 0), 500);
  end if;

  select price into v_roti_price from public.addons where id = 'thali-roti-extra' and available = true;
  v_roti_price := coalesce(v_roti_price, 10);

  for v_item in select * from jsonb_array_elements(v_items)
  loop
    select * into v_dish from public.dishes where id = (v_item ->> 'dish_id');
    if not found then
      raise exception 'Dish not found: %', coalesce(v_item ->> 'dish_id', 'unknown');
    end if;
    if not v_dish.available then
      raise exception 'Sorry, % is currently sold out.', v_dish.name;
    end if;
    if not ((v_item ->> 'quantity') ~ '^\d+$') then
      raise exception 'Invalid quantity for %.', v_dish.name;
    end if;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty < 1 or v_qty > 20 then
      raise exception 'Quantity for % must be between 1 and 20.', v_dish.name;
    end if;

    v_unit_extra := 0;
    v_normalized_cust := '{}'::jsonb;
    v_cust := v_item -> 'customisations';

    if v_cust is not null and jsonb_typeof(v_cust) = 'object' and (v_cust::text <> '{}') then
      v_roti_count := v_roti_default;
      if v_cust ? 'rotis' and (v_cust ->> 'rotis') ~ '^\d+$' then
        v_roti_count := least(greatest((v_cust ->> 'rotis')::integer, 0), 6);
      end if;
      if v_roti_count <> v_roti_default then
        v_unit_extra := v_unit_extra + ((v_roti_count - v_roti_default) * v_roti_price);
      end if;

      v_rice_id := coalesce(v_cust ->> 'rice_id', 'none');
      if v_rice_id <> 'none' then
        select price into v_opt_price
        from public.addons
        where scope = 'thali' and group_name = 'rice' and id = 'thali-rice-' || v_rice_id and available = true;
        if found then v_unit_extra := v_unit_extra + v_opt_price; else v_rice_id := 'none'; end if;
      end if;

      v_dal_include := coalesce((v_cust ->> 'include_dal')::boolean, true);
      v_dal_type_id := coalesce(v_cust ->> 'dal_type_id', 'plain');
      if v_dal_include then
        select price into v_opt_price
        from public.addons
        where scope = 'thali' and group_name = 'dal_type' and id = 'thali-dal-' || v_dal_type_id and available = true;
        if found then v_unit_extra := v_unit_extra + v_opt_price; else v_dal_type_id := 'plain'; end if;
      end if;

      v_sabzi_id := coalesce(v_cust ->> 'sabzi_id', 'sabzi-1');
      select price into v_opt_price
      from public.addons
      where scope = 'thali' and group_name = 'sabzi' and id = 'thali-' || v_sabzi_id and available = true;
      if found then v_unit_extra := v_unit_extra + v_opt_price; end if;

      v_salad := coalesce((v_cust ->> 'salad')::boolean, false);
      if v_salad then
        select price into v_opt_price from public.addons where id = 'thali-salad' and available = true;
        v_unit_extra := v_unit_extra + coalesce(v_opt_price, 0);
      end if;

      v_curd := coalesce((v_cust ->> 'curd')::boolean, false);
      if v_curd then
        select price into v_opt_price from public.addons where id = 'thali-curd' and available = true;
        v_unit_extra := v_unit_extra + coalesce(v_opt_price, 0);
      end if;

      v_valid_addons := '{}'::text[];
      if v_cust ? 'addon_ids' and jsonb_typeof(v_cust -> 'addon_ids') = 'array' then
        for v_addon_id in select distinct value from jsonb_array_elements_text(v_cust -> 'addon_ids')
        loop
          select price into v_opt_price
          from public.addons
          where scope = 'thali' and group_name = 'addon' and id = 'thali-addon-' || v_addon_id and available = true;
          if found then
            v_unit_extra := v_unit_extra + v_opt_price;
            v_valid_addons := array_append(v_valid_addons, v_addon_id);
          end if;
        end loop;
      end if;

      v_normalized_cust := jsonb_build_object(
        'rotis', v_roti_count,
        'rice_id', v_rice_id,
        'include_dal', v_dal_include,
        'dal_type_id', v_dal_type_id,
        'sabzi_id', v_sabzi_id,
        'salad', v_salad,
        'curd', v_curd,
        'addon_ids', to_jsonb(v_valid_addons)
      );
    end if;

    v_unit_total := greatest(0, v_dish.price + v_unit_extra);
    v_line_total := v_unit_total * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'dish_id', v_dish.id,
        'dish_name', v_dish.name,
        'quantity', v_qty,
        'unit_base_price', v_dish.price,
        'customisations', v_normalized_cust,
        'unit_total_price', v_unit_total,
        'line_total_price', v_line_total
      )
    );
  end loop;

  v_delivery_fee := case when v_subtotal >= v_free_above then 0 else v_flat_fee end;

  insert into public.orders (
    user_id, idempotency_key, customer_name, customer_email, customer_phone, delivery_address,
    subtotal, tip_amount, delivery_fee, total_amount,
    payment_method, payment_status, upi_reference, is_demo_payment,
    order_status, notes
  )
  values (
    v_user_id, v_idem, v_name, v_email, v_phone, v_address,
    v_subtotal, v_tip, v_delivery_fee, v_subtotal + v_tip + v_delivery_fee,
    v_payment_method, v_payment_status, v_upi_ref, v_is_demo,
    'pending', v_notes
  )
  returning * into v_order;

  for v_prep in select * from jsonb_array_elements(v_prepared_items)
  loop
    insert into public.order_items (
      order_id, dish_id, dish_name, quantity, unit_base_price, customisations, unit_total_price, line_total_price
    )
    values (
      v_order.id, v_prep ->> 'dish_id', v_prep ->> 'dish_name', (v_prep ->> 'quantity')::integer,
      (v_prep ->> 'unit_base_price')::integer, v_prep -> 'customisations',
      (v_prep ->> 'unit_total_price')::integer, (v_prep ->> 'line_total_price')::integer
    );
  end loop;

  return jsonb_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'subtotal', v_order.subtotal,
    'tip_amount', v_order.tip_amount,
    'delivery_fee', v_order.delivery_fee,
    'total_amount', v_order.total_amount,
    'order_status', v_order.order_status,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'upi_reference', v_order.upi_reference,
    'is_demo_payment', v_order.is_demo_payment,
    'duplicate', false
  );
end;
$$;

-- 9. Upgrade create_tiffin_subscription() — preserves ALL 006/008/010 rules + COD/UPI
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
  v_payment_method text := lower(trim(coalesce(nullif(p_payload ->> 'payment_method', ''), 'cod')));
  v_upi_ref_in text := trim(coalesce(p_payload ->> 'upi_reference', ''));
  v_upi_ref text := null;
  v_is_demo boolean := false;
  v_payment_status text := 'pending';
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
  if v_user_id is null then
    raise exception 'Please log in to complete checkout.';
  end if;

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
        'payment_method', v_existing.payment_method,
        'payment_status', v_existing.payment_status,
        'upi_reference', v_existing.upi_reference,
        'is_demo_payment', v_existing.is_demo_payment,
        'duplicate', true
      );
    end if;
  end if;

  if v_payment_method not in ('cod', 'upi') then
    raise exception 'Invalid payment method.';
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

  if v_payment_method = 'upi' then
    -- ALWAYS computed on server — NEVER trust browser is_demo_payment
    v_is_demo := public.is_demo_payment_mode();
    if v_upi_ref_in <> '' then
      v_upi_ref := public.assert_unique_upi_reference(v_upi_ref_in, null, null);
      v_payment_status := 'awaiting_verification';
    else
      v_upi_ref := null;
      v_payment_status := 'pending';
    end if;
  else
    v_is_demo := false;
    v_upi_ref := null;
    v_payment_status := 'pending';
  end if;

  v_menu_date := coalesce(nullif(p_payload ->> 'menu_date', '')::date, v_today_ist);
  v_start_date := coalesce(nullif(p_payload ->> 'start_date', '')::date, v_today_ist);

  if v_start_date < v_today_ist then
    raise exception 'Start date cannot be in the past (India time).';
  end if;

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
    payment_method, payment_status, upi_reference, is_demo_payment,
    status
  )
  values (
    v_user_id, v_idem, v_name, v_email, v_address,
    v_delivery_time, v_menu_date, v_plan_type, v_start_date, v_weekdays, v_saved_slots,
    v_per_day, v_scheduled_days, v_total_price,
    v_pause_from, v_pause_to, case when v_pause_from is not null then 'requested' else 'none' end,
    v_payment_method, v_payment_status, v_upi_ref, v_is_demo,
    'pending'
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
    'payment_method', v_sub.payment_method,
    'payment_status', v_sub.payment_status,
    'upi_reference', v_sub.upi_reference,
    'is_demo_payment', v_sub.is_demo_payment,
    'duplicate', false
  );
end;
$$;

-- 10. Customer RPC: submit/update UPI reference on own unpaid UPI order/plan
--     (NEVER allows marking payment as paid or overriding is_demo_payment)
create or replace function public.submit_payment_reference(
  p_kind text,
  p_record_id uuid,
  p_upi_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_ref text;
  v_order public.orders%rowtype;
  v_sub public.tiffin_subscriptions%rowtype;
  v_is_demo boolean := public.is_demo_payment_mode();
begin
  if v_uid is null then
    raise exception 'Please log in to submit a payment reference.';
  end if;
  if v_kind not in ('order', 'tiffin') then
    raise exception 'Invalid record type.';
  end if;
  if nullif(trim(coalesce(p_upi_reference, '')), '') is null then
    raise exception 'Please enter your UPI transaction reference.';
  end if;

  if v_kind = 'order' then
    select * into v_order
    from public.orders
    where id = p_record_id and user_id = v_uid
    for update;

    if not found then
      raise exception 'Order not found.';
    end if;
    if v_order.payment_method <> 'upi' then
      raise exception 'Payment reference is only applicable to UPI orders.';
    end if;
    if v_order.order_status = 'cancelled' then
      raise exception 'Cannot submit payment reference for a cancelled order.';
    end if;
    if v_order.payment_status in ('paid', 'refunded') then
      raise exception 'Payment is already %.', v_order.payment_status;
    end if;

    v_ref := public.assert_unique_upi_reference(p_upi_reference, 'order', v_order.id);
    perform set_config('app.payment_rpc', '1', true);

    update public.orders
    set upi_reference = v_ref,
        is_demo_payment = v_is_demo,
        payment_status = 'awaiting_verification',
        payment_verification_note = null
    where id = v_order.id
    returning * into v_order;

    return jsonb_build_object(
      'id', v_order.id,
      'code', v_order.order_code,
      'payment_method', v_order.payment_method,
      'payment_status', v_order.payment_status,
      'upi_reference', v_order.upi_reference,
      'is_demo_payment', v_order.is_demo_payment
    );
  else
    select * into v_sub
    from public.tiffin_subscriptions
    where id = p_record_id and user_id = v_uid
    for update;

    if not found then
      raise exception 'Tiffin plan not found.';
    end if;
    if v_sub.payment_method <> 'upi' then
      raise exception 'Payment reference is only applicable to UPI plans.';
    end if;
    if v_sub.status in ('cancelled', 'completed') then
      raise exception 'Cannot submit payment reference for a % plan.', v_sub.status;
    end if;
    if v_sub.payment_status in ('paid', 'refunded') then
      raise exception 'Payment is already %.', v_sub.payment_status;
    end if;

    v_ref := public.assert_unique_upi_reference(p_upi_reference, 'tiffin', v_sub.id);
    perform set_config('app.payment_rpc', '1', true);

    update public.tiffin_subscriptions
    set upi_reference = v_ref,
        is_demo_payment = v_is_demo,
        payment_status = 'awaiting_verification',
        payment_verification_note = null
    where id = v_sub.id
    returning * into v_sub;

    return jsonb_build_object(
      'id', v_sub.id,
      'code', v_sub.plan_code,
      'payment_method', v_sub.payment_method,
      'payment_status', v_sub.payment_status,
      'upi_reference', v_sub.upi_reference,
      'is_demo_payment', v_sub.is_demo_payment
    );
  end if;
end;
$$;

-- 11. Admin-only payment verification RPCs (enforces refund confirmation!)
create or replace function public.verify_order_payment(
  p_order_id uuid,
  p_status text,
  p_note text default null,
  p_refund_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(trim(coalesce(p_status, '')));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_order public.orders%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only admins can verify payments.';
  end if;
  if v_status not in ('paid', 'rejected', 'refunded') then
    raise exception 'Invalid verification status.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_status = 'paid' then
    if v_order.order_status = 'cancelled' then
      raise exception 'Cannot mark a cancelled order as paid.';
    end if;
    if v_order.payment_status not in ('pending', 'awaiting_verification', 'rejected') then
      raise exception 'Order payment is already %.', v_order.payment_status;
    end if;
  elsif v_status = 'rejected' then
    if v_order.payment_method <> 'upi' then
      raise exception 'Only UPI payments can be rejected.';
    end if;
    if v_order.payment_status not in ('pending', 'awaiting_verification') then
      raise exception 'Cannot reject a payment that is already %.', v_order.payment_status;
    end if;
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Please provide a brief rejection reason.';
    end if;
  elsif v_status = 'refunded' then
    if v_order.payment_status <> 'paid' then
      raise exception 'Only paid orders can be marked as refunded.';
    end if;
    if not coalesce(p_refund_confirmed, false) or v_note is null or char_length(v_note) < 3 then
      raise exception 'Refund cannot be marked without explicit admin confirmation and refund reference/note.';
    end if;
  end if;

  perform set_config('app.payment_rpc', '1', true);

  update public.orders
  set payment_status = v_status,
      payment_verified_at = now(),
      payment_verified_by = auth.uid(),
      payment_verification_note = v_note
  where id = v_order.id
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'upi_reference', v_order.upi_reference,
    'is_demo_payment', v_order.is_demo_payment,
    'payment_verified_at', v_order.payment_verified_at,
    'payment_verification_note', v_order.payment_verification_note
  );
end;
$$;

create or replace function public.verify_tiffin_payment(
  p_subscription_id uuid,
  p_status text,
  p_note text default null,
  p_refund_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(trim(coalesce(p_status, '')));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_sub public.tiffin_subscriptions%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only admins can verify payments.';
  end if;
  if v_status not in ('paid', 'rejected', 'refunded') then
    raise exception 'Invalid verification status.';
  end if;

  select * into v_sub from public.tiffin_subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Tiffin plan not found.';
  end if;

  if v_status = 'paid' then
    if v_sub.status = 'cancelled' then
      raise exception 'Cannot mark a cancelled plan as paid.';
    end if;
    if v_sub.payment_status not in ('pending', 'awaiting_verification', 'rejected') then
      raise exception 'Plan payment is already %.', v_sub.payment_status;
    end if;
  elsif v_status = 'rejected' then
    if v_sub.payment_method <> 'upi' then
      raise exception 'Only UPI payments can be rejected.';
    end if;
    if v_sub.payment_status not in ('pending', 'awaiting_verification') then
      raise exception 'Cannot reject a payment that is already %.', v_sub.payment_status;
    end if;
    if v_note is null or char_length(v_note) < 3 then
      raise exception 'Please provide a brief rejection reason.';
    end if;
  elsif v_status = 'refunded' then
    if v_sub.payment_status <> 'paid' then
      raise exception 'Only paid plans can be marked as refunded.';
    end if;
    if not coalesce(p_refund_confirmed, false) or v_note is null or char_length(v_note) < 3 then
      raise exception 'Refund cannot be marked without explicit admin confirmation and refund reference/note.';
    end if;
  end if;

  perform set_config('app.payment_rpc', '1', true);

  update public.tiffin_subscriptions
  set payment_status = v_status,
      payment_verified_at = now(),
      payment_verified_by = auth.uid(),
      payment_verification_note = v_note
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_sub.id,
    'plan_code', v_sub.plan_code,
    'payment_method', v_sub.payment_method,
    'payment_status', v_sub.payment_status,
    'upi_reference', v_sub.upi_reference,
    'is_demo_payment', v_sub.is_demo_payment,
    'payment_verified_at', v_sub.payment_verified_at,
    'payment_verification_note', v_sub.payment_verification_note
  );
end;
$$;

-- 12. Least-privilege execute grants
revoke execute on function public.assert_unique_upi_reference(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb) from public, anon;
revoke execute on function public.create_tiffin_subscription(jsonb) from public, anon;
revoke execute on function public.submit_payment_reference(text, uuid, text) from public, anon;
revoke execute on function public.verify_order_payment(uuid, text, text, boolean) from public, anon;
revoke execute on function public.verify_tiffin_payment(uuid, text, text, boolean) from public, anon;

grant execute on function public.is_demo_payment_mode() to anon, authenticated;
grant execute on function public.place_order(jsonb) to authenticated;
grant execute on function public.create_tiffin_subscription(jsonb) to authenticated;
grant execute on function public.submit_payment_reference(text, uuid, text) to authenticated;
grant execute on function public.verify_order_payment(uuid, text, text, boolean) to authenticated;
grant execute on function public.verify_tiffin_payment(uuid, text, text, boolean) to authenticated;

-- Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';

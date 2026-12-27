-- ============================================================================
-- Mom's Magic — Phase 2 Migration 002: Server-Side RPC Functions
-- All prices, totals, availability, dates (India time: Asia/Kolkata),
-- and idempotency checks are enforced on the database server.
-- The browser NEVER supplies trusted prices, totals, roles, or statuses.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PLACE ORDER (Cash on Delivery v1)
-- p_payload example:
-- {
--   "idempotency_key": "uuid-from-client-per-checkout-attempt",
--   "customer_name": "Priya Sharma",
--   "customer_email": "priya@example.com",
--   "customer_phone": "9876543210",
--   "delivery_address": "Hostel B, Room 204",
--   "tip_amount": 20,
--   "notes": "",
--   "items": [
--     {
--       "dish_id": "dal-tadka-thali",
--       "quantity": 2,
--       "customisations": {
--         "rotis": 3,
--         "rice_id": "half",
--         "include_dal": true,
--         "dal_type_id": "tadka",
--         "sabzi_id": "sabzi-2",
--         "salad": true,
--         "curd": false,
--         "addon_ids": ["pickle", "papad"]
--       }
--     }
--   ]
-- }
-- ----------------------------------------------------------------------------
create or replace function public.place_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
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
  v_tip integer := 0;
  v_delivery_fee integer := 0; -- Placeholder: update once owner confirms delivery fee policy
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
  -- Prevent duplicate submissions on double-click / network retry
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
        'payment_status', v_existing.payment_status,
        'duplicate', true
      );
    end if;
  end if;

  -- Basic validation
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

  -- Validate tip (non-negative whole rupees, capped at 500)
  if p_payload ? 'tip_amount' and (p_payload ->> 'tip_amount') ~ '^\d+$' then
    v_tip := least(greatest((p_payload ->> 'tip_amount')::integer, 0), 500);
  end if;

  -- Load thali extra-roti unit price from addons table if present
  select price into v_roti_price
  from public.addons
  where id = 'thali-roti-extra' and available = true;
  v_roti_price := coalesce(v_roti_price, 10);

  -- Validate and price every cart item on the server
  for v_item in select * from jsonb_array_elements(v_items)
  loop
    select * into v_dish
    from public.dishes
    where id = (v_item ->> 'dish_id');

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
      -- Rotis (0..6, default 2)
      v_roti_count := v_roti_default;
      if v_cust ? 'rotis' and (v_cust ->> 'rotis') ~ '^\d+$' then
        v_roti_count := least(greatest((v_cust ->> 'rotis')::integer, 0), 6);
      end if;
      if v_roti_count <> v_roti_default then
        v_unit_extra := v_unit_extra + ((v_roti_count - v_roti_default) * v_roti_price);
      end if;

      -- Rice
      v_rice_id := coalesce(v_cust ->> 'rice_id', 'none');
      if v_rice_id <> 'none' then
        select price into v_opt_price
        from public.addons
        where scope = 'thali' and group_name = 'rice' and id = 'thali-rice-' || v_rice_id and available = true;
        if found then
          v_unit_extra := v_unit_extra + v_opt_price;
        else
          v_rice_id := 'none';
        end if;
      end if;

      -- Dal
      v_dal_include := coalesce((v_cust ->> 'include_dal')::boolean, true);
      v_dal_type_id := coalesce(v_cust ->> 'dal_type_id', 'plain');
      if v_dal_include then
        select price into v_opt_price
        from public.addons
        where scope = 'thali' and group_name = 'dal_type' and id = 'thali-dal-' || v_dal_type_id and available = true;
        if found then
          v_unit_extra := v_unit_extra + v_opt_price;
        else
          v_dal_type_id := 'plain';
        end if;
      end if;

      -- Sabzi
      v_sabzi_id := coalesce(v_cust ->> 'sabzi_id', 'sabzi-1');
      select price into v_opt_price
      from public.addons
      where scope = 'thali' and group_name = 'sabzi' and id = 'thali-' || v_sabzi_id and available = true;
      if found then
        v_unit_extra := v_unit_extra + v_opt_price;
      end if;

      -- Salad & Curd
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

      -- Addons array (store only validated active addon IDs)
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

  insert into public.orders (
    user_id,
    idempotency_key,
    customer_name,
    customer_email,
    customer_phone,
    delivery_address,
    subtotal,
    tip_amount,
    delivery_fee,
    total_amount,
    payment_method,
    payment_status,
    order_status,
    notes
  )
  values (
    v_user_id,
    v_idem,
    v_name,
    v_email,
    v_phone,
    v_address,
    v_subtotal,
    v_tip,
    v_delivery_fee,
    v_subtotal + v_tip + v_delivery_fee,
    'cod',
    'pending',
    'pending',
    v_notes
  )
  returning * into v_order;

  for v_prep in select * from jsonb_array_elements(v_prepared_items)
  loop
    insert into public.order_items (
      order_id,
      dish_id,
      dish_name,
      quantity,
      unit_base_price,
      customisations,
      unit_total_price,
      line_total_price
    )
    values (
      v_order.id,
      v_prep ->> 'dish_id',
      v_prep ->> 'dish_name',
      (v_prep ->> 'quantity')::integer,
      (v_prep ->> 'unit_base_price')::integer,
      v_prep -> 'customisations',
      (v_prep ->> 'unit_total_price')::integer,
      (v_prep ->> 'line_total_price')::integer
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
    'payment_status', v_order.payment_status,
    'duplicate', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. CREATE TIFFIN SUBSCRIPTION (uses India time: Asia/Kolkata)
-- ----------------------------------------------------------------------------
create or replace function public.create_tiffin_subscription(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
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
  v_saved_slots jsonb := '[]'::jsonb;
  v_sub public.tiffin_subscriptions%rowtype;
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
        'duplicate', true
      );
    end if;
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

  -- Optional pause range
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

  -- Weekdays
  if p_payload ? 'weekdays' and jsonb_typeof(p_payload -> 'weekdays') = 'array' then
    select coalesce(array_agg(distinct value::integer), '{}'::integer[])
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

  select price into v_roti_extra_price from public.addons where id = 'tiffin-roti-extra' and available = true;
  v_roti_extra_price := coalesce(v_roti_extra_price, 10);

  for v_slot_in in select * from jsonb_array_elements(v_slots)
  loop
    select * into v_menu_row
    from public.daily_tiffin_menus
    where menu_date = v_menu_date
      and slot = (v_slot_in ->> 'slot')
      and active = true;

    if not found then
      raise exception 'Tiffin slot % is not available for %.', coalesce(v_slot_in ->> 'slot', 'unknown'), v_menu_date;
    end if;

    v_slot_extra := 0;

    v_roti_type := coalesce(v_slot_in ->> 'roti_type', 'roti');
    v_spice := coalesce(v_slot_in ->> 'spice_level', 'medium');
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
        'slot_total', v_slot_total
      )
    );
  end loop;

  -- Calculate scheduled days accurately for weekly (7-day window) or monthly (30-day window)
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
    user_id,
    idempotency_key,
    customer_name,
    customer_email,
    delivery_address,
    delivery_time,
    menu_date,
    plan_type,
    start_date,
    weekdays,
    slots,
    per_day_price,
    scheduled_days,
    total_price,
    pause_from,
    pause_to,
    pause_status,
    payment_method,
    payment_status,
    status
  )
  values (
    v_user_id,
    v_idem,
    v_name,
    v_email,
    v_address,
    v_delivery_time,
    v_menu_date,
    v_plan_type,
    v_start_date,
    v_weekdays,
    v_saved_slots,
    v_per_day,
    v_scheduled_days,
    v_total_price,
    v_pause_from,
    v_pause_to,
    case when v_pause_from is not null then 'requested' else 'none' end,
    'cod',
    'pending',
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
    'duplicate', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. CUSTOMER: REQUEST PAUSE/SKIP ON OWN TIFFIN PLAN
-- ----------------------------------------------------------------------------
create or replace function public.request_tiffin_pause(
  p_subscription_id uuid,
  p_pause_from date,
  p_pause_to date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_sub public.tiffin_subscriptions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please log in to manage your tiffin plan.';
  end if;
  if p_pause_from is null or p_pause_to is null or p_pause_to < p_pause_from then
    raise exception 'Please choose a valid pause date range.';
  end if;
  if p_pause_from < v_today_ist then
    raise exception 'Pause start date cannot be in the past (India time).';
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = p_subscription_id
    and user_id = auth.uid();

  if not found then
    raise exception 'Tiffin plan not found.';
  end if;
  if v_sub.status in ('cancelled', 'completed') then
    raise exception 'This plan can no longer be paused.';
  end if;

  update public.tiffin_subscriptions
  set pause_from = p_pause_from,
      pause_to = p_pause_to,
      pause_status = 'requested'
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_sub.id,
    'pause_from', v_sub.pause_from,
    'pause_to', v_sub.pause_to,
    'pause_status', v_sub.pause_status
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. CUSTOMER: CANCEL OWN TIFFIN PLAN
-- ----------------------------------------------------------------------------
create or replace function public.cancel_tiffin_subscription(p_subscription_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please log in to cancel your tiffin plan.';
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = p_subscription_id
    and user_id = auth.uid();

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

  return jsonb_build_object(
    'id', v_sub.id,
    'status', v_sub.status
  );
end;
$$;

-- Explicit RPC execute grants
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.place_order(jsonb) to anon, authenticated;
grant execute on function public.create_tiffin_subscription(jsonb) to anon, authenticated;
grant execute on function public.request_tiffin_pause(uuid, date, date) to authenticated;
grant execute on function public.cancel_tiffin_subscription(uuid) to authenticated;

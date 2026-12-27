-- ============================================================================
-- Mom's Magic — Migration 004: Delivery Fee, 10-Min Order Cancel & 9 PM Tiffin Cutoff
-- Placeholder rules (confirm before launch):
--   - City: Lucknow
--   - Delivery fee: ₹30 below ₹199; Free at ₹199 or more
--   - Individual order cancel window: 10 minutes from created_at
--   - Daily Tiffin pause/skip cutoff: strictly before 9:00 PM IST the day before
-- ============================================================================

-- 1. Update place_order to calculate ₹30 / Free (>= ₹199) delivery fee server-side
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

  -- Server-enforced delivery fee rule (Lucknow placeholder)
  v_delivery_fee := case when v_subtotal >= v_free_above then 0 else v_flat_fee end;

  insert into public.orders (
    user_id, idempotency_key, customer_name, customer_email, customer_phone, delivery_address,
    subtotal, tip_amount, delivery_fee, total_amount, payment_method, payment_status, order_status, notes
  )
  values (
    v_user_id, v_idem, v_name, v_email, v_phone, v_address,
    v_subtotal, v_tip, v_delivery_fee, v_subtotal + v_tip + v_delivery_fee, 'cod', 'pending', 'pending', v_notes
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
    'payment_status', v_order.payment_status,
    'duplicate', false
  );
end;
$$;

-- 2. Customer RPC: cancel own individual order ONLY within 10 minutes
create or replace function public.cancel_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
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
    and user_id = auth.uid();

  if not found then
    raise exception 'Order not found.';
  end if;
  if v_order.order_status = 'cancelled' then
    raise exception 'This order is already cancelled.';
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

-- 3. Update request_tiffin_pause to enforce 9:00 PM IST day-before cutoff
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
  v_cutoff timestamptz;
  v_sub public.tiffin_subscriptions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please log in to manage your tiffin plan.';
  end if;
  if p_pause_from is null or p_pause_to is null or p_pause_to < p_pause_from then
    raise exception 'Please choose a valid pause date range.';
  end if;

  -- Cutoff is 9:00 PM IST on the day before p_pause_from
  v_cutoff := ((p_pause_from - 1) + time '21:00:00') at time zone 'Asia/Kolkata';
  if now() >= v_cutoff then
    raise exception 'Cutoff passed for this delivery.';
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

grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.request_tiffin_pause(uuid, date, date) to authenticated;

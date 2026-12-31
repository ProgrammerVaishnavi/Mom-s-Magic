-- ============================================================================
-- Mom's Magic — PROPOSAL 013: Admin Dish Catalogue & Daily Dish Inventory
-- STATUS: PROPOSAL ONLY — test in isolation, then staging (cgoyeohykdtbfceiyluc),
--         then request explicit owner approval before production.
-- LOCATION: supabase/proposals/ (never auto-deployed).
--
-- Dependencies: 001–006, 008–012.
-- Does NOT touch migration 007, public.addresses (011), or daily_tiffin_menus.
--
-- FEATURES & SECURITY GUARANTEES:
-- 1. Separates permanent Dish Catalogue (public.dishes) from date-based
--    sellable portion inventory (public.daily_dish_inventory, IST dates).
-- 2. Reuses existing `menu-images` Storage bucket & admin-only upload policies.
-- 3. Archive support (`dishes.is_archived`) keeps historical order items intact.
-- 4. Atomic `FOR UPDATE` stock deduction inside `place_order()` (prevents
--    overselling, negative stock, and duplicate deductions on retry).
-- 5. Exact-once stock restoration inside `cancel_order()` to the ORIGINAL
--    `orders.inventory_date` (strictly preserves <=10 min & pre-prep rules).
-- 6. Admin cannot reduce `prepared_qty` below already `reserved_qty`.
-- 7. `copy_previous_dish_menu()` copies as 'draft' with `reserved_qty = 0`
--    (never copies old reservations or auto-publishes old stock).
-- 8. Preserves ALL 004/006/010/012 pricing, delivery fee, auth-only checkout,
--    COD, Demo UPI (server-enforced), unique UTR, and verification rules.
--
-- Rollback script: supabase/proposals/013_daily_dish_inventory_rollback.sql
-- ============================================================================

-- 1. Additive columns on dishes, orders, and order_items (backward-compatible)
alter table public.dishes
  add column if not exists is_archived boolean not null default false,
  add column if not exists allow_customisation boolean not null default true;

alter table public.orders
  add column if not exists inventory_date date,
  add column if not exists stock_restored boolean not null default false;

alter table public.order_items
  add column if not exists inventory_reserved boolean not null default false;

-- 2. Date-based Daily Dish Inventory (sellable portions, separate from tiffin)
create table if not exists public.daily_dish_inventory (
  id uuid primary key default gen_random_uuid(),
  menu_date date not null,
  dish_id text not null references public.dishes (id) on delete restrict,
  prepared_qty integer not null default 0 check (prepared_qty >= 0),
  reserved_qty integer not null default 0 check (reserved_qty >= 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'unavailable')),
  notes text,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (menu_date, dish_id),
  constraint daily_dish_inv_reserved_le_prepared_chk check (reserved_qty <= prepared_qty)
);

create index if not exists idx_daily_dish_inv_date_status
  on public.daily_dish_inventory (menu_date, status);
create index if not exists idx_daily_dish_inv_dish_id
  on public.daily_dish_inventory (dish_id);

drop trigger if exists trg_daily_dish_inv_updated_at on public.daily_dish_inventory;
create trigger trg_daily_dish_inv_updated_at
  before update on public.daily_dish_inventory
  for each row execute function public.set_updated_at();

-- Trigger: prevent reducing prepared_qty below reserved_qty even on direct admin SQL/API update
create or replace function public.guard_daily_dish_inventory_stock()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.prepared_qty < new.reserved_qty then
    raise exception 'Cannot reduce prepared stock (%) below already reserved quantity (%).',
      new.prepared_qty, new.reserved_qty;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_daily_dish_inv_guard_stock on public.daily_dish_inventory;
create trigger trg_daily_dish_inv_guard_stock
  before insert or update on public.daily_dish_inventory
  for each row execute function public.guard_daily_dish_inventory_stock();

-- 3. Enable RLS & least-privilege grants on public.daily_dish_inventory
alter table public.daily_dish_inventory enable row level security;

drop policy if exists "daily_dish_inv_public_read_published" on public.daily_dish_inventory;
create policy "daily_dish_inv_public_read_published"
  on public.daily_dish_inventory for select
  using (status = 'published' or public.is_admin());

drop policy if exists "daily_dish_inv_admin_insert" on public.daily_dish_inventory;
create policy "daily_dish_inv_admin_insert"
  on public.daily_dish_inventory for insert
  with check (public.is_admin());

drop policy if exists "daily_dish_inv_admin_update" on public.daily_dish_inventory;
create policy "daily_dish_inv_admin_update"
  on public.daily_dish_inventory for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "daily_dish_inv_admin_delete" on public.daily_dish_inventory;
create policy "daily_dish_inv_admin_delete"
  on public.daily_dish_inventory for delete
  using (public.is_admin());

grant select on table public.daily_dish_inventory to anon, authenticated;
grant insert, update, delete on table public.daily_dish_inventory to authenticated;

-- 4. Upgrade place_order() with atomic IST daily dish stock deduction
--    Preserves ALL 004/006/010/012 pricing, delivery fee, auth, COD/Demo UPI & UTR rules!
create or replace function public.place_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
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
  v_inv public.daily_dish_inventory%rowtype;
  v_inv_reserved boolean;
  v_any_inv_reserved boolean := false;
  v_remaining integer;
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

  -- Idempotency check FIRST (prevents duplicate order & double stock deduction!)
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
        'inventory_date', v_existing.inventory_date,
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
    if coalesce(v_dish.is_archived, false) then
      raise exception 'Sorry, % is no longer available.', v_dish.name;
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

    -- Lock & enforce today's IST Daily Dish Inventory if configured for this dish
    v_inv_reserved := false;
    select * into v_inv
    from public.daily_dish_inventory
    where menu_date = v_today_ist
      and dish_id = v_dish.id
    for update;

    if found then
      if v_inv.status = 'unavailable' then
        raise exception 'Sorry, % is currently unavailable today.', v_dish.name;
      end if;
      if v_inv.status = 'published' then
        v_remaining := v_inv.prepared_qty - v_inv.reserved_qty;
        if v_remaining <= 0 then
          raise exception 'Sorry, % is sold out today.', v_dish.name;
        end if;
        if v_qty > v_remaining then
          raise exception 'Only % serving(s) of % left today.', v_remaining, v_dish.name;
        end if;
        update public.daily_dish_inventory
        set reserved_qty = reserved_qty + v_qty
        where id = v_inv.id;
        v_inv_reserved := true;
        v_any_inv_reserved := true;
      end if;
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
        'line_total_price', v_line_total,
        'inventory_reserved', v_inv_reserved
      )
    );
  end loop;

  v_delivery_fee := case when v_subtotal >= v_free_above then 0 else v_flat_fee end;

  insert into public.orders (
    user_id, idempotency_key, customer_name, customer_email, customer_phone, delivery_address,
    subtotal, tip_amount, delivery_fee, total_amount,
    payment_method, payment_status, upi_reference, is_demo_payment,
    inventory_date, stock_restored,
    order_status, notes
  )
  values (
    v_user_id, v_idem, v_name, v_email, v_phone, v_address,
    v_subtotal, v_tip, v_delivery_fee, v_subtotal + v_tip + v_delivery_fee,
    v_payment_method, v_payment_status, v_upi_ref, v_is_demo,
    case when v_any_inv_reserved then v_today_ist else null end, false,
    'pending', v_notes
  )
  returning * into v_order;

  for v_prep in select * from jsonb_array_elements(v_prepared_items)
  loop
    insert into public.order_items (
      order_id, dish_id, dish_name, quantity, unit_base_price, customisations,
      unit_total_price, line_total_price, inventory_reserved
    )
    values (
      v_order.id, v_prep ->> 'dish_id', v_prep ->> 'dish_name', (v_prep ->> 'quantity')::integer,
      (v_prep ->> 'unit_base_price')::integer, v_prep -> 'customisations',
      (v_prep ->> 'unit_total_price')::integer, (v_prep ->> 'line_total_price')::integer,
      coalesce((v_prep ->> 'inventory_reserved')::boolean, false)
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
    'inventory_date', v_order.inventory_date,
    'duplicate', false
  );
end;
$$;

-- 5. Upgrade cancel_order() — restores reserved portions EXACTLY ONCE to original inventory_date
--    Strictly preserves <= 10 minute AND pre-preparation ('pending', 'confirmed') rules!
create or replace function public.cancel_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_it record;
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

  if v_order.inventory_date is not null and not coalesce(v_order.stock_restored, false) then
    for v_it in
      select dish_id, quantity
      from public.order_items
      where order_id = v_order.id
        and inventory_reserved = true
        and dish_id is not null
    loop
      update public.daily_dish_inventory
      set reserved_qty = greatest(0, reserved_qty - v_it.quantity)
      where menu_date = v_order.inventory_date
        and dish_id = v_it.dish_id;
    end loop;
  end if;

  update public.orders
  set order_status = 'cancelled',
      stock_restored = case when inventory_date is not null then true else stock_restored end
  where id = v_order.id
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'order_status', v_order.order_status,
    'stock_restored', v_order.stock_restored
  );
end;
$$;

-- 6. Admin-only helper: upsert/adjust daily dish stock (never below reserved_qty)
create or replace function public.adjust_daily_dish_stock(
  p_menu_date date,
  p_dish_id text,
  p_prepared_qty integer,
  p_status text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inv public.daily_dish_inventory%rowtype;
  v_next_status text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can manage daily inventory.';
  end if;
  if p_menu_date is null then
    raise exception 'Menu date is required.';
  end if;
  if p_prepared_qty is null or p_prepared_qty < 0 then
    raise exception 'Prepared quantity must be 0 or more.';
  end if;
  if not exists (select 1 from public.dishes where id = p_dish_id) then
    raise exception 'Dish not found.';
  end if;

  select * into v_inv
  from public.daily_dish_inventory
  where menu_date = p_menu_date
    and dish_id = p_dish_id
  for update;

  if found then
    if p_prepared_qty < v_inv.reserved_qty then
      raise exception 'Cannot reduce prepared stock (%) below already reserved quantity (%).',
        p_prepared_qty, v_inv.reserved_qty;
    end if;
    v_next_status := coalesce(nullif(lower(trim(coalesce(p_status, ''))), ''), v_inv.status);
    if v_next_status not in ('draft', 'published', 'unavailable') then
      raise exception 'Invalid inventory status.';
    end if;
    update public.daily_dish_inventory
    set prepared_qty = p_prepared_qty,
        status = v_next_status,
        notes = coalesce(p_notes, v_inv.notes),
        updated_by = auth.uid()
    where id = v_inv.id
    returning * into v_inv;
  else
    v_next_status := coalesce(nullif(lower(trim(coalesce(p_status, ''))), ''), 'draft');
    if v_next_status not in ('draft', 'published', 'unavailable') then
      raise exception 'Invalid inventory status.';
    end if;
    insert into public.daily_dish_inventory (
      menu_date, dish_id, prepared_qty, reserved_qty, status, notes, updated_by
    )
    values (
      p_menu_date, p_dish_id, p_prepared_qty, 0, v_next_status, nullif(trim(coalesce(p_notes, '')), ''), auth.uid()
    )
    returning * into v_inv;
  end if;

  return to_jsonb(v_inv);
end;
$$;

-- 7. Admin-only helper: copy previous day's menu as DRAFT with reserved_qty = 0
create or replace function public.copy_previous_dish_menu(
  p_target_date date,
  p_source_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_src date := p_source_date;
  v_copied integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Only admins can copy daily menus.';
  end if;
  if p_target_date is null then
    raise exception 'Target date is required.';
  end if;

  if v_src is null then
    select max(menu_date) into v_src
    from public.daily_dish_inventory
    where menu_date < p_target_date;
  end if;

  if v_src is null then
    return jsonb_build_object('copied', 0, 'source_date', null, 'target_date', p_target_date);
  end if;

  insert into public.daily_dish_inventory (
    menu_date, dish_id, prepared_qty, reserved_qty, status, notes, updated_by
  )
  select
    p_target_date,
    i.dish_id,
    i.prepared_qty,
    0,           -- NEVER copy previous reserved quantities
    'draft',     -- NEVER auto-publish old stock
    i.notes,
    auth.uid()
  from public.daily_dish_inventory i
  join public.dishes d on d.id = i.dish_id
  where i.menu_date = v_src
    and coalesce(d.is_archived, false) = false
  on conflict (menu_date, dish_id) do nothing;

  get diagnostics v_copied = row_count;
  return jsonb_build_object('copied', v_copied, 'source_date', v_src, 'target_date', p_target_date);
end;
$$;

-- 8. Least-privilege execute grants
revoke execute on function public.place_order(jsonb) from public, anon;
revoke execute on function public.cancel_order(uuid) from public, anon;
revoke execute on function public.adjust_daily_dish_stock(date, text, integer, text, text) from public, anon;
revoke execute on function public.copy_previous_dish_menu(date, date) from public, anon;

grant execute on function public.place_order(jsonb) to authenticated;
grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.adjust_daily_dish_stock(date, text, integer, text, text) to authenticated;
grant execute on function public.copy_previous_dish_menu(date, date) to authenticated;

-- Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';

-- ============================================================================
-- Mom's Magic — Phase 2 Migration 001: Core Schema & Row Level Security (RLS)
-- Backend: Supabase (PostgreSQL)
--
-- SECURITY GUARANTEES:
-- 1. RLS is enabled on EVERY table.
-- 2. Customers can only read/manage their own profiles, addresses, orders,
--    order items, and tiffin subscriptions.
-- 3. Public (anon + authenticated) can ONLY read menu tables
--    (dishes, addons, daily_tiffin_menus).
-- 4. Users CANNOT change their own role, order_status, payment_status,
--    or prices/totals.
-- 5. Admin rights are checked in Postgres via public.is_admin().
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- Shared updated_at trigger function
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES (extends auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  phone text,
  avatar_url text,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Helper: check if the current authenticated user is an admin in the database
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Prevent non-admin users from escalating their own role (defense in depth)
create or replace function public.prevent_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'You are not allowed to change account roles.';
  end if;
  return new;
end;
$$;

create trigger trg_profiles_prevent_role_change
  before update on public.profiles
  for each row execute function public.prevent_role_change();

-- Automatically create a customer profile whenever a user signs up via Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, phone, avatar_url, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    'customer'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. ADDRESSES (customer delivery addresses)
-- ----------------------------------------------------------------------------
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (label in ('Home', 'Hostel', 'PG', 'Other')),
  recipient_name text not null check (char_length(trim(recipient_name)) > 0),
  phone text not null check (char_length(regexp_replace(phone, '\D', '', 'g')) between 7 and 15),
  full_address text not null check (char_length(trim(full_address)) > 0),
  area text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_addresses_user_id on public.addresses (user_id);

create trigger trg_addresses_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. DISHES (public read menu, admin write)
-- ----------------------------------------------------------------------------
create table if not exists public.dishes (
  id text primary key,
  name text not null check (char_length(trim(name)) > 0),
  description text not null default '',
  price integer not null check (price >= 0), -- INR whole rupees
  diet_type text not null check (diet_type in ('veg', 'nonveg')),
  cuisine text not null,
  meal_type text not null,
  categories text[] not null default '{}',
  available boolean not null default true,
  delivery_time text not null default 'Within 1 hour',
  featured boolean not null default false,
  image_query text not null default '',
  image_path text,
  is_sample_data boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dishes_available on public.dishes (available);
create index if not exists idx_dishes_diet_type on public.dishes (diet_type);
create index if not exists idx_dishes_cuisine on public.dishes (cuisine);

create trigger trg_dishes_updated_at
  before update on public.dishes
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. ADDONS & CUSTOMISATION OPTIONS (thali + tiffin pricing source of truth)
-- ----------------------------------------------------------------------------
create table if not exists public.addons (
  id text primary key,
  scope text not null check (scope in ('thali', 'tiffin')),
  group_name text not null, -- e.g. 'roti_extra', 'rice', 'dal_type', 'sabzi', 'salad', 'curd', 'addon', 'roti_type', 'spice_level', 'achar', 'extra'
  label text not null,
  price integer not null check (price >= 0), -- INR whole rupees
  is_default boolean not null default false,
  available boolean not null default true,
  sort_order integer not null default 0,
  is_sample_data boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_addons_scope_group on public.addons (scope, group_name);

create trigger trg_addons_updated_at
  before update on public.addons
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. DAILY TIFFIN MENUS (Today's Meal — 4 slots per menu_date)
-- ----------------------------------------------------------------------------
create table if not exists public.daily_tiffin_menus (
  id uuid primary key default gen_random_uuid(),
  menu_date date not null,
  slot text not null check (slot in ('breakfast', 'brunch', 'lunch', 'dinner')),
  title text not null,
  partner_label text not null default 'Home chef partner',
  base_price integer not null check (base_price >= 0), -- INR whole rupees
  default_roti_count integer not null default 0 check (default_roti_count between 0 and 6),
  items jsonb not null default '[]'::jsonb, -- [{ "name": "...", "quantity": "..." }]
  delivery_slots jsonb not null default '[]'::jsonb, -- ["7:30 AM – 8:30 AM (to be confirmed)", ...]
  image_key text,
  image_query text not null default '',
  active boolean not null default true,
  is_sample_data boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (menu_date, slot)
);

create index if not exists idx_daily_tiffin_menus_date on public.daily_tiffin_menus (menu_date, active);

create trigger trg_daily_tiffin_menus_updated_at
  before update on public.daily_tiffin_menus
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. ORDERS (Cash on Delivery v1 — created ONLY via server-side RPC)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text unique not null default ('MM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid references public.profiles (id) on delete set null,
  idempotency_key text unique,
  customer_name text not null check (char_length(trim(customer_name)) > 0),
  customer_email text not null,
  customer_phone text not null,
  delivery_address text not null check (char_length(trim(delivery_address)) > 0),
  subtotal integer not null check (subtotal >= 0),
  tip_amount integer not null default 0 check (tip_amount >= 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0), -- 0 placeholder until owner confirms fee
  total_amount integer not null check (total_amount >= 0),
  payment_method text not null default 'cod' check (payment_method in ('cod')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'refunded')),
  order_status text not null default 'pending' check (order_status in ('pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_user_id on public.orders (user_id, created_at desc);
create index if not exists idx_orders_status on public.orders (order_status, created_at desc);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. ORDER ITEMS (immutable snapshot written by place_order RPC)
-- ----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  dish_id text references public.dishes (id) on delete set null,
  dish_name text not null,
  quantity integer not null check (quantity between 1 and 20),
  unit_base_price integer not null check (unit_base_price >= 0),
  customisations jsonb not null default '{}'::jsonb,
  unit_total_price integer not null check (unit_total_price >= 0),
  line_total_price integer not null check (line_total_price >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order_id on public.order_items (order_id);

-- ----------------------------------------------------------------------------
-- 8. TIFFIN SUBSCRIPTIONS (created ONLY via server-side RPC)
-- ----------------------------------------------------------------------------
create table if not exists public.tiffin_subscriptions (
  id uuid primary key default gen_random_uuid(),
  plan_code text unique not null default ('TF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid references public.profiles (id) on delete set null,
  idempotency_key text unique,
  customer_name text not null default '',
  customer_email text not null default '',
  delivery_address text not null check (char_length(trim(delivery_address)) > 0),
  delivery_time text not null default '',
  menu_date date not null,
  plan_type text not null check (plan_type in ('one-day', 'weekly', 'monthly')),
  start_date date not null,
  weekdays integer[] not null default '{1,2,3,4,5,6}', -- 0=Sun..6=Sat
  slots jsonb not null default '[]'::jsonb, -- server-computed snapshot of each slot & customisation
  per_day_price integer not null check (per_day_price >= 0),
  scheduled_days integer not null check (scheduled_days >= 1),
  total_price integer not null check (total_price >= 0),
  pause_from date,
  pause_to date,
  pause_status text not null default 'none' check (pause_status in ('none', 'requested', 'approved', 'rejected')),
  payment_method text not null default 'cod' check (payment_method in ('cod')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'refunded')),
  status text not null default 'pending' check (status in ('pending', 'active', 'paused', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (pause_from is null or pause_to is null or pause_to >= pause_from)
);

create index if not exists idx_tiffin_subs_user_id on public.tiffin_subscriptions (user_id, created_at desc);
create index if not exists idx_tiffin_subs_status on public.tiffin_subscriptions (status, created_at desc);

create trigger trg_tiffin_subs_updated_at
  before update on public.tiffin_subscriptions
  for each row execute function public.set_updated_at();

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.dishes enable row level security;
alter table public.addons enable row level security;
alter table public.daily_tiffin_menus enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.tiffin_subscriptions enable row level security;

-- PROFILES policies
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "profiles_update_own_or_admin"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- ADDRESSES policies (customers manage only their own)
create policy "addresses_select_own_or_admin"
  on public.addresses for select
  using (auth.uid() = user_id or public.is_admin());

create policy "addresses_insert_own"
  on public.addresses for insert
  with check (auth.uid() = user_id);

create policy "addresses_update_own"
  on public.addresses for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "addresses_delete_own"
  on public.addresses for delete
  using (auth.uid() = user_id);

-- DISHES policies (public read, admin write)
create policy "dishes_public_read"
  on public.dishes for select
  using (true);

create policy "dishes_admin_insert"
  on public.dishes for insert
  with check (public.is_admin());

create policy "dishes_admin_update"
  on public.dishes for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "dishes_admin_delete"
  on public.dishes for delete
  using (public.is_admin());

-- ADDONS policies (public read, admin write)
create policy "addons_public_read"
  on public.addons for select
  using (true);

create policy "addons_admin_insert"
  on public.addons for insert
  with check (public.is_admin());

create policy "addons_admin_update"
  on public.addons for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "addons_admin_delete"
  on public.addons for delete
  using (public.is_admin());

-- DAILY TIFFIN MENUS policies (public read active menus, admin full access)
create policy "daily_tiffin_public_read"
  on public.daily_tiffin_menus for select
  using (active = true or public.is_admin());

create policy "daily_tiffin_admin_insert"
  on public.daily_tiffin_menus for insert
  with check (public.is_admin());

create policy "daily_tiffin_admin_update"
  on public.daily_tiffin_menus for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "daily_tiffin_admin_delete"
  on public.daily_tiffin_menus for delete
  using (public.is_admin());

-- ORDERS policies (customers READ own only; writes go through place_order RPC or admin)
create policy "orders_select_own_or_admin"
  on public.orders for select
  using (auth.uid() = user_id or public.is_admin());

create policy "orders_admin_update"
  on public.orders for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "orders_admin_delete"
  on public.orders for delete
  using (public.is_admin());

-- ORDER ITEMS policies (customers READ items belonging to their own orders only)
create policy "order_items_select_own_or_admin"
  on public.order_items for select
  using (
    public.is_admin()
    or exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and o.user_id = auth.uid()
    )
  );

create policy "order_items_admin_modify"
  on public.order_items for all
  using (public.is_admin())
  with check (public.is_admin());

-- TIFFIN SUBSCRIPTIONS policies (customers READ own only; mutations via RPC or admin)
create policy "tiffin_subs_select_own_or_admin"
  on public.tiffin_subscriptions for select
  using (auth.uid() = user_id or public.is_admin());

create policy "tiffin_subs_admin_update"
  on public.tiffin_subscriptions for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "tiffin_subs_admin_delete"
  on public.tiffin_subscriptions for delete
  using (public.is_admin());

-- ============================================================================
-- TABLE GRANTS (least-privilege; RLS above still restricts row access)
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select on table public.dishes, public.addons, public.daily_tiffin_menus to anon, authenticated;
grant insert, update, delete on table public.dishes, public.addons, public.daily_tiffin_menus to authenticated;
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.addresses to authenticated;
grant select, update, delete on table public.orders, public.order_items, public.tiffin_subscriptions to authenticated;

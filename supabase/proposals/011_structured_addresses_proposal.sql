-- ============================================================================
-- Mom's Magic — PROPOSAL 011: Structured Delivery Addresses & Map Coordinates
-- STATUS: PROPOSAL ONLY — test on staging (cgoyeohykdtbfceiyluc) first,
--         then request owner approval before applying to production.
--
-- BACKWARD COMPATIBILITY:
-- - All new columns are nullable or have safe defaults.
-- - Existing rows in public.addresses are preserved 100% intact.
-- - Expands label check constraint to allow: Home, Hostel, PG, Work, Other.
-- - Existing RLS policies (addresses_select_own_or_admin, insert/update/delete
--   scoped strictly to auth.uid() = user_id) remain unchanged.
-- - Existing orders.delivery_address & tiffin_subscriptions.delivery_address
--   text snapshots are NOT altered by this migration or by editing addresses.
-- - Refreshes PostgREST schema cache via NOTIFY pgrst, 'reload schema'.
-- ============================================================================

alter table public.addresses
  add column if not exists details jsonb not null default '{}'::jsonb,
  add column if not exists city text not null default 'Lucknow',
  add column if not exists pincode text,
  add column if not exists landmark text,
  add column if not exists delivery_instructions text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists in_lucknow boolean;

-- Expand label check constraint idempotently to include 'Work'
do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'addresses'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%label%'
      and pg_get_constraintdef(c.oid) ilike '%Home%'
      and pg_get_constraintdef(c.oid) not ilike '%Work%'
  loop
    execute format('alter table public.addresses drop constraint if exists %I', v_conname);
  end loop;

  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'addresses'
      and c.conname = 'addresses_label_check'
  ) then
    alter table public.addresses
      add constraint addresses_label_check
      check (label in ('Home', 'Hostel', 'PG', 'Work', 'Other'));
  end if;
end $$;

-- Add safe validation constraints idempotently
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'addresses_pincode_format_chk'
  ) then
    alter table public.addresses
      add constraint addresses_pincode_format_chk
      check (pincode is null or pincode ~ '^\d{6}$');
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'addresses_latitude_range_chk'
  ) then
    alter table public.addresses
      add constraint addresses_latitude_range_chk
      check (latitude is null or (latitude >= -90 and latitude <= 90));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'addresses_longitude_range_chk'
  ) then
    alter table public.addresses
      add constraint addresses_longitude_range_chk
      check (longitude is null or (longitude >= -180 and longitude <= 180));
  end if;
end $$;

comment on column public.addresses.details is
  'Category-specific structured fields (flatNo/officeNo/roomNo, buildingName/hostelName/pgName, floor, college, addressDetails).';
comment on column public.addresses.in_lucknow is
  'Approximate map/locality check only (nullable for legacy rows); final serviceability confirmed at checkout.';

-- Refresh PostgREST schema cache so new columns & constraints apply immediately
notify pgrst, 'reload schema';

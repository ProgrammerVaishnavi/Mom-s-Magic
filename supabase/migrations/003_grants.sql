-- ============================================================================
-- Mom's Magic — Phase 4 Migration 003: Least-Privilege Table Grants
-- Run this in Supabase SQL Editor if anon/authenticated gets HTTP 401 (42501)
-- "permission denied for table dishes / addons / daily_tiffin_menus".
-- Row Level Security (RLS) policies from 001_initial_schema.sql STILL enforce
-- who can read/write every individual row.
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- Public menu tables: anyone can READ; only authenticated admins (checked by RLS is_admin()) can WRITE
grant select on table public.dishes, public.addons, public.daily_tiffin_menus to anon, authenticated;
grant insert, update, delete on table public.dishes, public.addons, public.daily_tiffin_menus to authenticated;

-- Customer tables: authenticated users only (row access strictly locked by RLS)
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.addresses to authenticated;
grant select, update, delete on table public.orders, public.order_items, public.tiffin_subscriptions to authenticated;

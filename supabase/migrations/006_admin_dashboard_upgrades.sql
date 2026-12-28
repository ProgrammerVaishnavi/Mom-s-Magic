-- ============================================================================
-- Mom's Magic — Migration 006: Admin Dashboard Upgrades & Image Storage
-- Non-breaking, idempotent migration (preserves all existing tables & data).
-- Run this in Supabase Dashboard → SQL Editor → New query → Run.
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
  add column if not exists available_portions integer check (available_portions is null or available_portions >= 0),
  add column if not exists status text not null default 'published'
    check (status in ('draft', 'published', 'unavailable'));

-- Backfill status cleanly for existing rows
update public.daily_tiffin_menus
set status = case when active then 'published' else 'unavailable' end
where status is null;

-- Allow optional extra daily menu slots (Evening Snacks & Salads & Fruits)
alter table public.daily_tiffin_menus
  drop constraint if exists daily_tiffin_menus_slot_check;

alter table public.daily_tiffin_menus
  add constraint daily_tiffin_menus_slot_check
  check (slot in ('breakfast', 'brunch', 'lunch', 'evening-snacks', 'salads-fruits', 'dinner'));

-- 2. Public-read, admin-write-only Storage bucket for uploaded food photos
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

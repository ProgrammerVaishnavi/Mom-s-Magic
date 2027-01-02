-- ============================================================================
-- Mom's Magic — Demo Daily Inventory & Upcoming Daily Tiffin Seed
-- STATUS: DEMO SEED (kept outside supabase/migrations/ — never auto-applied).
--         Test on staging (cgoyeohykdtbfceiyluc) FIRST.
--         Ask owner approval before running on production (adrbdmqrhqnprvavxpio).
--
-- SAFE & IDEMPOTENT:
--   - 100% DYNAMIC IST DATES: uses `(now() at time zone 'Asia/Kolkata')::date`
--     for today's dish inventory and `+1 .. +7 days` for upcoming Daily Tiffin
--     menus — stays relevant whenever the demo is run (zero hardcoded dates!).
--   - Reuses 8 EXISTING dish records (zero duplicates created).
--   - Keeps existing food photos (`image_path` / `assets/dishes/*.jpg`) intact.
--   - NEVER creates fake orders, customers, or revenue.
--   - Clearly labeled demo data (`notes = 'Demo inventory'`, `is_sample_data = true`).
--   - Keeps ordinary dish inventory (`daily_dish_inventory`) strictly separate
--     from Daily Tiffin subscription menus (`daily_tiffin_menus`).
--   - Never lowers `prepared_qty` below already `reserved_qty`.
--   - Never modifies migration 007 or existing customer/order records.
-- ============================================================================

begin;

-- 1. Ensure Veg Momos matches the requested demo example (Rs.60, 12 pieces/plate)
--    and Aloo Paratha with curd is active for today's demo menu.
update public.dishes
set price = 60,
    serving_size = '12 pieces per plate',
    available = true
where id = 'veg-momos'
  and coalesce(is_archived, false) = false;

update public.dishes
set serving_size = coalesce(nullif(trim(serving_size), ''), '1 plate (2 parathas + curd)'),
    available = true
where id = 'aloo-paratha-curd'
  and coalesce(is_archived, false) = false;

-- 2. Populate TODAY's IST Daily Dish Inventory (8 existing dishes)
with demo_stock(dish_id, prepared_qty, note) as (
  values
    ('veg-momos',           10, 'Demo inventory — 12 pieces per plate'),
    ('aloo-paratha-curd',   20, 'Demo inventory'),
    ('masala-dosa',         15, 'Demo inventory'),
    ('dal-tadka-thali',     25, 'Demo inventory'),
    ('rajma-chawal',        20, 'Demo inventory'),
    ('aloo-posto-rice',     10, 'Demo inventory'),
    ('seasonal-fruit-bowl', 15, 'Demo inventory'),
    ('fish-curry-rice',     10, 'Demo inventory')
)
insert into public.daily_dish_inventory (menu_date, dish_id, prepared_qty, reserved_qty, status, notes)
select
  (now() at time zone 'Asia/Kolkata')::date,
  ds.dish_id,
  ds.prepared_qty,
  0,
  'published',
  ds.note
from demo_stock ds
join public.dishes d on d.id = ds.dish_id
on conflict (menu_date, dish_id) do update
  set prepared_qty = greatest(public.daily_dish_inventory.reserved_qty, excluded.prepared_qty),
      status = 'published',
      notes = excluded.notes;

-- 3. Populate valid UPCOMING Daily Tiffin Menus (next 7 days IST, all 6 slots)
--    100% dynamic relative to run date — separate from ordinary dish stock!
with target_dates(d) as (
  select ((now() at time zone 'Asia/Kolkata')::date + n)::date
  from generate_series(1, 7) as s(n)
),
slots_seed(slot, title, base_price, default_roti_count, image_key, available_portions, items, delivery_slots) as (
  values
    (
      'breakfast', 'Breakfast', 75, 2, 'breakfast', 20,
      '[{"name":"Aloo Paratha","quantity":"2 pcs"},{"name":"Fresh Curd","quantity":"1 cup"},{"name":"Pickle","quantity":"1 serving"}]'::jsonb,
      '["7:00 AM - 9:00 AM"]'::jsonb
    ),
    (
      'brunch', 'Brunch', 95, 0, 'brunch', 15,
      '[{"name":"Masala Dosa","quantity":"1 large"},{"name":"Sambar","quantity":"1 bowl"},{"name":"Coconut Chutney","quantity":"1 cup"}]'::jsonb,
      '["10:00 AM - 11:30 AM"]'::jsonb
    ),
    (
      'lunch', 'Lunch', 120, 3, 'lunch', 25,
      '[{"name":"Dal Tadka","quantity":"1 bowl"},{"name":"Seasonal Sabzi","quantity":"1 bowl"},{"name":"Steamed Rice","quantity":"1 portion"},{"name":"Roti","quantity":"3 pcs"}]'::jsonb,
      '["12:00 PM - 2:00 PM"]'::jsonb
    ),
    (
      'salads-fruits', 'Salads & Fruits', 75, 0, 'salads-fruits', 15,
      '[{"name":"Seasonal Fruit Bowl","quantity":"1 bowl"},{"name":"Cucumber Salad","quantity":"1 small plate"}]'::jsonb,
      '["3:00 PM - 4:00 PM"]'::jsonb
    ),
    (
      'evening-snacks', 'Evening Snacks', 60, 0, 'evening-snacks', 15,
      '[{"name":"Veg Momos","quantity":"12 pcs"},{"name":"Spicy Chutney","quantity":"1 cup"}]'::jsonb,
      '["4:00 PM - 6:00 PM"]'::jsonb
    ),
    (
      'dinner', 'Dinner', 130, 3, 'dinner', 25,
      '[{"name":"Rajma Masala","quantity":"1 bowl"},{"name":"Jeera Rice","quantity":"1 portion"},{"name":"Roti","quantity":"3 pcs"}]'::jsonb,
      '["7:00 PM - 9:00 PM"]'::jsonb
    )
)
insert into public.daily_tiffin_menus (
  menu_date, slot, title, partner_label, base_price, default_roti_count,
  items, delivery_slots, image_key, image_query, available_portions,
  status, active, is_sample_data
)
select
  td.d, ss.slot, ss.title, 'Demo Home Chef Partner', ss.base_price, ss.default_roti_count,
  ss.items, ss.delivery_slots, ss.image_key, ss.title, ss.available_portions,
  'published', true, true
from target_dates td
cross join slots_seed ss
on conflict (menu_date, slot) do update
  set title = excluded.title,
      partner_label = excluded.partner_label,
      base_price = excluded.base_price,
      items = excluded.items,
      delivery_slots = excluded.delivery_slots,
      available_portions = greatest(coalesce(public.daily_tiffin_menus.available_portions, 0), excluded.available_portions),
      status = 'published',
      active = true,
      is_sample_data = true;

commit;

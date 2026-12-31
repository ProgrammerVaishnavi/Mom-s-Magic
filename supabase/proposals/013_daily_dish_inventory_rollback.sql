-- ============================================================================
-- Mom's Magic — ROLLBACK for PROPOSAL 013: Daily Dish Inventory
-- STATUS: ROLLBACK SCRIPT — run ONLY if reverting proposal 013.
-- Preserves all dishes, historical orders, order_items, addresses,
-- daily_tiffin_menus, COD, and Demo UPI (012) records intact.
-- ============================================================================

drop function if exists public.copy_previous_dish_menu(date, date);
drop function if exists public.adjust_daily_dish_stock(date, text, integer, text, text);
drop trigger if exists trg_daily_dish_inv_guard_stock on public.daily_dish_inventory;
drop function if exists public.guard_daily_dish_inventory_stock();
drop table if exists public.daily_dish_inventory;

alter table public.order_items
  drop column if exists inventory_reserved;

alter table public.orders
  drop column if exists stock_restored,
  drop column if exists inventory_date;

alter table public.dishes
  drop column if exists allow_customisation,
  drop column if exists is_archived;

-- NOTE: After rolling back 013 on a live/staging DB, re-run place_order() from
-- proposal 012 and cancel_order() from proposal 008 so those RPCs no longer
-- reference daily_dish_inventory or the dropped columns.

notify pgrst, 'reload schema';

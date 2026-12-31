-- ============================================================================
-- Mom's Magic — ROLLBACK for PROPOSAL 012: COD + Manual UPI & Demo Payment Mode
-- STATUS: ROLLBACK SCRIPT — run ONLY if reverting proposal 012.
-- Restores v1.0 COD-only payment constraints, drops payment verification RPCs
-- and triggers, and restores the pre-012 customer_tiffin_subscriptions view.
-- Safely remaps any non-COD payment_method/payment_status rows before restoring
-- constraints so rollback never fails on test/demo rows.
-- ============================================================================

drop trigger if exists trg_orders_prevent_payment_tampering on public.orders;
drop trigger if exists trg_tiffin_subs_prevent_payment_tampering on public.tiffin_subscriptions;

drop function if exists public.verify_order_payment(uuid, text, text, boolean);
drop function if exists public.verify_tiffin_payment(uuid, text, text, boolean);
drop function if exists public.submit_payment_reference(text, uuid, text);
drop function if exists public.prevent_customer_payment_tampering();
drop function if exists public.assert_unique_upi_reference(text, text, uuid);
drop function if exists public.is_demo_payment_mode();

-- Safely restore pre-012 view before dropping columns
drop view if exists public.customer_tiffin_subscriptions;
create or replace view public.customer_tiffin_subscriptions
with (security_invoker = true) as
select
  id, plan_code, user_id, customer_name, customer_email, delivery_address,
  delivery_time, menu_date, plan_type, start_date, weekdays, slots,
  per_day_price, scheduled_days, total_price,
  pause_from, pause_to, pause_status,
  extended_days, extended_end_date, delivered_days, amount_collected,
  settlement_amount, balance_due, settled_at,
  payment_method, payment_status, status, created_at, updated_at
from public.tiffin_subscriptions;
grant select on table public.customer_tiffin_subscriptions to authenticated;

drop index if exists public.idx_orders_upi_reference_unique;
drop index if exists public.idx_tiffin_subs_upi_reference_unique;

-- Remap any UPI/demo statuses back to pre-012 allowed values safely
update public.orders
set payment_method = 'cod'
where payment_method <> 'cod';
update public.orders
set payment_status = 'pending'
where payment_status not in ('pending', 'paid', 'refunded');

update public.tiffin_subscriptions
set payment_method = 'cod'
where payment_method <> 'cod';
update public.tiffin_subscriptions
set payment_status = 'pending'
where payment_status not in ('pending', 'paid', 'refunded');

alter table public.orders
  drop constraint if exists orders_payment_method_chk,
  drop constraint if exists orders_payment_status_chk,
  drop constraint if exists orders_upi_reference_chk;
alter table public.orders
  add constraint orders_payment_method_chk check (payment_method in ('cod')),
  add constraint orders_payment_status_chk check (payment_status in ('pending', 'paid', 'refunded'));

alter table public.tiffin_subscriptions
  drop constraint if exists tiffin_subscriptions_payment_method_chk,
  drop constraint if exists tiffin_subscriptions_payment_status_chk,
  drop constraint if exists tiffin_subscriptions_upi_reference_chk;
alter table public.tiffin_subscriptions
  add constraint tiffin_subscriptions_payment_method_chk check (payment_method in ('cod')),
  add constraint tiffin_subscriptions_payment_status_chk check (payment_status in ('pending', 'paid', 'refunded'));

alter table public.orders
  drop column if exists payment_verification_note,
  drop column if exists payment_verified_by,
  drop column if exists payment_verified_at,
  drop column if exists is_demo_payment,
  drop column if exists upi_reference;

alter table public.tiffin_subscriptions
  drop column if exists payment_verification_note,
  drop column if exists payment_verified_by,
  drop column if exists payment_verified_at,
  drop column if exists is_demo_payment,
  drop column if exists upi_reference;

-- NOTE: After rolling back 012 on a live/staging DB, re-run the latest
-- place_order() (from 004 + search_path from 009) and create_tiffin_subscription()
-- (from 008) so those RPCs no longer reference the dropped UPI columns.

notify pgrst, 'reload schema';

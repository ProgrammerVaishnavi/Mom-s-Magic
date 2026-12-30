-- ============================================================================
-- Mom's Magic — Rollback Reference for Proposed Migration 010
-- Restores previous anonymous guest checkout RPC grants and drops auth triggers.
-- Preserves all existing orders and tiffin_subscriptions rows.
-- ============================================================================

drop trigger if exists trg_orders_require_auth on public.orders;
drop trigger if exists trg_tiffin_subs_require_auth on public.tiffin_subscriptions;
drop function if exists public.require_authenticated_checkout();

grant execute on function public.place_order(jsonb) to anon, authenticated;
grant execute on function public.create_tiffin_subscription(jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

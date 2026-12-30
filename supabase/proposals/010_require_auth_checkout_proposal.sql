-- ============================================================================
-- Mom's Magic — PROPOSED Migration 010: Require Authenticated Checkout
--
-- STATUS: PROPOSED ONLY — DO NOT RUN ON STAGING OR LIVE WITHOUT OWNER APPROVAL.
-- LOCATION: supabase/proposals/ (prevents accidental auto-deploy)
--
-- Dependencies: migrations 001, 002, 003, 004, 005, 006, 008, and 009.
-- Does NOT modify or apply proposal 007.
--
-- Policy enforced (Phase 9 Final Checkout Policy):
--   - Unauthenticated visitors can browse menus and add items to cart.
--   - Placing an order (`place_order`) and starting a Daily Tiffin subscription
--     (`create_tiffin_subscription`) REQUIRE an authenticated customer session.
--   - Enforced at BOTH the EXECUTE privilege level AND via BEFORE INSERT
--     defense-in-depth triggers (zero duplication of 004/008 pricing logic).
--
-- Rollback script: supabase/proposals/010_rollback_reference.sql
-- ============================================================================

-- 1. Revoke anonymous/public execution on checkout RPCs
revoke execute on function public.place_order(jsonb) from public, anon;
revoke execute on function public.create_tiffin_subscription(jsonb) from public, anon;

grant execute on function public.place_order(jsonb) to authenticated;
grant execute on function public.create_tiffin_subscription(jsonb) to authenticated;

-- 2. Defense-in-depth triggers: block unauthenticated inserts into orders &
--    tiffin_subscriptions even if an anon EXECUTE grant were accidentally re-added.
--    (Preserves authenticated users, service_role, and direct SQL Editor maintenance.)
create or replace function public.require_authenticated_checkout()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_claim_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'role', ''),
    ''
  );
begin
  if auth.uid() is null then
    -- Always block unauthenticated PostgREST callers (anon)
    if v_claim_role = 'anon' then
      raise exception 'Please log in to complete checkout.';
    end if;
    -- Also block any caller without a user_id unless explicitly service_role/SQL Editor
    if new.user_id is null and v_claim_role <> '' and v_claim_role <> 'service_role' then
      raise exception 'Please log in to complete checkout.';
    end if;
    if new.user_id is null and v_claim_role = '' then
      -- Fallback when request.jwt.claim.role is unset: require explicit authenticated JWT
      raise exception 'Please log in to complete checkout.';
    end if;
  end if;

  -- Enforce caller ownership on new orders/subscriptions
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'You can only place orders for your own account.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_orders_require_auth on public.orders;
create trigger trg_orders_require_auth
  before insert on public.orders
  for each row execute function public.require_authenticated_checkout();

drop trigger if exists trg_tiffin_subs_require_auth on public.tiffin_subscriptions;
create trigger trg_tiffin_subs_require_auth
  before insert on public.tiffin_subscriptions
  for each row execute function public.require_authenticated_checkout();

-- Refresh PostgREST schema cache
notify pgrst, 'reload schema';

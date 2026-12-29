-- ============================================================================
-- Mom's Magic — PROPOSED Migration 007: Direct RPC Abuse Hardening & MFA Prep
-- STATUS: PROPOSED ONLY — DO NOT RUN ON PRODUCTION WITHOUT OWNER REVIEW.
--
-- Purpose:
-- Because browsers can call Supabase RPCs directly (bypassing Express rate limits),
-- these optional guards protect `place_order` & `create_tiffin_subscription`
-- inside Postgres, and provide an opt-in helper for Admin MFA (AAL2) enforcement.
-- ============================================================================

-- 1. Optional helper: require authenticated session with MFA (AAL2) for admin writes.
-- ENABLE ONLY AFTER your admin account has enrolled TOTP MFA in Supabase Auth,
-- otherwise you would temporarily lock yourself out of admin.html!
create or replace function public.is_admin_mfa()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    and coalesce((auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

grant execute on function public.is_admin_mfa() to authenticated;

-- 2. Optional anti-spam check index (speeds up recent-order rate checks per user/email)
create index if not exists idx_orders_email_created
  on public.orders (lower(customer_email), created_at desc);

create index if not exists idx_tiffin_email_created
  on public.tiffin_subscriptions (lower(customer_email), created_at desc);

-- 3. Optional RPC rate-limit check helper (e.g., max 5 orders / 10 min per email)
-- Call inside place_order() / create_tiffin_subscription() after reviewing:
--   if public.check_recent_order_limit(v_email, 5, interval '10 minutes') then
--     raise exception 'Too many recent orders. Please wait a few minutes.';
--   end if;
create or replace function public.check_recent_order_limit(
  p_email text,
  p_max_count integer default 5,
  p_window interval default interval '10 minutes'
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select count(*) >= p_max_count
  from public.orders
  where lower(customer_email) = lower(trim(coalesce(p_email, '')))
    and created_at > now() - p_window;
$$;

revoke all on function public.check_recent_order_limit(text, integer, interval) from public, anon, authenticated;

-- 4. Optional tighter policy review note:
-- Currently `place_order` and `create_tiffin_subscription` allow `anon` so guests
-- can check out without logging in. If you decide to require verified login
-- before ordering (strongest anti-spam), revoke `anon` execute:
--   revoke execute on function public.place_order(jsonb) from anon;
--   revoke execute on function public.create_tiffin_subscription(jsonb) from anon;

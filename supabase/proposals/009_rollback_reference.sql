-- ============================================================================
-- Mom's Magic — Rollback Reference for Proposed Migration 009
-- Reverts 009 cleanly while preserving existing tables and rows from 001–008.
-- WARNING: Dropping `tiffin_pause_requests` removes multi-pause child records
--          created AFTER 009 was applied (legacy scalar columns remain intact).
-- ============================================================================

-- 1. Restore pre-006 search_path settings
alter function public.set_updated_at() set search_path = public;
alter function public.is_admin() set search_path = public;
alter function public.prevent_role_change() set search_path = public;
alter function public.handle_new_user() set search_path = public;
alter function public.place_order(jsonb) set search_path = public;

-- 2. Restore full table SELECT on tiffin_subscriptions and drop helper view
drop view if exists public.customer_tiffin_subscriptions;
grant select on table public.tiffin_subscriptions to authenticated;

-- 3. Drop status transition & lock triggers/functions
drop trigger if exists trg_orders_enforce_status_transition on public.orders;
drop function if exists public.enforce_order_status_transition();

drop trigger if exists trg_tiffin_subs_enforce_status_lock on public.tiffin_subscriptions;
drop function if exists public.enforce_tiffin_subscription_lock();

-- 4. Drop multi-pause RPCs, child triggers & table
drop function if exists public.approve_tiffin_pause_request(uuid, text);
drop function if exists public.request_additional_tiffin_pause(uuid, date, date, text);

drop trigger if exists trg_tiffin_pause_reqs_no_overlap on public.tiffin_pause_requests;
drop trigger if exists trg_tiffin_pause_reqs_updated_at on public.tiffin_pause_requests;
drop function if exists public.prevent_overlapping_tiffin_pauses();
drop table if exists public.tiffin_pause_requests;

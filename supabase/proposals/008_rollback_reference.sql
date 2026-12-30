-- ============================================================================
-- Mom's Magic — EMERGENCY ROLLBACK REFERENCE FOR MIGRATION 008
-- LOCATION: supabase/proposals/ (OUTSIDE supabase/migrations/ — DO NOT AUTO-RUN)
--
-- Reverts 008 trigger & new RPCs while preserving all existing data and keeping
-- migrations 001–006 active. To also revert create_tiffin_subscription /
-- cancel_tiffin_subscription / request_tiffin_pause verbatim, re-run 006 (and
-- 004 for request_tiffin_pause).
-- ============================================================================

drop trigger if exists trg_daily_tiffin_validate_windows on public.daily_tiffin_menus;
drop function if exists public.validate_daily_tiffin_windows();
drop function if exists public.approve_tiffin_pause(uuid);
drop function if exists public.record_tiffin_delivery_progress(uuid, integer, integer);
drop function if exists public.is_slot_closed_for_date(date, jsonb, text, timestamptz);
drop function if exists public.is_same_day_window_closed(date, text, timestamptz);
drop function if exists public.is_valid_delivery_window(text);
drop function if exists public.parse_delivery_window_start(text);

-- OPTIONAL (only if you exported data first and want to remove unused columns):
-- alter table public.tiffin_subscriptions
--   drop column if exists extended_days,
--   drop column if exists extended_end_date,
--   drop column if exists pause_processed_at,
--   drop column if exists delivered_days,
--   drop column if exists amount_collected,
--   drop column if exists settlement_amount,
--   drop column if exists balance_due,
--   drop column if exists settled_at;

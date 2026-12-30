-- ============================================================================
-- Mom's Magic — ROLLBACK for PROPOSAL 011: Structured Delivery Addresses
-- STATUS: ROLLBACK SCRIPT — run ONLY if reverting proposal 011.
-- Preserves all original v1.0 columns (id, user_id, label, recipient_name,
-- phone, full_address, area, is_default, created_at, updated_at) and RLS.
-- ============================================================================

alter table public.addresses
  drop constraint if exists addresses_pincode_format_chk,
  drop constraint if exists addresses_latitude_range_chk,
  drop constraint if exists addresses_longitude_range_chk;

alter table public.addresses
  drop column if exists in_lucknow,
  drop column if exists longitude,
  drop column if exists latitude,
  drop column if exists delivery_instructions,
  drop column if exists landmark,
  drop column if exists pincode,
  drop column if exists city,
  drop column if exists details;

-- ============================================================================
-- Mom's Magic — PROPOSED Migration 009: Multi-Pause History, Status Guards,
-- Internal Column Restrictions & search_path Hardening
--
-- STATUS: PROPOSED ONLY — DO NOT RUN ON STAGING OR LIVE WITHOUT OWNER APPROVAL.
-- LOCATION: supabase/proposals/ (prevents accidental auto-deploy)
--
-- Non-breaking except note on item (4) below:
--   Deploy the paired `tiffin-api.js` & `admin.js` explicit column-list update
--   at the same time as this migration, because revoking SELECT on
--   `idempotency_key` and `pause_processed_at` causes `SELECT *` to return 42501.
--
-- Dependencies: migrations 001, 002, 003, 004, 005, 006, and 008 MUST be applied first.
--
-- What this migration adds/hardens:
--   1. Child table `public.tiffin_pause_requests` (supports multiple legitimate
--      separate future pause requests per plan, prevents duplicate/overlapping
--      requested/approved ranges, preserves full approval/rejection history,
--      enforces RLS, backfills existing scalar pause columns idempotently).
--   2. RPCs `public.request_additional_tiffin_pause()` (9 PM IST day-before cutoff,
--      customer-own, locked FOR UPDATE) and `public.approve_tiffin_pause_request()`
--      (admin-only, single decision, exact weekday extension at ₹0 extra charge).
--   3. Server-side BEFORE UPDATE triggers:
--      - `trg_orders_enforce_status_transition` on `public.orders` matching
--        `admin.js` ORDER_TRANSITIONS (blocks reopening delivered/cancelled even
--        via direct Admin REST PATCH).
--      - `trg_tiffin_subs_enforce_status_lock` on `public.tiffin_subscriptions`
--        (blocks reopening or altering settlement/delivery fields on cancelled,
--        completed, or settled plans even via direct Admin REST PATCH).
--   4. Database-level column restriction on `public.tiffin_subscriptions` hiding
--      `idempotency_key` and `pause_processed_at` from `authenticated` direct REST
--      SELECT, plus `public.customer_tiffin_subscriptions` (`security_invoker = true`).
--   5. Explicit `search_path = public, pg_temp` hardening on pre-006 functions:
--      `set_updated_at`, `is_admin`, `prevent_role_change`, `handle_new_user`,
--      and `place_order`.
--
-- Rollback script: supabase/proposals/009_rollback_reference.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Multiple Pause Requests Child Table + Overlap Guard + RLS
-- ----------------------------------------------------------------------------
create table if not exists public.tiffin_pause_requests (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.tiffin_subscriptions (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  pause_from date not null,
  pause_to date not null check (pause_to >= pause_from),
  skipped_service_days integer not null default 0 check (skipped_service_days >= 0),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'cancelled')),
  reason text,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tiffin_pause_reqs_sub_id
  on public.tiffin_pause_requests (subscription_id, pause_from);
create index if not exists idx_tiffin_pause_reqs_user_id
  on public.tiffin_pause_requests (user_id, created_at desc);
create index if not exists idx_tiffin_pause_reqs_status
  on public.tiffin_pause_requests (status, created_at desc);

drop trigger if exists trg_tiffin_pause_reqs_updated_at on public.tiffin_pause_requests;
create trigger trg_tiffin_pause_reqs_updated_at
  before update on public.tiffin_pause_requests
  for each row execute function public.set_updated_at();

-- Prevent duplicate or overlapping requested/approved pause ranges without needing btree_gist
create or replace function public.prevent_overlapping_tiffin_pauses()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status in ('requested', 'approved') then
    if exists (
      select 1
      from public.tiffin_pause_requests r
      where r.subscription_id = new.subscription_id
        and r.id is distinct from new.id
        and r.status in ('requested', 'approved')
        and r.pause_from <= new.pause_to
        and r.pause_to >= new.pause_from
    ) then
      raise exception 'Pause dates (% to %) overlap an existing requested or approved pause.', new.pause_from, new.pause_to;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tiffin_pause_reqs_no_overlap on public.tiffin_pause_requests;
create trigger trg_tiffin_pause_reqs_no_overlap
  before insert or update on public.tiffin_pause_requests
  for each row execute function public.prevent_overlapping_tiffin_pauses();

-- Enable RLS (customers read own rows only; mutations go via RPCs or admin)
alter table public.tiffin_pause_requests enable row level security;

drop policy if exists "tiffin_pause_reqs_select_own_or_admin" on public.tiffin_pause_requests;
create policy "tiffin_pause_reqs_select_own_or_admin"
  on public.tiffin_pause_requests for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "tiffin_pause_reqs_admin_all" on public.tiffin_pause_requests;
create policy "tiffin_pause_reqs_admin_all"
  on public.tiffin_pause_requests for all
  using (public.is_admin())
  with check (public.is_admin());

grant select on table public.tiffin_pause_requests to authenticated;

-- Backward-compatible idempotent backfill from legacy scalar pause columns
insert into public.tiffin_pause_requests (
  subscription_id, user_id, pause_from, pause_to, skipped_service_days,
  status, decided_at, created_at
)
select
  s.id,
  s.user_id,
  s.pause_from,
  s.pause_to,
  case when s.pause_status = 'approved' then coalesce(s.extended_days, 0) else 0 end,
  s.pause_status,
  case when s.pause_status in ('approved', 'rejected') then coalesce(s.pause_processed_at, s.updated_at) else null end,
  s.created_at
from public.tiffin_subscriptions s
where s.pause_from is not null
  and s.pause_to is not null
  and s.pause_status in ('requested', 'approved', 'rejected')
  and not exists (
    select 1
    from public.tiffin_pause_requests r
    where r.subscription_id = s.id
      and r.pause_from = s.pause_from
      and r.pause_to = s.pause_to
  );

-- ----------------------------------------------------------------------------
-- 2. RPCs for Multiple Legitimate Future Pauses
-- ----------------------------------------------------------------------------
create or replace function public.request_additional_tiffin_pause(
  p_subscription_id uuid,
  p_pause_from date,
  p_pause_to date,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.tiffin_subscriptions%rowtype;
  v_req public.tiffin_pause_requests%rowtype;
  v_cutoff timestamptz;
  v_plan_end date;
  v_clean_reason text := nullif(left(trim(coalesce(p_reason, '')), 250), '');
begin
  if auth.uid() is null then
    raise exception 'Please log in to request a pause.';
  end if;
  if p_pause_from is null or p_pause_to is null then
    raise exception 'Please choose both pause start and end dates.';
  end if;
  if p_pause_to < p_pause_from then
    raise exception 'Pause end date must be on or after the start date.';
  end if;

  -- Approved 9:00 PM IST day-before cutoff
  v_cutoff := ((p_pause_from - 1) + time '21:00:00') at time zone 'Asia/Kolkata';
  if now() >= v_cutoff then
    raise exception 'Cutoff passed for this delivery.';
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = p_subscription_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Tiffin plan not found.';
  end if;
  if v_sub.status in ('cancelled', 'completed') or v_sub.settled_at is not null then
    raise exception 'Cannot pause a % or settled plan.', v_sub.status;
  end if;

  v_plan_end := coalesce(
    v_sub.extended_end_date,
    v_sub.start_date + (case
      when v_sub.plan_type = 'one-day' then 0
      when v_sub.plan_type = 'weekly' then 6
      else 29
    end)
  );
  if p_pause_from < v_sub.start_date or p_pause_from > v_plan_end then
    raise exception 'Pause start date must fall within your plan schedule (% to %).', v_sub.start_date, v_plan_end;
  end if;

  -- Insert triggers `trg_tiffin_pause_reqs_no_overlap` to block duplicate/overlapping pauses
  insert into public.tiffin_pause_requests (
    subscription_id, user_id, pause_from, pause_to, status, reason
  )
  values (
    v_sub.id, auth.uid(), p_pause_from, p_pause_to, 'requested', v_clean_reason
  )
  returning * into v_req;

  -- Update legacy summary columns only when no earlier pending request is displayed
  update public.tiffin_subscriptions
  set pause_from = v_req.pause_from,
      pause_to = v_req.pause_to,
      pause_status = 'requested'
  where id = v_sub.id
    and pause_status <> 'requested';

  return jsonb_build_object(
    'id', v_req.id,
    'subscription_id', v_req.subscription_id,
    'pause_from', v_req.pause_from,
    'pause_to', v_req.pause_to,
    'status', v_req.status,
    'reason', v_req.reason,
    'created_at', v_req.created_at
  );
end;
$$;

create or replace function public.approve_tiffin_pause_request(
  p_request_id uuid,
  p_decision text default 'approved'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_req public.tiffin_pause_requests%rowtype;
  v_sub public.tiffin_subscriptions%rowtype;
  v_decision text := lower(trim(coalesce(p_decision, 'approved')));
  v_d date;
  v_skip_days integer := 0;
  v_range_days integer;
  v_base_end date;
  v_ext_end date;
  v_added integer := 0;
  v_has_other_pending boolean := false;
begin
  if not public.is_admin() then
    raise exception 'Only admins can decide pause requests.';
  end if;
  if v_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected.';
  end if;

  select * into v_req
  from public.tiffin_pause_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Pause request not found.';
  end if;
  if v_req.status <> 'requested' then
    raise exception 'Pause request has already been %.', v_req.status;
  end if;

  select * into v_sub
  from public.tiffin_subscriptions
  where id = v_req.subscription_id
  for update;

  if not found then
    raise exception 'Parent tiffin plan not found.';
  end if;
  if v_sub.status in ('cancelled', 'completed') or v_sub.settled_at is not null then
    raise exception 'Cannot modify a % or settled plan.', v_sub.status;
  end if;

  if v_decision = 'rejected' then
    update public.tiffin_pause_requests
    set status = 'rejected',
        skipped_service_days = 0,
        decided_by = auth.uid(),
        decided_at = now()
    where id = v_req.id
    returning * into v_req;

    select exists (
      select 1 from public.tiffin_pause_requests
      where subscription_id = v_sub.id and status = 'requested'
    ) into v_has_other_pending;

    update public.tiffin_subscriptions
    set pause_status = case when v_has_other_pending then 'requested' else 'rejected' end
    where id = v_sub.id;

    return jsonb_build_object(
      'id', v_req.id,
      'subscription_id', v_sub.id,
      'status', v_req.status,
      'skipped_service_days', 0,
      'extended_days', v_sub.extended_days,
      'extended_end_date', v_sub.extended_end_date,
      'total_price', v_sub.total_price
    );
  end if;

  -- Approved: count matching weekdays and extend end date with ₹0 extra charge
  v_d := v_req.pause_from;
  while v_d <= v_req.pause_to loop
    if extract(dow from v_d)::integer = any(v_sub.weekdays) then
      v_skip_days := v_skip_days + 1;
    end if;
    v_d := v_d + 1;
  end loop;

  v_range_days := case
    when v_sub.plan_type = 'one-day' then 0
    when v_sub.plan_type = 'weekly' then 6
    else 29
  end;
  v_base_end := coalesce(v_sub.extended_end_date, v_sub.start_date + v_range_days);

  v_ext_end := v_base_end;
  while v_added < v_skip_days loop
    v_ext_end := v_ext_end + 1;
    if extract(dow from v_ext_end)::integer = any(v_sub.weekdays) then
      v_added := v_added + 1;
    end if;
  end loop;

  update public.tiffin_pause_requests
  set status = 'approved',
      skipped_service_days = v_skip_days,
      decided_by = auth.uid(),
      decided_at = now()
  where id = v_req.id
  returning * into v_req;

  select exists (
    select 1 from public.tiffin_pause_requests
    where subscription_id = v_sub.id and status = 'requested'
  ) into v_has_other_pending;

  update public.tiffin_subscriptions
  set pause_status = case when v_has_other_pending then 'requested' else 'approved' end,
      extended_days = v_sub.extended_days + v_skip_days,
      extended_end_date = v_ext_end,
      pause_processed_at = now()
  where id = v_sub.id
  returning * into v_sub;

  return jsonb_build_object(
    'id', v_req.id,
    'subscription_id', v_sub.id,
    'status', v_req.status,
    'skipped_service_days', v_skip_days,
    'extended_days', v_sub.extended_days,
    'extended_end_date', v_sub.extended_end_date,
    'total_price', v_sub.total_price
  );
end;
$$;

revoke execute on function public.request_additional_tiffin_pause(uuid, date, date, text) from public, anon;
revoke execute on function public.approve_tiffin_pause_request(uuid, text) from public, anon;
grant execute on function public.request_additional_tiffin_pause(uuid, date, date, text) to authenticated;
grant execute on function public.approve_tiffin_pause_request(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Server-Side Status Transition & Terminal Lock Triggers
--    (Blocks illegal transitions even via direct Admin REST PATCH)
-- ----------------------------------------------------------------------------
create or replace function public.enforce_order_status_transition()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_allowed text[];
begin
  if new.order_status is not distinct from old.order_status then
    return new;
  end if;

  if old.order_status in ('delivered', 'cancelled') then
    raise exception 'Cannot change order status from terminal state "%".', old.order_status;
  end if;

  v_allowed := case old.order_status
    when 'pending' then array['confirmed', 'preparing', 'cancelled']
    when 'confirmed' then array['preparing', 'out_for_delivery', 'cancelled']
    when 'preparing' then array['out_for_delivery', 'delivered', 'cancelled']
    when 'out_for_delivery' then array['delivered']
    else array[]::text[]
  end;

  if not (new.order_status = any(v_allowed)) then
    raise exception 'Invalid order status transition from "%" to "%".', old.order_status, new.order_status;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_orders_enforce_status_transition on public.orders;
create trigger trg_orders_enforce_status_transition
  before update on public.orders
  for each row execute function public.enforce_order_status_transition();

create or replace function public.enforce_tiffin_subscription_lock()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.status in ('cancelled', 'completed') or old.settled_at is not null then
    if new.status is distinct from old.status
       or new.delivered_days is distinct from old.delivered_days
       or new.amount_collected is distinct from old.amount_collected
       or new.settlement_amount is distinct from old.settlement_amount
       or new.balance_due is distinct from old.balance_due
       or new.extended_days is distinct from old.extended_days
       or new.extended_end_date is distinct from old.extended_end_date
       or new.pause_from is distinct from old.pause_from
       or new.pause_to is distinct from old.pause_to
       or new.pause_status is distinct from old.pause_status then
      raise exception 'Cannot modify a % or settled tiffin subscription.', old.status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tiffin_subs_enforce_status_lock on public.tiffin_subscriptions;
create trigger trg_tiffin_subs_enforce_status_lock
  before update on public.tiffin_subscriptions
  for each row execute function public.enforce_tiffin_subscription_lock();

-- ----------------------------------------------------------------------------
-- 4. Database-Level Column Restriction for Internal tiffin_subscriptions Fields
--    NOTE: Update `tiffin-api.js` and `admin.js` to explicit columns (or the
--    view below) in the SAME rollout so `.select("*")` does not hit 42501.
-- ----------------------------------------------------------------------------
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

revoke select on table public.tiffin_subscriptions from authenticated;
grant select (
  id, plan_code, user_id, customer_name, customer_email, delivery_address,
  delivery_time, menu_date, plan_type, start_date, weekdays, slots,
  per_day_price, scheduled_days, total_price,
  pause_from, pause_to, pause_status,
  extended_days, extended_end_date, delivered_days, amount_collected,
  settlement_amount, balance_due, settled_at,
  payment_method, payment_status, status, created_at, updated_at
) on table public.tiffin_subscriptions to authenticated;
grant select on table public.customer_tiffin_subscriptions to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Hardening Pre-006 Functions with `search_path = public, pg_temp`
--    (Surgical ALTER FUNCTION preserves exact tested function bodies.)
-- ----------------------------------------------------------------------------
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.is_admin() set search_path = public, pg_temp;
alter function public.prevent_role_change() set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.place_order(jsonb) set search_path = public, pg_temp;

-- Refresh PostgREST schema cache so new table/view/RPCs/column grants apply immediately
notify pgrst, 'reload schema';

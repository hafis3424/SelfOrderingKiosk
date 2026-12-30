-- ==============================================================================
-- 30-Day Recycle Bin (Soft Delete) Additive Migration
-- ==============================================================================
-- Safe to run on your existing live Supabase database (zero data loss!).
-- Moving a brand or branch to Trash sets:
--   deleted_at = now(), is_active = false
-- Restoring sets:
--   deleted_at = null,  is_active = true
-- Items older than 30 days can be purged with cleanup_expired_trash()
-- (or deleted permanently anytime from the Recycle Bin UI).
-- ==============================================================================

alter table public.brands
  add column if not exists deleted_at timestamptz;

alter table public.branches
  add column if not exists deleted_at timestamptz;

create index if not exists idx_brands_deleted_at on public.brands(deleted_at);
create index if not exists idx_branches_deleted_at on public.branches(deleted_at);

-- Hide soft-deleted branches from public kiosk & setup queries
create or replace view public.public_branches as
  select
    id,
    brand_id,
    name,
    slug,
    address,
    is_active,
    created_at,
    last_heartbeat_at
  from public.branches
  where deleted_at is null;

grant select on public.public_branches to anon, authenticated;

-- Update platform overview RPC to exclude trashed brands/branches from live KPIs
create or replace function public.get_platform_overview_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_brands jsonb;
  v_kiosks jsonb;
  v_trashed_brands jsonb;
  v_trashed_branches jsonb;
begin
  select role into v_role from public.profiles where id = auth.uid();
  if v_role is distinct from 'platform_admin' then
    raise exception 'Access denied: platform_admin role required';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'brand', to_jsonb(b),
      'branch_count', (select count(*) from public.branches br where br.brand_id = b.id and br.deleted_at is null),
      'active_branch_count', (select count(*) from public.branches br where br.brand_id = b.id and br.deleted_at is null and br.is_active = true),
      'online_kiosk_count', (
        select count(*) from public.branches br
        where br.brand_id = b.id
          and br.deleted_at is null
          and br.last_heartbeat_at is not null
          and br.last_heartbeat_at > (now() - interval '3 minutes')
      ),
      'menu_item_count', (select count(*) from public.menu_items mi where mi.brand_id = b.id),
      'today_orders', (
        select count(*) from public.orders o
        where o.brand_id = b.id and o.token_date = current_date and o.status <> 'cancelled'
      ),
      'orders_30d', (
        select count(*) from public.orders o
        where o.brand_id = b.id and o.created_at >= (now() - interval '30 days') and o.status <> 'cancelled'
      ),
      'revenue_30d', coalesce((
        select sum(o.total_amount) from public.orders o
        where o.brand_id = b.id and o.created_at >= (now() - interval '30 days') and o.status <> 'cancelled'
      ), 0),
      'last_seen_at', (
        select max(br.last_heartbeat_at) from public.branches br where br.brand_id = b.id and br.deleted_at is null
      )
    ) order by b.created_at desc
  ), '[]'::jsonb) into v_brands
  from public.brands b
  where b.deleted_at is null;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'branch_id', br.id,
      'brand_id', br.brand_id,
      'brand_name', b.name,
      'branch_name', br.name,
      'slug', br.slug,
      'is_active', br.is_active,
      'last_heartbeat_at', br.last_heartbeat_at,
      'today_orders', (
        select count(*) from public.orders o
        where o.branch_id = br.id and o.token_date = current_date and o.status <> 'cancelled'
      )
    ) order by b.name asc, br.name asc
  ), '[]'::jsonb) into v_kiosks
  from public.branches br
  join public.brands b on b.id = br.brand_id
  where br.deleted_at is null and b.deleted_at is null;

  select coalesce(jsonb_agg(to_jsonb(b) order by b.deleted_at desc), '[]'::jsonb)
  into v_trashed_brands
  from public.brands b
  where b.deleted_at is not null;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', br.id,
      'brand_id', br.brand_id,
      'brand_name', b.name,
      'name', br.name,
      'slug', br.slug,
      'deleted_at', br.deleted_at
    ) order by br.deleted_at desc
  ), '[]'::jsonb) into v_trashed_branches
  from public.branches br
  join public.brands b on b.id = br.brand_id
  where br.deleted_at is not null and b.deleted_at is null;

  return jsonb_build_object(
    'brands', v_brands,
    'kiosks', v_kiosks,
    'trashed_brands', v_trashed_brands,
    'trashed_branches', v_trashed_branches
  );
end;
$$;

grant execute on function public.get_platform_overview_stats() to authenticated;

-- Permanently purge items that have been in the Recycle Bin > 30 days
create or replace function public.cleanup_expired_trash()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_brands_deleted int := 0;
  v_branches_deleted int := 0;
begin
  select role into v_role from public.profiles where id = auth.uid();
  if v_role is distinct from 'platform_admin' then
    raise exception 'Access denied: platform_admin role required';
  end if;

  delete from public.branches
  where deleted_at is not null
    and deleted_at < (now() - interval '30 days');
  get diagnostics v_branches_deleted = row_count;

  delete from public.brands
  where deleted_at is not null
    and deleted_at < (now() - interval '30 days');
  get diagnostics v_brands_deleted = row_count;

  return jsonb_build_object(
    'brands_purged', v_brands_deleted,
    'branches_purged', v_branches_deleted
  );
end;
$$;

grant execute on function public.cleanup_expired_trash() to authenticated;

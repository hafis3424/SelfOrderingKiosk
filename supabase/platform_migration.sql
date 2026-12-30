-- ==============================================================================
-- Platform Owner (Multi-Tenant SaaS) Additive Migration
-- ==============================================================================
-- Safe to run on your existing live Supabase database (zero data loss!).
-- Adds:
-- 1. 'platform_admin' master role in profiles (brand_id nullable for platform owner)
-- 2. Subscription, monthly fee, billing status & branch limit columns on brands
-- 3. last_heartbeat_at column on branches + record_kiosk_heartbeat() RPC
-- 4. get_platform_overview_stats() RPC (restricted to platform_admin only)
-- 5. Full cross-tenant RLS policies for platform_admin
-- ==============================================================================

-- 1. Allow 'platform_admin' role & nullable brand_id on profiles
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('platform_admin', 'super_admin', 'branch_manager'));

alter table public.profiles
  alter column brand_id drop not null;

-- 2. Subscription & billing columns on brands
alter table public.brands
  add column if not exists subscription_plan text not null default 'trial',
  add column if not exists monthly_fee_inr numeric(10, 2) not null default 0,
  add column if not exists subscription_status text not null default 'trial',
  add column if not exists max_branches int not null default 3,
  add column if not exists trial_ends_at timestamptz default (now() + interval '14 days'),
  add column if not exists next_billing_date date default (current_date + 14),
  add column if not exists owner_contact_email text;

alter table public.brands drop constraint if exists brands_subscription_plan_check;
alter table public.brands
  add constraint brands_subscription_plan_check
  check (subscription_plan in ('trial', 'starter', 'growth', 'enterprise'));

alter table public.brands drop constraint if exists brands_subscription_status_check;
alter table public.brands
  add constraint brands_subscription_status_check
  check (subscription_status in ('trial', 'active', 'past_due', 'suspended'));

-- 3. Kiosk live heartbeat column on branches (for uptime monitoring)
alter table public.branches
  add column if not exists last_heartbeat_at timestamptz;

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
  from public.branches;

grant select on public.public_branches to anon, authenticated;

-- Tiny public RPC pinged every 60s by active kiosks to report online uptime
create or replace function public.record_kiosk_heartbeat(p_branch_slug text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.branches
  set last_heartbeat_at = now()
  where slug = p_branch_slug
    and is_active = true;
  return found;
end;
$$;

grant execute on function public.record_kiosk_heartbeat(text) to anon, authenticated;

-- 4. Platform-wide usage & billing metrics RPC (ONLY callable by platform_admin)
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
begin
  select role into v_role from public.profiles where id = auth.uid();
  if v_role is distinct from 'platform_admin' then
    raise exception 'Access denied: platform_admin role required';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'brand', to_jsonb(b),
      'branch_count', (select count(*) from public.branches br where br.brand_id = b.id),
      'active_branch_count', (select count(*) from public.branches br where br.brand_id = b.id and br.is_active = true),
      'online_kiosk_count', (
        select count(*) from public.branches br
        where br.brand_id = b.id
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
        select max(br.last_heartbeat_at) from public.branches br where br.brand_id = b.id
      )
    ) order by b.created_at desc
  ), '[]'::jsonb) into v_brands
  from public.brands b;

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
  join public.brands b on b.id = br.brand_id;

  return jsonb_build_object(
    'brands', v_brands,
    'kiosks', v_kiosks
  );
end;
$$;

grant execute on function public.get_platform_overview_stats() to authenticated;

-- 5. RLS policies granting platform_admin full cross-tenant management
drop policy if exists "brands_platform_admin_all" on public.brands;
create policy "brands_platform_admin_all" on public.brands
  for all to authenticated
  using (public.current_user_role() = 'platform_admin')
  with check (public.current_user_role() = 'platform_admin');

drop policy if exists "branches_platform_admin_all" on public.branches;
create policy "branches_platform_admin_all" on public.branches
  for all to authenticated
  using (public.current_user_role() = 'platform_admin')
  with check (public.current_user_role() = 'platform_admin');

drop policy if exists "profiles_platform_admin_all" on public.profiles;
create policy "profiles_platform_admin_all" on public.profiles
  for all to authenticated
  using (public.current_user_role() = 'platform_admin')
  with check (public.current_user_role() = 'platform_admin');

drop policy if exists "orders_platform_admin_read" on public.orders;
create policy "orders_platform_admin_read" on public.orders
  for select to authenticated
  using (public.current_user_role() = 'platform_admin');

drop policy if exists "order_items_platform_admin_read" on public.order_items;
create policy "order_items_platform_admin_read" on public.order_items
  for select to authenticated
  using (public.current_user_role() = 'platform_admin');

drop policy if exists "categories_platform_admin_all" on public.categories;
create policy "categories_platform_admin_all" on public.categories
  for all to authenticated
  using (public.current_user_role() = 'platform_admin')
  with check (public.current_user_role() = 'platform_admin');

drop policy if exists "menu_items_platform_admin_all" on public.menu_items;
create policy "menu_items_platform_admin_all" on public.menu_items
  for all to authenticated
  using (public.current_user_role() = 'platform_admin')
  with check (public.current_user_role() = 'platform_admin');

drop policy if exists "branch_item_status_platform_admin_all" on public.branch_item_status;
create policy "branch_item_status_platform_admin_all" on public.branch_item_status
  for all to authenticated
  using (public.current_user_role() = 'platform_admin')
  with check (public.current_user_role() = 'platform_admin');

-- Allow platform_admin to upload/manage images in 'menu-images' storage bucket
drop policy if exists "menu_images_platform_admin_insert" on storage.objects;
create policy "menu_images_platform_admin_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'menu-images'
    and public.current_user_role() in ('super_admin', 'platform_admin')
  );

drop policy if exists "menu_images_platform_admin_update" on storage.objects;
create policy "menu_images_platform_admin_update" on storage.objects
  for update to authenticated using (
    bucket_id = 'menu-images'
    and public.current_user_role() in ('super_admin', 'platform_admin')
  );

drop policy if exists "menu_images_platform_admin_delete" on storage.objects;
create policy "menu_images_platform_admin_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'menu-images'
    and public.current_user_role() in ('super_admin', 'platform_admin')
  );

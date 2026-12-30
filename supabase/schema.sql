-- ==============================================================================
-- Multi-Branch Self-Ordering Kiosk SaaS — Supabase Schema, RLS, RPCs & Seed Data
-- ==============================================================================
-- Safe to run on a fresh Supabase PostgreSQL project (idempotent seed data).
-- NOTE:
-- - Default kiosk_pin in seed data is '1234' (CHANGE immediately in production).
-- - Seed brand ("Demo QSR") is a neutral placeholder; replace via Admin or SQL.
-- - Never commit real UPI IDs, API keys, or service-role credentials.
-- ==============================================================================

create extension if not exists pgcrypto;

-- ==============================================================================
-- 1. TABLES
-- ==============================================================================

-- 1. Brands (Tenants)
create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  logo_url text,
  primary_color text not null default '#E11D48',
  created_at timestamptz not null default now()
);

-- 2. Branches (Outlets)
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  name text not null,
  slug text unique not null,
  address text,
  upi_id text,
  is_active boolean not null default true,
  kiosk_pin text not null default '1234',
  created_at timestamptz not null default now()
);

-- Safe public view for kiosk/client reads (excludes sensitive kiosk_pin & upi_id)
create or replace view public.public_branches as
  select
    id,
    brand_id,
    name,
    slug,
    address,
    is_active,
    created_at
  from public.branches;

-- 3. Menu Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  name_en text not null,
  name_ml text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Menu Items (Global catalog managed by HQ)
create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name_en text not null,
  name_ml text,
  description_en text,
  description_ml text,
  price numeric(10, 2) not null check (price >= 0),
  image_url text,
  is_veg boolean not null default false,
  is_combo boolean not null default false,
  upsell_item_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Branch Item Availability (Local out-of-stock toggles)
create table if not exists public.branch_item_status (
  branch_id uuid not null references public.branches(id) on delete cascade,
  item_id uuid not null references public.menu_items(id) on delete cascade,
  is_available boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (branch_id, item_id)
);

-- 6. User Profiles & Role Mapping (Links Supabase Auth users to tenant roles)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null check (role in ('super_admin', 'branch_manager')),
  brand_id uuid not null references public.brands(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 7. Atomic Daily Token Counters (Per Branch + Date)
create table if not exists public.branch_token_counters (
  branch_id uuid not null references public.branches(id) on delete cascade,
  token_date date not null default current_date,
  last_token int not null default 0,
  primary key (branch_id, token_date)
);

-- 8. Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  token_number int not null,
  token_date date not null default current_date,
  order_type text not null check (order_type in ('dine_in', 'takeaway')),
  payment_method text not null check (payment_method in ('upi', 'counter')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed')),
  status text not null default 'new' check (status in ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  tax_amount numeric(10, 2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(10, 2) not null default 0 check (total_amount >= 0),
  idempotency_key uuid not null unique,
  razorpay_qr_id text,
  razorpay_payment_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_unique_daily_token unique (branch_id, token_date, token_number)
);

-- 9. Order Line Items (Snapshots name & price at time of purchase)
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name_en text not null,
  item_name_ml text,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  quantity int not null check (quantity > 0),
  line_total numeric(10, 2) not null check (line_total >= 0)
);

-- ==============================================================================
-- 2. INDEXES
-- ==============================================================================

create index if not exists idx_branches_brand_id on public.branches(brand_id);
create index if not exists idx_categories_brand_sort on public.categories(brand_id, sort_order);
create index if not exists idx_menu_items_brand_cat on public.menu_items(brand_id, category_id);
create index if not exists idx_orders_branch_status on public.orders(branch_id, status, created_at desc);
create index if not exists idx_orders_branch_date on public.orders(branch_id, token_date desc);
create index if not exists idx_order_items_order_id on public.order_items(order_id);

-- ==============================================================================
-- 3. TRIGGERS & HELPER FUNCTIONS
-- ==============================================================================

create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_branch_item_status_updated_at on public.branch_item_status;
create trigger trg_branch_item_status_updated_at
  before update on public.branch_item_status
  for each row execute function public.handle_updated_at();

-- Helper functions for RLS (SECURITY DEFINER prevents recursive policy lookups)
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_brand_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select brand_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_branch_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select branch_id from public.profiles where id = auth.uid();
$$;

-- ==============================================================================
-- 4. SECURE RPCs (PIN Check, Atomic Order Creation, KDS Status Update)
-- ==============================================================================

-- Verify kiosk/kitchen PIN without exposing kiosk_pin column to browsers
create or replace function public.verify_kiosk_pin(
  p_branch_slug text,
  p_pin text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.branches
    where slug = p_branch_slug
      and is_active = true
      and kiosk_pin = p_pin
  );
$$;

-- Atomically create an order with server-computed prices, idempotency & token #
-- Expected p_items JSONB format: [{"menu_item_id": "<uuid>", "quantity": 2}, ...]
create or replace function public.create_order_atomic(
  p_branch_slug text,
  p_order_type text,
  p_payment_method text,
  p_idempotency_key uuid,
  p_items jsonb,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch public.branches%rowtype;
  v_existing public.orders%rowtype;
  v_order public.orders%rowtype;
  v_token int;
  v_subtotal numeric(10, 2) := 0;
  v_item jsonb;
  v_menu_item public.menu_items%rowtype;
  v_qty int;
  v_is_available boolean;
  v_result_items jsonb;
begin
  -- Validate enum inputs
  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Invalid order_type: %', p_order_type;
  end if;
  if p_payment_method not in ('upi', 'counter') then
    raise exception 'Invalid payment_method: %', p_payment_method;
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;

  -- Idempotency guard: return existing order on retry / double-tap
  select * into v_existing
  from public.orders
  where idempotency_key = p_idempotency_key;

  if found then
    select coalesce(jsonb_agg(to_jsonb(oi)), '[]'::jsonb) into v_result_items
    from public.order_items oi
    where oi.order_id = v_existing.id;

    return jsonb_build_object(
      'order', to_jsonb(v_existing),
      'items', v_result_items,
      'duplicate', true
    );
  end if;

  -- Resolve active branch
  select * into v_branch
  from public.branches
  where slug = p_branch_slug and is_active = true;

  if not found then
    raise exception 'Active branch not found for slug: %', p_branch_slug;
  end if;

  -- Validate items & calculate subtotal server-side
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    if v_qty <= 0 then
      raise exception 'Item quantity must be greater than zero';
    end if;

    select * into v_menu_item
    from public.menu_items
    where id = (v_item->>'menu_item_id')::uuid
      and brand_id = v_branch.brand_id
      and is_active = true;

    if not found then
      raise exception 'Menu item not found or inactive: %', v_item->>'menu_item_id';
    end if;

    select coalesce(is_available, true) into v_is_available
    from public.branch_item_status
    where branch_id = v_branch.id and item_id = v_menu_item.id;

    if coalesce(v_is_available, true) = false then
      raise exception 'Item is currently out of stock: %', v_menu_item.name_en;
    end if;

    v_subtotal := v_subtotal + (v_menu_item.price * v_qty);
  end loop;

  -- Atomic daily token increment
  insert into public.branch_token_counters (branch_id, token_date, last_token)
  values (v_branch.id, current_date, 1)
  on conflict (branch_id, token_date)
  do update set last_token = public.branch_token_counters.last_token + 1
  returning last_token into v_token;

  -- Create order
  insert into public.orders (
    brand_id,
    branch_id,
    token_number,
    token_date,
    order_type,
    payment_method,
    payment_status,
    status,
    subtotal,
    tax_amount,
    total_amount,
    idempotency_key,
    notes
  )
  values (
    v_branch.brand_id,
    v_branch.id,
    v_token,
    current_date,
    p_order_type,
    p_payment_method,
    'pending',
    'new',
    v_subtotal,
    0,
    v_subtotal,
    p_idempotency_key,
    p_notes
  )
  returning * into v_order;

  -- Insert order line items with price/name snapshot
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    select * into v_menu_item
    from public.menu_items
    where id = (v_item->>'menu_item_id')::uuid;

    insert into public.order_items (
      order_id, menu_item_id, item_name_en, item_name_ml,
      unit_price, quantity, line_total
    )
    values (
      v_order.id, v_menu_item.id, v_menu_item.name_en, v_menu_item.name_ml,
      v_menu_item.price, v_qty, v_menu_item.price * v_qty
    );
  end loop;

  select coalesce(jsonb_agg(to_jsonb(oi)), '[]'::jsonb) into v_result_items
  from public.order_items oi
  where oi.order_id = v_order.id;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', v_result_items,
    'duplicate', false
  );
end;
$$;

-- Fetch active kitchen orders for a PIN-paired KDS device
create or replace function public.get_branch_orders_with_pin(
  p_branch_slug text,
  p_pin text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_branch_id uuid;
  v_orders jsonb;
begin
  select id into v_branch_id
  from public.branches
  where slug = p_branch_slug
    and is_active = true
    and kiosk_pin = p_pin;

  if v_branch_id is null then
    raise exception 'Invalid branch or PIN';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'order', to_jsonb(o),
      'items', coalesce((
        select jsonb_agg(to_jsonb(oi))
        from public.order_items oi
        where oi.order_id = o.id
      ), '[]'::jsonb)
    ) order by o.created_at asc
  ), '[]'::jsonb) into v_orders
  from public.orders o
  where o.branch_id = v_branch_id
    and o.token_date = current_date
    and o.status in ('new', 'preparing', 'ready');

  return v_orders;
end;
$$;

-- Update order status from a PIN-paired KDS device
create or replace function public.update_order_status_with_pin(
  p_branch_slug text,
  p_pin text,
  p_order_id uuid,
  p_status text
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch_id uuid;
  v_order public.orders%rowtype;
begin
  if p_status not in ('new', 'preparing', 'ready', 'completed', 'cancelled') then
    raise exception 'Invalid order status: %', p_status;
  end if;

  select id into v_branch_id
  from public.branches
  where slug = p_branch_slug
    and is_active = true
    and kiosk_pin = p_pin;

  if v_branch_id is null then
    raise exception 'Invalid branch or PIN';
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id
    and branch_id = v_branch_id
  returning * into v_order;

  if not found then
    raise exception 'Order not found for this branch';
  end if;

  return v_order;
end;
$$;

-- Grant RPC execution rights
grant execute on function public.verify_kiosk_pin(text, text) to anon, authenticated;
grant execute on function public.create_order_atomic(text, text, text, uuid, jsonb, text) to anon, authenticated;
grant execute on function public.get_branch_orders_with_pin(text, text) to anon, authenticated;
grant execute on function public.update_order_status_with_pin(text, text, uuid, text) to anon, authenticated;
grant select on public.public_branches to anon, authenticated;

-- ==============================================================================
-- 5. ROW LEVEL SECURITY (RLS)
-- ==============================================================================

alter table public.brands enable row level security;
alter table public.branches enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.branch_item_status enable row level security;
alter table public.profiles enable row level security;
alter table public.branch_token_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Brands: public read; super_admin manages own brand
create policy "brands_public_read" on public.brands
  for select using (true);
create policy "brands_super_admin_update" on public.brands
  for update using (
    public.current_user_role() = 'super_admin'
    and id = public.current_user_brand_id()
  );

-- Branches: direct table read restricted to authenticated tenant staff
-- (anonymous kiosks read via public_branches view & RPCs to protect kiosk_pin/upi_id)
create policy "branches_staff_read" on public.branches
  for select to authenticated using (
    brand_id = public.current_user_brand_id()
  );
create policy "branches_super_admin_all" on public.branches
  for all to authenticated using (
    public.current_user_role() = 'super_admin'
    and brand_id = public.current_user_brand_id()
  ) with check (
    public.current_user_role() = 'super_admin'
    and brand_id = public.current_user_brand_id()
  );

-- Categories: public read active; super_admin full CRUD on own brand
create policy "categories_public_read" on public.categories
  for select using (is_active = true or (
    public.current_user_role() in ('super_admin', 'branch_manager')
    and brand_id = public.current_user_brand_id()
  ));
create policy "categories_super_admin_all" on public.categories
  for all to authenticated using (
    public.current_user_role() = 'super_admin'
    and brand_id = public.current_user_brand_id()
  ) with check (
    public.current_user_role() = 'super_admin'
    and brand_id = public.current_user_brand_id()
  );

-- Menu Items: public read active; super_admin full CRUD on own brand
create policy "menu_items_public_read" on public.menu_items
  for select using (is_active = true or (
    public.current_user_role() in ('super_admin', 'branch_manager')
    and brand_id = public.current_user_brand_id()
  ));
create policy "menu_items_super_admin_all" on public.menu_items
  for all to authenticated using (
    public.current_user_role() = 'super_admin'
    and brand_id = public.current_user_brand_id()
  ) with check (
    public.current_user_role() = 'super_admin'
    and brand_id = public.current_user_brand_id()
  );

-- Branch Item Status: public read; branch_manager toggles own branch; super_admin all brand branches
create policy "branch_item_status_public_read" on public.branch_item_status
  for select using (true);
create policy "branch_item_status_manager_write" on public.branch_item_status
  for all to authenticated using (
    (public.current_user_role() = 'branch_manager' and branch_id = public.current_user_branch_id())
    or (
      public.current_user_role() = 'super_admin'
      and exists (
        select 1 from public.branches b
        where b.id = branch_id and b.brand_id = public.current_user_brand_id()
      )
    )
  ) with check (
    (public.current_user_role() = 'branch_manager' and branch_id = public.current_user_branch_id())
    or (
      public.current_user_role() = 'super_admin'
      and exists (
        select 1 from public.branches b
        where b.id = branch_id and b.brand_id = public.current_user_brand_id()
      )
    )
  );

-- Profiles: users read own profile; super_admin reads brand profiles
create policy "profiles_read_own" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or (
      public.current_user_role() = 'super_admin'
      and brand_id = public.current_user_brand_id()
    )
  );

-- Orders: staff read/update within scope (public kiosks create orders via create_order_atomic RPC)
create policy "orders_staff_read" on public.orders
  for select to authenticated using (
    (public.current_user_role() = 'super_admin' and brand_id = public.current_user_brand_id())
    or (public.current_user_role() = 'branch_manager' and branch_id = public.current_user_branch_id())
  );
create policy "orders_staff_update" on public.orders
  for update to authenticated using (
    (public.current_user_role() = 'super_admin' and brand_id = public.current_user_brand_id())
    or (public.current_user_role() = 'branch_manager' and branch_id = public.current_user_branch_id())
  ) with check (
    (public.current_user_role() = 'super_admin' and brand_id = public.current_user_brand_id())
    or (public.current_user_role() = 'branch_manager' and branch_id = public.current_user_branch_id())
  );

-- Order Items: staff read within scope
create policy "order_items_staff_read" on public.order_items
  for select to authenticated using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and (
          (public.current_user_role() = 'super_admin' and o.brand_id = public.current_user_brand_id())
          or (public.current_user_role() = 'branch_manager' and o.branch_id = public.current_user_branch_id())
        )
    )
  );

-- Note: branch_token_counters has RLS enabled with no direct policies — only accessible via create_order_atomic RPC.

-- ==============================================================================
-- 6. REALTIME PUBLICATION
-- ==============================================================================

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

-- ==============================================================================
-- 7. STORAGE BUCKET (menu-images)
-- ==============================================================================

insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

create policy "menu_images_public_read" on storage.objects
  for select using (bucket_id = 'menu-images');
create policy "menu_images_super_admin_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'menu-images' and public.current_user_role() = 'super_admin'
  );
create policy "menu_images_super_admin_update" on storage.objects
  for update to authenticated using (
    bucket_id = 'menu-images' and public.current_user_role() = 'super_admin'
  );
create policy "menu_images_super_admin_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'menu-images' and public.current_user_role() = 'super_admin'
  );

-- ==============================================================================
-- 8. SAMPLE SEED DATA (Placeholder QSR Brand — Safe for Public Repo)
-- ==============================================================================
-- Deterministic UUIDs make this script idempotent on repeated runs.

insert into public.brands (id, name, slug, primary_color)
values (
  '11111111-1111-1111-1111-111111111111',
  'Demo QSR',
  'demo-qsr',
  '#E11D48'
)
on conflict (id) do nothing;

insert into public.branches (id, brand_id, name, slug, address, upi_id, is_active, kiosk_pin)
values
  (
    '22222222-2222-2222-2222-222222222201',
    '11111111-1111-1111-1111-111111111111',
    'Kochi Flagship',
    'kochi-flagship',
    'MG Road, Ernakulam, Kerala',
    'demo-kochi@upi',
    true,
    '1234'
  ),
  (
    '22222222-2222-2222-2222-222222222202',
    '11111111-1111-1111-1111-111111111111',
    'Calicut Central',
    'calicut-central',
    'Mavoor Road, Kozhikode, Kerala',
    'demo-calicut@upi',
    true,
    '1234'
  ),
  (
    '22222222-2222-2222-2222-222222222203',
    '11111111-1111-1111-1111-111111111111',
    'Malappuram Town',
    'malappuram-town',
    'Down Hill, Malappuram, Kerala',
    'demo-malappuram@upi',
    true,
    '1234'
  )
on conflict (id) do nothing;

insert into public.categories (id, brand_id, name_en, name_ml, sort_order, is_active)
values
  ('33333333-3333-3333-3333-333333333301', '11111111-1111-1111-1111-111111111111', 'Burgers', 'ബർഗറുകൾ', 1, true),
  ('33333333-3333-3333-3333-333333333302', '11111111-1111-1111-1111-111111111111', 'Combos', 'കോംബോകൾ', 2, true),
  ('33333333-3333-3333-3333-333333333303', '11111111-1111-1111-1111-111111111111', 'Sides & Fries', 'സൈഡ്സ് & ഫ്രൈസ്', 3, true),
  ('33333333-3333-3333-3333-333333333304', '11111111-1111-1111-1111-111111111111', 'Beverages', 'പാനീയങ്ങൾ', 4, true)
on conflict (id) do nothing;

insert into public.menu_items (
  id, brand_id, category_id, name_en, name_ml, description_en, description_ml,
  price, is_veg, is_combo, upsell_item_ids, is_active
)
values
  -- Burgers
  (
    '44444444-4444-4444-4444-444444444401',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333301',
    'Crispy Chicken Burger',
    'ക്രിസ്പി ചിക്കൻ ബർഗർ',
    'Crunchy spiced chicken fillet with lettuce and creamy mayo.',
    'ലെറ്റ്യൂസും ക്രീമി മയോയും ചേർത്ത മൊരിഞ്ഞ ചിക്കൻ ബർഗർ.',
    149.00, false, false,
    array['44444444-4444-4444-4444-444444444407'::uuid, '44444444-4444-4444-4444-444444444409'::uuid],
    true
  ),
  (
    '44444444-4444-4444-4444-444444444402',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333301',
    'Malabar Grilled Burger',
    'മലബാർ ഗ്രിൽഡ് ബർഗർ',
    'Flame-grilled patty with smoky Malabar pepper glaze.',
    'മലബാർ കുരുമുളക് സോസോടുകൂടിയ ഗ്രിൽഡ് ബർഗർ.',
    169.00, false, false,
    array['44444444-4444-4444-4444-444444444407'::uuid, '44444444-4444-4444-4444-444444444410'::uuid],
    true
  ),
  (
    '44444444-4444-4444-4444-444444444403',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333301',
    'Paneer Tikka Burger',
    'പനീർ ടിക്ക ബർഗർ',
    'Spiced grilled paneer patty with fresh onion and mint sauce.',
    'പുതിന സോസും ഉള്ളിയും ചേർത്ത പനീർ ടിക്ക ബർഗർ.',
    139.00, true, false,
    array['44444444-4444-4444-4444-444444444407'::uuid, '44444444-4444-4444-4444-444444444409'::uuid],
    true
  ),
  -- Combos
  (
    '44444444-4444-4444-4444-444444444404',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333302',
    'Classic Chicken Combo',
    'ക്ലാസിക് ചിക്കൻ കോംബോ',
    'Crispy Chicken Burger + Regular Fries + Chilled Soft Drink.',
    'ക്രിസ്പി ചിക്കൻ ബർഗർ + ഫ്രൈസ് + സോഫ്റ്റ് ഡ്രിങ്ക്.',
    219.00, false, true, '{}', true
  ),
  (
    '44444444-4444-4444-4444-444444444405',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333302',
    'Veg Delight Combo',
    'വെജ് ഡിലൈറ്റ് കോംബോ',
    'Paneer Tikka Burger + Peri-Peri Fries + Lemon Cooler.',
    'പനീർ ടിക്ക ബർഗർ + പെരി-പെരി ഫ്രൈസ് + ലെമൺ കൂളർ.',
    209.00, true, true, '{}', true
  ),
  -- Sides & Fries
  (
    '44444444-4444-4444-4444-444444444406',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333303',
    'Salted French Fries',
    'സാൾട്ടഡ് ഫ്രഞ്ച് ഫ്രൈസ്',
    'Golden crispy potato fries lightly tossed in sea salt.',
    'മൊരിഞ്ഞ ഗോൾഡൻ ഫ്രഞ്ച് ഫ്രൈസ്.',
    79.00, true, false, '{}', true
  ),
  (
    '44444444-4444-4444-4444-444444444407',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333303',
    'Peri-Peri Fries',
    'പെരി-പെരി ഫ്രൈസ്',
    'Crispy fries dusted with zesty peri-peri spice blend.',
    'എരിവുള്ള പെരി-പെരി മസാല ചേർത്ത ഫ്രൈസ്.',
    99.00, true, false, '{}', true
  ),
  (
    '44444444-4444-4444-4444-444444444408',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333303',
    'Chicken Nuggets (6 pcs)',
    'ചിക്കൻ നഗറ്റ്സ് (6 എണ്ണം)',
    'Bite-sized crispy chicken nuggets served with dip.',
    'ഡിപ്പോടുകൂടിയ 6 ചിക്കൻ നഗറ്റ്സ്.',
    129.00, false, false, '{}', true
  ),
  -- Beverages
  (
    '44444444-4444-4444-4444-444444444409',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333304',
    'Chilled Soft Drink',
    'സോഫ്റ്റ് ഡ്രിങ്ക്',
    'Refreshing 300ml fountain soft drink served ice cold.',
    'തണുത്ത 300 മില്ലി സോഫ്റ്റ് ഡ്രിങ്ക്.',
    49.00, true, false, '{}', true
  ),
  (
    '44444444-4444-4444-4444-444444444410',
    '11111111-1111-1111-1111-111111111111',
    '33333333-3333-3333-3333-333333333304',
    'Fresh Lime Cooler',
    'ഫ്രഷ് ലൈം കൂളർ',
    'Sweet and tangy chilled lime cooler with a hint of mint.',
    'പുതിന ചേർത്ത തണുത്ത നാരങ്ങാ വെള്ളം.',
    59.00, true, false, '{}', true
  )
on conflict (id) do nothing;

-- Mark 1 item out-of-stock in Kochi Flagship to demonstrate Sold Out state
insert into public.branch_item_status (branch_id, item_id, is_available)
values (
  '22222222-2222-2222-2222-222222222201',
  '44444444-4444-4444-4444-444444444408',
  false
)
on conflict (branch_id, item_id) do nothing;

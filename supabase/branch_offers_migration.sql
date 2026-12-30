-- ==============================================================================
-- Branch-Specific Offers Additive Migration
-- ==============================================================================
-- Safe to run on your existing live Supabase database (zero data loss!).
-- Adds optional per-branch offer pricing & badge label to branch_item_status
-- so outlet managers can run local discounts inside /branch-hq without altering
-- the global Brand Menu Template price.
-- ==============================================================================

alter table public.branch_item_status
  add column if not exists offer_price numeric(10, 2)
    check (offer_price is null or offer_price >= 0),
  add column if not exists offer_label text;

-- Update create_order_atomic so server-side checkout applies active branch offer_price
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
  v_offer_price numeric(10, 2);
  v_unit_price numeric(10, 2);
  v_result_items jsonb;
begin
  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Invalid order_type: %', p_order_type;
  end if;
  if p_payment_method not in ('upi', 'counter') then
    raise exception 'Invalid payment_method: %', p_payment_method;
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;

  -- Idempotency guard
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

  -- Resolve active, non-deleted branch
  select * into v_branch
  from public.branches
  where slug = p_branch_slug
    and is_active = true
    and deleted_at is null;

  if not found then
    raise exception 'Active branch not found for slug: %', p_branch_slug;
  end if;

  -- Validate items & compute total using effective branch offer_price when present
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

    v_is_available := true;
    v_offer_price := null;
    select coalesce(is_available, true), offer_price
      into v_is_available, v_offer_price
    from public.branch_item_status
    where branch_id = v_branch.id and item_id = v_menu_item.id;

    if coalesce(v_is_available, true) = false then
      raise exception 'Item is currently out of stock: %', v_menu_item.name_en;
    end if;

    v_unit_price := case
      when v_offer_price is not null and v_offer_price < v_menu_item.price then v_offer_price
      else v_menu_item.price
    end;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
  end loop;

  -- Atomic daily token increment
  insert into public.branch_token_counters (branch_id, token_date, last_token)
  values (v_branch.id, current_date, 1)
  on conflict (branch_id, token_date)
  do update set last_token = public.branch_token_counters.last_token + 1
  returning last_token into v_token;

  -- Create order
  insert into public.orders (
    brand_id, branch_id, token_number, token_date,
    order_type, payment_method, payment_status, status,
    subtotal, tax_amount, total_amount, idempotency_key, notes
  )
  values (
    v_branch.brand_id, v_branch.id, v_token, current_date,
    p_order_type, p_payment_method, 'pending', 'new',
    v_subtotal, 0, v_subtotal, p_idempotency_key, p_notes
  )
  returning * into v_order;

  -- Snapshot effective unit price & names onto order_items
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    select * into v_menu_item
    from public.menu_items
    where id = (v_item->>'menu_item_id')::uuid;

    v_offer_price := null;
    select offer_price into v_offer_price
    from public.branch_item_status
    where branch_id = v_branch.id and item_id = v_menu_item.id;

    v_unit_price := case
      when v_offer_price is not null and v_offer_price < v_menu_item.price then v_offer_price
      else v_menu_item.price
    end;

    insert into public.order_items (
      order_id, menu_item_id, item_name_en, item_name_ml,
      unit_price, quantity, line_total
    )
    values (
      v_order.id, v_menu_item.id, v_menu_item.name_en, v_menu_item.name_ml,
      v_unit_price, v_qty, v_unit_price * v_qty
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

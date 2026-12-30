import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  Branch,
  BranchItemStatus,
  Brand,
  Category,
  MenuItem,
  Order,
  OrderItem,
  OrderWithItems,
  Profile,
} from '../types/database';
import { generateUuid } from '../utils/format';

export interface AdminBranchRecord extends Branch {
  upi_id?: string | null;
  kiosk_pin?: string;
}

export interface AdminDataSnapshot {
  brand: Brand;
  allBrands: Brand[];
  branches: AdminBranchRecord[];
  trashedBranches: AdminBranchRecord[];
  categories: Category[];
  menuItems: MenuItem[];
  branchStatuses: BranchItemStatus[];
  todayOrders: OrderWithItems[];
}

export interface AuthProfileLookup {
  profile: Profile | null;
  authUser: { id: string; email: string } | null;
}

export async function getCurrentAuthAndProfile(): Promise<AuthProfileLookup> {
  if (!isSupabaseConfigured || !supabase) {
    return { profile: null, authUser: null };
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    return { profile: null, authUser: null };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .maybeSingle();

  return {
    profile: error || !data ? null : (data as Profile),
    authUser: { id: session.user.id, email: session.user.email ?? '' },
  };
}

export async function loadAdminData(
  profile: Profile,
  targetBrandId?: string | null
): Promise<AdminDataSnapshot> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured. Check your .env file.');
  }

  const isPlatformAdmin = profile.role === 'platform_admin';
  let allBrands: Brand[] = [];
  let activeBrandId = profile.brand_id;

  if (isPlatformAdmin) {
    const { data: brandsList, error: bListErr } = await supabase
      .from('brands')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (bListErr) throw new Error(bListErr.message);
    allBrands = (brandsList ?? []) as Brand[];
    if (targetBrandId && allBrands.some((b) => b.id === targetBrandId)) {
      activeBrandId = targetBrandId;
    } else if (allBrands.length > 0) {
      activeBrandId = allBrands[0].id;
    }
  }

  if (!activeBrandId) {
    throw new Error('No active brand found. Create a brand inside Platform Console first.');
  }

  const todayDate = new Date().toISOString().slice(0, 10);

  const [brandRes, branchesRes, catsRes, itemsRes, statusRes, ordersRes] = await Promise.all([
    supabase.from('brands').select('*').eq('id', activeBrandId).single(),
    supabase
      .from('branches')
      .select('*')
      .eq('brand_id', activeBrandId)
      .order('name', { ascending: true }),
    supabase
      .from('categories')
      .select('*')
      .eq('brand_id', activeBrandId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('menu_items')
      .select('*')
      .eq('brand_id', activeBrandId)
      .order('created_at', { ascending: true }),
    supabase.from('branch_item_status').select('*'),
    supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('brand_id', activeBrandId)
      .eq('token_date', todayDate)
      .order('created_at', { ascending: false }),
  ]);

  if (brandRes.error || !brandRes.data) {
    throw new Error(brandRes.error?.message || 'Failed to load brand');
  }

  const mappedOrders: OrderWithItems[] = ((ordersRes.data ?? []) as Array<
    Order & { order_items?: OrderItem[] }
  >).map((row) => {
    const { order_items, ...rest } = row;
    return {
      order: {
        ...rest,
        subtotal: Number(rest.subtotal),
        tax_amount: Number(rest.tax_amount),
        total_amount: Number(rest.total_amount),
      },
      items: (order_items ?? []).map((oi) => ({
        ...oi,
        unit_price: Number(oi.unit_price),
        line_total: Number(oi.line_total),
      })),
    };
  });

  const allBrandBranches = (branchesRes.data ?? []) as AdminBranchRecord[];
  const resolvedBrand = brandRes.data as Brand;

  return {
    brand: resolvedBrand,
    allBrands: allBrands.length > 0 ? allBrands : [resolvedBrand],
    branches: allBrandBranches.filter((b) => !b.deleted_at),
    trashedBranches: allBrandBranches.filter((b) => Boolean(b.deleted_at)),
    categories: (catsRes.data ?? []) as Category[],
    menuItems: (itemsRes.data ?? []).map((i) => ({
      ...(i as MenuItem),
      price: Number(i.price),
    })),
    branchStatuses: ((statusRes.data ?? []) as BranchItemStatus[]).map((s) => ({
      ...s,
      offer_price: s.offer_price != null ? Number(s.offer_price) : null,
    })),
    todayOrders: mappedOrders,
  };
}

export async function upsertBranchItemStatus(params: {
  branchId: string;
  itemId: string;
  isAvailable: boolean;
  offerPrice?: number | null;
  offerLabel?: string | null;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const payload: Record<string, unknown> = {
    branch_id: params.branchId,
    item_id: params.itemId,
    is_available: params.isAvailable,
  };
  if (params.offerPrice !== undefined) payload.offer_price = params.offerPrice;
  if (params.offerLabel !== undefined) payload.offer_label = params.offerLabel;

  const { error } = await supabase
    .from('branch_item_status')
    .upsert(payload, { onConflict: 'branch_id,item_id' });

  if (error) {
    if (error.message.includes('offer_price') || error.message.includes('offer_label')) {
      throw new Error(
        'Run supabase/branch_offers_migration.sql once in Supabase SQL Editor to enable branch offers.'
      );
    }
    throw new Error(error.message);
  }
}

export async function toggleBranchItemStock(params: {
  branchId: string;
  itemId: string;
  isAvailable: boolean;
}): Promise<void> {
  await upsertBranchItemStatus(params);
}

export async function uploadMenuImage(file: File, brandId: string): Promise<string> {
  if (!supabase) throw new Error('Supabase not configured');
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${brandId}/${generateUuid()}.${ext}`;

  const { error } = await supabase.storage
    .from('menu-images')
    .upload(filePath, file, { upsert: true });

  if (error) {
    throw new Error(error.message);
  }

  const { data } = supabase.storage.from('menu-images').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function saveCategoryRemote(
  cat: Omit<Category, 'created_at'>
): Promise<Category> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('categories')
    .upsert(
      {
        id: cat.id,
        brand_id: cat.brand_id,
        name_en: cat.name_en,
        name_ml: cat.name_ml,
        sort_order: cat.sort_order,
        is_active: cat.is_active,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Category;
}

export async function deleteCategoryRemote(categoryId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('categories').delete().eq('id', categoryId);
  if (error) throw new Error(error.message);
}

export async function saveMenuItemRemote(
  item: Omit<MenuItem, 'created_at'>
): Promise<MenuItem> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('menu_items')
    .upsert(
      {
        id: item.id,
        brand_id: item.brand_id,
        category_id: item.category_id,
        name_en: item.name_en,
        name_ml: item.name_ml,
        description_en: item.description_en,
        description_ml: item.description_ml,
        price: item.price,
        image_url: item.image_url,
        is_veg: item.is_veg,
        is_combo: item.is_combo,
        upsell_item_ids: item.upsell_item_ids,
        is_active: item.is_active,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return { ...(data as MenuItem), price: Number(data.price) };
}

export async function deleteMenuItemRemote(itemId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('menu_items').delete().eq('id', itemId);
  if (error) throw new Error(error.message);
}

export async function saveBrandRemote(
  brand: Pick<Brand, 'id' | 'name' | 'slug' | 'logo_url' | 'primary_color'>
): Promise<Brand> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('brands')
    .update({
      name: brand.name,
      slug: brand.slug,
      logo_url: brand.logo_url,
      primary_color: brand.primary_color,
    })
    .eq('id', brand.id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Brand;
}

export async function softDeleteBranchRemote(branchId: string): Promise<string> {
  if (!supabase) throw new Error('Supabase not configured');
  const deletedAt = new Date().toISOString();
  const { error } = await supabase
    .from('branches')
    .update({ deleted_at: deletedAt, is_active: false })
    .eq('id', branchId);
  if (error) throw new Error(error.message);
  return deletedAt;
}

export async function restoreBranchRemote(branchId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('branches')
    .update({ deleted_at: null, is_active: true })
    .eq('id', branchId);
  if (error) throw new Error(error.message);
}

export async function deleteBranchRemote(branchId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('branches').delete().eq('id', branchId);
  if (error) throw new Error(error.message);
}

export async function loadBrandStaffProfiles(brandId: string): Promise<Profile[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('brand_id', brandId)
    .order('created_at', { ascending: true });
  if (error || !data) return [];
  return data as Profile[];
}

export async function saveBranchRemote(
  branch: Omit<AdminBranchRecord, 'created_at'>
): Promise<AdminBranchRecord> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('branches')
    .upsert(
      {
        id: branch.id,
        brand_id: branch.brand_id,
        name: branch.name,
        slug: branch.slug,
        address: branch.address,
        upi_id: branch.upi_id ?? null,
        kiosk_pin: branch.kiosk_pin ?? '1001',
        is_active: branch.is_active,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as AdminBranchRecord;
}

export async function loadBranchHQData(params: {
  profile: Profile;
  requestedBranchId?: string | null;
}): Promise<{
  brand: Brand;
  branch: AdminBranchRecord;
  availableBranches: AdminBranchRecord[];
  categories: Category[];
  menuItems: MenuItem[];
  branchStatuses: BranchItemStatus[];
  todayOrders: OrderWithItems[];
  branchManagers: Profile[];
}> {
  if (!supabase) throw new Error('Supabase not configured');

  const { profile, requestedBranchId } = params;
  const isPlatform = profile.role === 'platform_admin';
  const isSuper = profile.role === 'super_admin';

  // Fetch accessible active branches
  let branchQuery = supabase
    .from('branches')
    .select('*')
    .is('deleted_at', null)
    .order('name', { ascending: true });

  if (profile.role === 'branch_manager') {
    if (!profile.branch_id) throw new Error('No branch assigned to this manager account.');
    branchQuery = branchQuery.eq('id', profile.branch_id);
  } else if (isSuper) {
    if (!profile.brand_id) throw new Error('No brand assigned to this Brand HQ account.');
    branchQuery = branchQuery.eq('brand_id', profile.brand_id);
  }

  const { data: branchesRaw, error: brErr } = await branchQuery;
  if (brErr) throw new Error(brErr.message);

  const availableBranches = (branchesRaw ?? []) as AdminBranchRecord[];
  if (availableBranches.length === 0) {
    throw new Error('No active branches found. Create a branch inside Brand HQ first.');
  }

  const activeBranch =
    (requestedBranchId && availableBranches.find((b) => b.id === requestedBranchId)) ||
    availableBranches[0];

  const todayDate = new Date().toISOString().slice(0, 10);

  const [brandRes, catsRes, itemsRes, statusRes, ordersRes, managersRes] = await Promise.all([
    supabase.from('brands').select('*').eq('id', activeBranch.brand_id).single(),
    supabase
      .from('categories')
      .select('*')
      .eq('brand_id', activeBranch.brand_id)
      .order('sort_order', { ascending: true }),
    supabase
      .from('menu_items')
      .select('*')
      .eq('brand_id', activeBranch.brand_id)
      .order('name_en', { ascending: true }),
    supabase
      .from('branch_item_status')
      .select('*')
      .eq('branch_id', activeBranch.id),
    supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('branch_id', activeBranch.id)
      .eq('token_date', todayDate)
      .order('created_at', { ascending: false }),
    isPlatform || isSuper
      ? supabase
          .from('profiles')
          .select('*')
          .eq('branch_id', activeBranch.id)
          .eq('role', 'branch_manager')
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (brandRes.error || !brandRes.data) {
    throw new Error(brandRes.error?.message || 'Failed to load branch brand');
  }

  const mappedOrders: OrderWithItems[] = ((ordersRes.data ?? []) as Array<
    Order & { order_items?: OrderItem[] }
  >).map((row) => {
    const { order_items, ...rest } = row;
    return {
      order: {
        ...rest,
        subtotal: Number(rest.subtotal),
        tax_amount: Number(rest.tax_amount),
        total_amount: Number(rest.total_amount),
      },
      items: (order_items ?? []).map((oi) => ({
        ...oi,
        unit_price: Number(oi.unit_price),
        line_total: Number(oi.line_total),
      })),
    };
  });

  return {
    brand: brandRes.data as Brand,
    branch: activeBranch,
    availableBranches,
    categories: (catsRes.data ?? []) as Category[],
    menuItems: (itemsRes.data ?? []).map((i) => ({
      ...(i as MenuItem),
      price: Number(i.price),
    })),
    branchStatuses: ((statusRes.data ?? []) as BranchItemStatus[]).map((s) => ({
      ...s,
      offer_price: s.offer_price != null ? Number(s.offer_price) : null,
    })),
    todayOrders: mappedOrders,
    branchManagers: (managersRes.data ?? []) as Profile[],
  };
}

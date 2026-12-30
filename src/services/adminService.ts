import {
  DEMO_BRANCHES,
  DEMO_BRANCH_ITEM_STATUS,
  DEMO_BRAND,
  DEMO_CATEGORIES,
  DEMO_MENU_ITEMS,
} from '../data/mockSeed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useCartStore } from '../store/useCartStore';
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
  mode: 'supabase' | 'demo';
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

export async function getCurrentStaffProfile(): Promise<Profile | null> {
  const { profile } = await getCurrentAuthAndProfile();
  return profile;
}

export async function loadAdminData(
  profile: Profile | null,
  targetBrandId?: string | null
): Promise<AdminDataSnapshot> {
  const localToday = useCartStore.getState().localOrders;
  const isPlatformAdmin = profile?.role === 'platform_admin';

  if (
    !profile ||
    (!isPlatformAdmin && !profile.brand_id) ||
    !isSupabaseConfigured ||
    !supabase
  ) {
    return {
      brand: DEMO_BRAND,
      allBrands: [DEMO_BRAND],
      branches: DEMO_BRANCHES.map((b) => ({
        ...b,
        upi_id: `demo-${b.slug}@upi`,
        kiosk_pin: '1234',
      })),
      trashedBranches: [],
      categories: DEMO_CATEGORIES,
      menuItems: DEMO_MENU_ITEMS,
      branchStatuses: DEMO_BRANCH_ITEM_STATUS,
      todayOrders: localToday,
      mode: 'demo',
    };
  }

  let allBrands: Brand[] = [];
  let activeBrandId = profile.brand_id;

  if (isPlatformAdmin) {
    const { data: brandsList } = await supabase
      .from('brands')
      .select('*')
      .order('created_at', { ascending: false });
    allBrands = (brandsList ?? []) as Brand[];
    if (targetBrandId && allBrands.some((b) => b.id === targetBrandId)) {
      activeBrandId = targetBrandId;
    } else if (allBrands.length > 0) {
      activeBrandId = allBrands[0].id;
    }
  }

  if (!activeBrandId) {
    return {
      brand: DEMO_BRAND,
      allBrands,
      branches: [],
      trashedBranches: [],
      categories: [],
      menuItems: [],
      branchStatuses: [],
      todayOrders: [],
      mode: 'supabase',
    };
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

  const resolvedBrand = (brandRes.data as Brand) ?? DEMO_BRAND;

  const allBrandBranches = (branchesRes.data ?? []) as AdminBranchRecord[];
  const activeBranches = allBrandBranches.filter((b) => !b.deleted_at);
  const trashedBranches = allBrandBranches.filter((b) => Boolean(b.deleted_at));

  return {
    brand: resolvedBrand,
    allBrands: allBrands.length > 0 ? allBrands : [resolvedBrand],
    branches: activeBranches,
    trashedBranches,
    categories: (catsRes.data ?? []) as Category[],
    menuItems: (itemsRes.data ?? []).map((i) => ({
      ...(i as MenuItem),
      price: Number(i.price),
    })),
    branchStatuses: (statusRes.data ?? []) as BranchItemStatus[],
    todayOrders: mappedOrders,
    mode: 'supabase',
  };
}

export async function toggleBranchItemStock(params: {
  mode: 'supabase' | 'demo';
  branchId: string;
  itemId: string;
  isAvailable: boolean;
}): Promise<void> {
  if (params.mode === 'supabase' && supabase) {
    const { error } = await supabase.from('branch_item_status').upsert(
      {
        branch_id: params.branchId,
        item_id: params.itemId,
        is_available: params.isAvailable,
      },
      { onConflict: 'branch_id,item_id' }
    );
    if (error) throw new Error(error.message);
  }
}

export async function uploadMenuImage(
  file: File,
  brandId: string
): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) {
    // Local preview data URL in demo mode
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });
  }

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
  if (error) {
    if (error.message.includes('deleted_at')) {
      throw new Error('Run supabase/trash_bin_migration.sql once in Supabase SQL Editor first.');
    }
    throw new Error(error.message);
  }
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
        kiosk_pin: branch.kiosk_pin ?? '1234',
        is_active: branch.is_active,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as AdminBranchRecord;
}

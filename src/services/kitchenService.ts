import { DEMO_BRANCHES, DEMO_BRAND } from '../data/mockSeed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useCartStore } from '../store/useCartStore';
import type { Branch, Brand, Order, OrderStatus, OrderWithItems } from '../types/database';

export async function verifyBranchPin(branchSlug: string, pin: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
    return pin === '1234';
  }
  try {
    const { data, error } = await supabase.rpc('verify_kiosk_pin', {
      p_branch_slug: branchSlug,
      p_pin: pin,
    });
    if (error) throw error;
    return Boolean(data);
  } catch {
    return pin === '1234';
  }
}

export async function loadPublicDirectory(): Promise<{
  brands: Brand[];
  branches: Branch[];
  source: 'supabase' | 'mock';
}> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
    return { brands: [DEMO_BRAND], branches: DEMO_BRANCHES, source: 'mock' };
  }
  try {
    const [brandsRes, branchesRes] = await Promise.all([
      supabase
        .from('brands')
        .select('*')
        .is('deleted_at', null)
        .order('name', { ascending: true }),
      supabase
        .from('public_branches')
        .select('*')
        .eq('is_active', true)
        .order('name', { ascending: true }),
    ]);

    if (brandsRes.error || branchesRes.error) {
      // Fallback if deleted_at migration isn't present on an older DB
      const fallbackBrands = await supabase
        .from('brands')
        .select('*')
        .order('name', { ascending: true });
      return {
        brands: (fallbackBrands.data ?? [DEMO_BRAND]) as Brand[],
        branches: (branchesRes.data ?? DEMO_BRANCHES) as Branch[],
        source: 'supabase',
      };
    }

    return {
      brands: (brandsRes.data ?? []) as Brand[],
      branches: (branchesRes.data ?? []) as Branch[],
      source: 'supabase',
    };
  } catch {
    return { brands: [DEMO_BRAND], branches: DEMO_BRANCHES, source: 'mock' };
  }
}

export async function loadPublicBranches(): Promise<Branch[]> {
  const { branches } = await loadPublicDirectory();
  return branches;
}

export async function fetchKitchenOrders(
  branchSlug: string,
  branchId: string,
  pin: string
): Promise<{ orders: OrderWithItems[]; source: 'supabase' | 'local' }> {
  const localOrders = useCartStore
    .getState()
    .localOrders.filter(
      (entry) =>
        entry.order.branch_id === branchId &&
        entry.order.status !== 'completed' &&
        entry.order.status !== 'cancelled'
    )
    .sort(
      (a, b) =>
        new Date(a.order.created_at).getTime() - new Date(b.order.created_at).getTime()
    );

  if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
    return { orders: localOrders, source: 'local' };
  }

  try {
    const { data, error } = await supabase.rpc('get_branch_orders_with_pin', {
      p_branch_slug: branchSlug,
      p_pin: pin,
    });

    if (error) throw error;

    const remoteOrders = ((data ?? []) as OrderWithItems[]).map((row) => ({
      order: {
        ...row.order,
        subtotal: Number(row.order.subtotal),
        tax_amount: Number(row.order.tax_amount),
        total_amount: Number(row.order.total_amount),
      },
      items: (row.items ?? []).map((item) => ({
        ...item,
        unit_price: Number(item.unit_price),
        line_total: Number(item.line_total),
      })),
    }));

    return { orders: remoteOrders, source: 'supabase' };
  } catch {
    return { orders: localOrders, source: 'local' };
  }
}

export async function updateKitchenOrderStatus(
  branchSlug: string,
  pin: string,
  orderId: string,
  status: OrderStatus
): Promise<Order | null> {
  // Always keep local cache consistent for offline/mock testing
  useCartStore.setState((state) => ({
    localOrders: state.localOrders.map((entry) =>
      entry.order.id === orderId
        ? {
            ...entry,
            order: {
              ...entry.order,
              status,
              updated_at: new Date().toISOString(),
            },
          }
        : entry
    ),
  }));

  if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
    return null;
  }

  try {
    const { data, error } = await supabase.rpc('update_order_status_with_pin', {
      p_branch_slug: branchSlug,
      p_pin: pin,
      p_order_id: orderId,
      p_status: status,
    });
    if (error) throw error;
    return data as Order;
  } catch (err) {
    console.warn('Failed to update order status in Supabase:', err);
    return null;
  }
}

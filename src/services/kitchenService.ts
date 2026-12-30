import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useCartStore } from '../store/useCartStore';
import type { Branch, Brand, Order, OrderStatus, OrderWithItems } from '../types/database';

/** Fail-closed PIN verification when Supabase is configured */
export async function verifyBranchPin(branchSlug: string, pin: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
    return false;
  }
  try {
    const { data, error } = await supabase.rpc('verify_kiosk_pin', {
      p_branch_slug: branchSlug,
      p_pin: pin,
    });
    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function loadPublicDirectory(): Promise<{
  brands: Brand[];
  branches: Branch[];
  source: 'supabase' | 'error';
}> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
    return { brands: [], branches: [], source: 'error' };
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
      return { brands: [], branches: [], source: 'error' };
    }

    return {
      brands: (brandsRes.data ?? []) as Brand[],
      branches: (branchesRes.data ?? []) as Branch[],
      source: 'supabase',
    };
  } catch {
    return { brands: [], branches: [], source: 'error' };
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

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
  Brand,
  CartItem,
  Category,
  MenuItem,
  Order,
  OrderItem,
  OrderType,
  OrderWithItems,
  PaymentMethod,
  PaymentStatus,
} from '../types/database';
import { generateUuid } from '../utils/format';

export interface KioskMenuPayload {
  brand: Brand;
  branch: Branch;
  allBranches: Branch[];
  categories: Category[];
  menuItems: MenuItem[];
  unavailableItemIds: string[];
  source: 'supabase' | 'cache' | 'mock';
  cachedAt: string;
}

const MENU_CACHE_PREFIX = 'ssok-menu-cache::';

function saveMenuCache(branchSlug: string, payload: KioskMenuPayload): void {
  try {
    localStorage.setItem(MENU_CACHE_PREFIX + branchSlug, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues on constrained devices
  }
}

function readMenuCache(branchSlug: string): KioskMenuPayload | null {
  try {
    const raw = localStorage.getItem(MENU_CACHE_PREFIX + branchSlug);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KioskMenuPayload;
    return { ...parsed, source: 'cache' };
  } catch {
    return null;
  }
}

function buildMockMenuPayload(branchSlug: string): KioskMenuPayload {
  const matched =
    DEMO_BRANCHES.find((b) => b.slug === branchSlug) ?? DEMO_BRANCHES[0];

  const unavailableItemIds = DEMO_BRANCH_ITEM_STATUS.filter(
    (s) => s.branch_id === matched.id && !s.is_available
  ).map((s) => s.item_id);

  return {
    brand: DEMO_BRAND,
    branch: matched,
    allBranches: DEMO_BRANCHES,
    categories: DEMO_CATEGORIES,
    menuItems: DEMO_MENU_ITEMS,
    unavailableItemIds,
    source: 'mock',
    cachedAt: new Date().toISOString(),
  };
}

export async function loadKioskMenu(branchSlug: string): Promise<KioskMenuPayload> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  if (!isSupabaseConfigured || !supabase) {
    const mock = buildMockMenuPayload(branchSlug);
    saveMenuCache(branchSlug, mock);
    return mock;
  }

  if (!isOnline) {
    const cached = readMenuCache(branchSlug);
    if (cached) return cached;
    return buildMockMenuPayload(branchSlug);
  }

  try {
    const { data: branchData, error: branchErr } = await supabase
      .from('public_branches')
      .select('*')
      .eq('slug', branchSlug)
      .eq('is_active', true)
      .maybeSingle();

    if (branchErr || !branchData) {
      throw new Error(branchErr?.message || `Branch "${branchSlug}" not found`);
    }

    const branch = branchData as Branch;

    const [brandRes, allBranchesRes, catRes, itemRes, statusRes] = await Promise.all([
      supabase.from('brands').select('*').eq('id', branch.brand_id).single(),
      supabase
        .from('public_branches')
        .select('*')
        .eq('brand_id', branch.brand_id)
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('categories')
        .select('*')
        .eq('brand_id', branch.brand_id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('menu_items')
        .select('*')
        .eq('brand_id', branch.brand_id)
        .eq('is_active', true)
        .order('name_en', { ascending: true }),
      supabase
        .from('branch_item_status')
        .select('*')
        .eq('branch_id', branch.id),
    ]);

    if (brandRes.error || catRes.error || itemRes.error) {
      throw new Error('Failed to fetch menu catalog from Supabase');
    }

    const statusRows = (statusRes.data ?? []) as Array<{
      item_id: string;
      is_available: boolean;
      offer_price?: number | string | null;
      offer_label?: string | null;
    }>;

    const statusMap = new Map(statusRows.map((row) => [row.item_id, row]));

    const payload: KioskMenuPayload = {
      brand: brandRes.data as Brand,
      branch,
      allBranches: (allBranchesRes.data ?? [branch]) as Branch[],
      categories: (catRes.data ?? []) as Category[],
      menuItems: (itemRes.data ?? []).map((raw) => {
        const base = raw as MenuItem;
        const basePrice = Number(base.price);
        const st = statusMap.get(base.id);
        const offerPrice =
          st?.offer_price != null && Number(st.offer_price) >= 0 && Number(st.offer_price) < basePrice
            ? Number(st.offer_price)
            : null;
        return {
          ...base,
          price: offerPrice ?? basePrice,
          original_price: offerPrice !== null ? basePrice : undefined,
          offer_label: offerPrice !== null ? st?.offer_label || 'OFFER' : null,
        };
      }),
      unavailableItemIds: statusRows
        .filter((row) => row.is_available === false)
        .map((row) => row.item_id),
      source: 'supabase',
      cachedAt: new Date().toISOString(),
    };

    saveMenuCache(branchSlug, payload);
    return payload;
  } catch (err) {
    console.warn('Falling back to cached/mock kiosk menu:', err);
    return readMenuCache(branchSlug) ?? buildMockMenuPayload(branchSlug);
  }
}

export interface SubmitOrderParams {
  brand: Brand;
  branch: Branch;
  orderType: OrderType;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  cartItems: CartItem[];
  idempotencyKey: string;
  isOffline: boolean;
}

export interface SubmitOrderResult {
  orderWithItems: OrderWithItems;
  queuedOffline: boolean;
  source: 'supabase' | 'local';
}

function buildLocalOrderWithItems(params: SubmitOrderParams, tokenNumber: number): OrderWithItems {
  const now = new Date().toISOString();
  const orderId = generateUuid();
  const subtotal = params.cartItems.reduce(
    (sum, ci) => sum + Number(ci.item.price) * ci.quantity,
    0
  );

  const order: Order = {
    id: orderId,
    brand_id: params.brand.id,
    branch_id: params.branch.id,
    token_number: tokenNumber,
    token_date: now.slice(0, 10),
    order_type: params.orderType,
    payment_method: params.paymentMethod,
    payment_status: params.paymentStatus,
    status: 'new',
    subtotal,
    tax_amount: 0,
    total_amount: subtotal,
    idempotency_key: params.idempotencyKey,
    razorpay_qr_id: params.paymentMethod === 'upi' ? `demo_qr_${tokenNumber}` : null,
    razorpay_payment_id:
      params.paymentMethod === 'upi' && params.paymentStatus === 'paid'
        ? `demo_pay_${Date.now()}`
        : null,
    notes: params.isOffline ? 'Queued offline on kiosk' : null,
    created_at: now,
    updated_at: now,
  };

  const items: OrderItem[] = params.cartItems.map((ci) => ({
    id: generateUuid(),
    order_id: orderId,
    menu_item_id: ci.item.id,
    item_name_en: ci.item.name_en,
    item_name_ml: ci.item.name_ml,
    unit_price: Number(ci.item.price),
    quantity: ci.quantity,
    line_total: Number(ci.item.price) * ci.quantity,
  }));

  return { order, items };
}

export async function submitKioskOrder(params: SubmitOrderParams): Promise<SubmitOrderResult> {
  const cartStore = useCartStore.getState();

  const shouldUseLocal = params.isOffline || !isSupabaseConfigured || !supabase;

  if (!shouldUseLocal && supabase) {
    try {
      const rpcItems = params.cartItems.map((ci) => ({
        menu_item_id: ci.item.id,
        quantity: ci.quantity,
      }));

      const { data, error } = await supabase.rpc('create_order_atomic', {
        p_branch_slug: params.branch.slug,
        p_order_type: params.orderType,
        p_payment_method: params.paymentMethod,
        p_idempotency_key: params.idempotencyKey,
        p_items: rpcItems,
        p_notes: null,
      });

      if (error || !data) {
        throw new Error(error?.message || 'Order creation RPC failed');
      }

      const payload = data as { order: Order; items: OrderItem[] };
      const orderWithItems: OrderWithItems = {
        order: {
          ...payload.order,
          subtotal: Number(payload.order.subtotal),
          tax_amount: Number(payload.order.tax_amount),
          total_amount: Number(payload.order.total_amount),
          payment_status:
            params.paymentMethod === 'upi' && params.paymentStatus === 'paid'
              ? 'paid'
              : payload.order.payment_status,
        },
        items: (payload.items ?? []).map((i) => ({
          ...i,
          unit_price: Number(i.unit_price),
          line_total: Number(i.line_total),
        })),
      };

      cartStore.recordLocalOrder(orderWithItems);
      return { orderWithItems, queuedOffline: false, source: 'supabase' };
    } catch (err) {
      console.warn('Supabase order submission failed, saving locally:', err);
    }
  }

  const tokenNumber = cartStore.allocateLocalToken(params.branch.id);
  const localOrder = buildLocalOrderWithItems(params, tokenNumber);
  cartStore.recordLocalOrder(localOrder);

  if (params.isOffline) {
    cartStore.queueOfflineOrder({
      idempotencyKey: params.idempotencyKey,
      branchSlug: params.branch.slug,
      orderType: params.orderType,
      paymentMethod: 'counter',
      items: params.cartItems.map((ci) => ({
        menu_item_id: ci.item.id,
        quantity: ci.quantity,
      })),
      createdAt: localOrder.order.created_at,
      localTokenNumber: tokenNumber,
    });
  }

  return {
    orderWithItems: localOrder,
    queuedOffline: params.isOffline,
    source: 'local',
  };
}

export async function flushOfflineOrderQueue(): Promise<number> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) return 0;

  const store = useCartStore.getState();
  let synced = 0;

  for (const queued of [...store.pendingOfflineOrders]) {
    try {
      const { error } = await supabase.rpc('create_order_atomic', {
        p_branch_slug: queued.branchSlug,
        p_order_type: queued.orderType,
        p_payment_method: 'counter',
        p_idempotency_key: queued.idempotencyKey,
        p_items: queued.items,
        p_notes: `Synced from offline queue (local token #${queued.localTokenNumber})`,
      });
      if (!error) {
        store.removeQueuedOfflineOrder(queued.idempotencyKey);
        synced += 1;
      }
    } catch {
      // Keep in queue for next retry
    }
  }

  return synced;
}

export async function sendKioskHeartbeat(branchSlug: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) return;
  try {
    await supabase.rpc('record_kiosk_heartbeat', { p_branch_slug: branchSlug });
  } catch {
    // Ignore cleanly before platform_migration.sql is applied
  }
}

export function buildDemoUpiUri(params: {
  branchSlug: string;
  brandName: string;
  amount: number;
  reference: string;
}): string {
  const safeAmount = params.amount.toFixed(2);
  const query = new URLSearchParams({
    pa: `demo-${params.branchSlug}@upi`,
    pn: params.brandName,
    am: safeAmount,
    cu: 'INR',
    tr: params.reference,
    tn: `Kiosk Order ${params.reference.slice(0, 8)}`,
  });
  return `upi://pay?${query.toString()}`;
}

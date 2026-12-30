import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, MenuItem, OrderType, OrderWithItems } from '../types/database';
import { generateUuid } from '../utils/format';

export interface OfflineQueuedOrder {
  idempotencyKey: string;
  branchSlug: string;
  orderType: OrderType;
  paymentMethod: 'counter';
  items: { menu_item_id: string; quantity: number }[];
  createdAt: string;
  localTokenNumber: number;
}

interface CartState {
  branchSlug: string;
  orderType: OrderType;
  items: CartItem[];
  checkoutIdempotencyKey: string | null;
  pendingOfflineOrders: OfflineQueuedOrder[];
  localOrders: OrderWithItems[];
  tokenCounters: Record<string, number>;

  setBranchSlug: (slug: string) => void;
  setOrderType: (orderType: OrderType) => void;
  addItem: (item: MenuItem) => void;
  decrementItem: (itemId: string) => void;
  removeItem: (itemId: string) => void;
  clearCart: () => void;
  syncCartWithMenu: (
    menuItems: MenuItem[],
    unavailableIds: Set<string>
  ) => { removedNames: string[]; priceUpdated: boolean };
  getOrCreateIdempotencyKey: () => string;
  resetIdempotencyKey: () => void;
  allocateLocalToken: (branchId: string) => number;
  recordLocalOrder: (order: OrderWithItems) => void;
  queueOfflineOrder: (order: OfflineQueuedOrder) => void;
  removeQueuedOfflineOrder: (idempotencyKey: string) => void;
}

function getTodayKey(branchId: string): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  return `${branchId}::${dateStr}`;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      branchSlug: '',
      orderType: 'dine_in',
      items: [],
      checkoutIdempotencyKey: null,
      pendingOfflineOrders: [],
      localOrders: [],
      tokenCounters: {},

      setBranchSlug: (slug) =>
        set((state) =>
          state.branchSlug === slug
            ? state
            : {
                branchSlug: slug,
                items: [],
                checkoutIdempotencyKey: null,
              }
        ),

      setOrderType: (orderType) => set({ orderType }),

      addItem: (item) =>
        set((state) => {
          const existing = state.items.find((ci) => ci.item.id === item.id);
          if (existing) {
            return {
              items: state.items.map((ci) =>
                ci.item.id === item.id ? { ...ci, quantity: ci.quantity + 1 } : ci
              ),
              checkoutIdempotencyKey: null,
            };
          }
          return {
            items: [...state.items, { item, quantity: 1 }],
            checkoutIdempotencyKey: null,
          };
        }),

      decrementItem: (itemId) =>
        set((state) => ({
          items: state.items
            .map((ci) =>
              ci.item.id === itemId ? { ...ci, quantity: ci.quantity - 1 } : ci
            )
            .filter((ci) => ci.quantity > 0),
          checkoutIdempotencyKey: null,
        })),

      removeItem: (itemId) =>
        set((state) => ({
          items: state.items.filter((ci) => ci.item.id !== itemId),
          checkoutIdempotencyKey: null,
        })),

      clearCart: () => set({ items: [], checkoutIdempotencyKey: null }),

      syncCartWithMenu: (menuItems, unavailableIds) => {
        const itemMap = new Map(menuItems.map((m) => [m.id, m]));
        const current = get().items;
        if (current.length === 0) {
          return { removedNames: [], priceUpdated: false };
        }

        const removedNames: string[] = [];
        let priceUpdated = false;
        let changed = false;
        const nextItems: CartItem[] = [];

        for (const ci of current) {
          const fresh = itemMap.get(ci.item.id);
          if (!fresh || !fresh.is_active || unavailableIds.has(ci.item.id)) {
            removedNames.push(ci.item.name_en);
            changed = true;
            continue;
          }
          if (
            fresh.price !== ci.item.price ||
            fresh.original_price !== ci.item.original_price ||
            fresh.offer_label !== ci.item.offer_label ||
            fresh.name_en !== ci.item.name_en ||
            fresh.name_ml !== ci.item.name_ml
          ) {
            priceUpdated = true;
            changed = true;
            nextItems.push({ ...ci, item: fresh });
          } else {
            nextItems.push(ci);
          }
        }

        if (changed) {
          set({ items: nextItems, checkoutIdempotencyKey: null });
        }

        return { removedNames, priceUpdated };
      },

      getOrCreateIdempotencyKey: () => {
        const current = get().checkoutIdempotencyKey;
        if (current) return current;
        const fresh = generateUuid();
        set({ checkoutIdempotencyKey: fresh });
        return fresh;
      },

      resetIdempotencyKey: () => set({ checkoutIdempotencyKey: null }),

      allocateLocalToken: (branchId) => {
        const key = getTodayKey(branchId);
        const next = (get().tokenCounters[key] ?? 0) + 1;
        set((state) => ({
          tokenCounters: {
            ...state.tokenCounters,
            [key]: next,
          },
        }));
        return next;
      },

      recordLocalOrder: (order) =>
        set((state) => {
          const exists = state.localOrders.some(
            (o) => o.order.idempotency_key === order.order.idempotency_key
          );
          if (exists) return state;
          return {
            localOrders: [order, ...state.localOrders].slice(0, 100),
          };
        }),

      queueOfflineOrder: (order) =>
        set((state) => {
          const exists = state.pendingOfflineOrders.some(
            (q) => q.idempotencyKey === order.idempotencyKey
          );
          if (exists) return state;
          return {
            pendingOfflineOrders: [...state.pendingOfflineOrders, order],
          };
        }),

      removeQueuedOfflineOrder: (idempotencyKey) =>
        set((state) => ({
          pendingOfflineOrders: state.pendingOfflineOrders.filter(
            (q) => q.idempotencyKey !== idempotencyKey
          ),
        })),
    }),
    {
      name: 'ssok-cart-storage',
      partialize: (state) => ({
        orderType: state.orderType,
        pendingOfflineOrders: state.pendingOfflineOrders,
        localOrders: state.localOrders,
        tokenCounters: state.tokenCounters,
      }),
    }
  )
);

export function selectCartTotal(items: CartItem[]): number {
  return items.reduce((sum, ci) => sum + Number(ci.item.price) * ci.quantity, 0);
}

export function selectCartCount(items: CartItem[]): number {
  return items.reduce((sum, ci) => sum + ci.quantity, 0);
}

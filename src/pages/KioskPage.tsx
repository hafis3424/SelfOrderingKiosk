import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AttractScreen } from '../components/kiosk/AttractScreen';
import { CartDrawer } from '../components/kiosk/CartDrawer';
import { CheckoutModal } from '../components/kiosk/CheckoutModal';
import { ConfirmationScreen } from '../components/kiosk/ConfirmationScreen';
import { KioskSettingsModal } from '../components/kiosk/KioskSettingsModal';
import { MenuBrowser } from '../components/kiosk/MenuBrowser';
import { UpsellModal } from '../components/kiosk/UpsellModal';
import { useKioskLock } from '../hooks/useKioskLock';
import { APP_CONFIG, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  flushOfflineOrderQueue,
  loadKioskMenu,
  sendKioskHeartbeat,
  submitKioskOrder,
  type KioskMenuPayload,
} from '../services/kioskService';
import {
  selectCartCount,
  selectCartTotal,
  useCartStore,
} from '../store/useCartStore';
import { useSettingsStore } from '../store/useSettingsStore';
import type { MenuItem, OrderWithItems } from '../types/database';
import { enterFullscreen } from '../utils/fullscreen';

type KioskStep = 'attract' | 'menu' | 'confirmation';

export function KioskPage() {
  const { branchSlug = APP_CONFIG.defaultBranchSlug } = useParams();
  const navigate = useNavigate();

  const { language, setLanguage, setDefaultBranchSlug, isDevicePaired } =
    useSettingsStore();
  const {
    items: cartItems,
    orderType,
    pendingOfflineOrders,
    setBranchSlug,
    setOrderType,
    addItem,
    decrementItem,
    clearCart,
    syncCartWithMenu,
    getOrCreateIdempotencyKey,
    resetIdempotencyKey,
  } = useCartStore();

  const [menuData, setMenuData] = useState<KioskMenuPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [step, setStep] = useState<KioskStep>('attract');
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isUpsellOpen, setIsUpsellOpen] = useState(false);
  const [activeUpsellSuggestions, setActiveUpsellSuggestions] = useState<MenuItem[]>([]);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator === 'undefined' ? false : !navigator.onLine
  );
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderWithItems: OrderWithItems;
    queuedOffline: boolean;
  } | null>(null);
  const [activeIdempotencyKey, setActiveIdempotencyKey] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [stockNotice, setStockNotice] = useState('');
  const stockNoticeTimerRef = useRef<number | null>(null);
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  const showStockNotice = useCallback((msg: string) => {
    setStockNotice(msg);
    if (stockNoticeTimerRef.current) {
      window.clearTimeout(stockNoticeTimerRef.current);
    }
    stockNoticeTimerRef.current = window.setTimeout(() => {
      setStockNotice('');
    }, 4500);
  }, []);

  const handleLogoTap = useCallback(() => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      setIsSettingsOpen(true);
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 3000);
  }, []);

  // Load branch menu (Supabase -> cache -> mock)
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setBranchSlug(branchSlug);
    setDefaultBranchSlug(branchSlug);
    setSelectedCategoryId('all');
    setStep('attract');
    setConfirmedOrder(null);

    loadKioskMenu(branchSlug)
      .then((payload) => {
        if (!active) return;
        setMenuData(payload);
        document.title = `${payload.brand.name} — ${payload.branch.name} Kiosk`;
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [branchSlug, setBranchSlug, setDefaultBranchSlug]);

  // Listen for online/offline changes and sync queued orders when back online
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      void flushOfflineOrderQueue();
      void sendKioskHeartbeat(branchSlug);
    };
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [branchSlug]);

  // Send lightweight 60-second kiosk uptime heartbeat for /platform monitoring
  useEffect(() => {
    void sendKioskHeartbeat(branchSlug);
    const heartbeat = window.setInterval(() => {
      void sendKioskHeartbeat(branchSlug);
    }, 60_000);
    return () => window.clearInterval(heartbeat);
  }, [branchSlug]);

  // Silent live menu/stock/offer refresh (Realtime + 10s fallback polling + focus sync)
  const refreshMenuSilently = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const fresh = await loadKioskMenu(branchSlug);
      // Never overwrite live Supabase data with mock fallback on a transient blip
      setMenuData((prev) => {
        if (prev?.source === 'supabase' && fresh.source !== 'supabase') {
          return prev;
        }
        return fresh;
      });
      if (fresh.source === 'supabase') {
        const nextUnavailable = new Set(fresh.unavailableItemIds);
        const { removedNames, priceUpdated } = syncCartWithMenu(
          fresh.menuItems,
          nextUnavailable
        );
        if (removedNames.length > 0) {
          showStockNotice(
            `${removedNames.join(', ')} just sold out and was removed from your cart.`
          );
        } else if (priceUpdated) {
          showStockNotice('Cart prices updated with the latest branch offers.');
        }
      }
    } catch {
      // Ignore silent refresh errors on intermittent connections
    }
  }, [branchSlug, syncCartWithMenu, showStockNotice]);

  useEffect(() => {
    if (!menuData?.branch.id || !menuData?.brand.id) return;
    const branchId = menuData.branch.id;
    const brandId = menuData.brand.id;

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshMenuSilently();
      }, 200);
    };

    // 1. Instant Supabase Realtime push (works < 1s once kiosk_realtime_migration.sql is run)
    const channel =
      isSupabaseConfigured && supabase
        ? supabase
            .channel(`kiosk-live-${branchId}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'branch_item_status',
                filter: `branch_id=eq.${branchId}`,
              },
              scheduleRefresh
            )
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'menu_items',
                filter: `brand_id=eq.${brandId}`,
              },
              scheduleRefresh
            )
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'categories',
                filter: `brand_id=eq.${brandId}`,
              },
              scheduleRefresh
            )
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'brands',
                filter: `id=eq.${brandId}`,
              },
              scheduleRefresh
            )
            .subscribe()
        : null;

    // 2. Resilient 10-second fallback polling in case WebSocket drops on café Wi-Fi
    const poll = window.setInterval(() => {
      void refreshMenuSilently();
    }, 10_000);

    // 3. Refresh immediately when window/tab regains focus
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshMenuSilently();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      window.clearInterval(poll);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [menuData?.branch.id, menuData?.brand.id, refreshMenuSilently]);

  const unavailableSet = useMemo(
    () => new Set(menuData?.unavailableItemIds ?? []),
    [menuData]
  );

  const cartItemIds = useMemo(
    () => new Set(cartItems.map((ci) => ci.item.id)),
    [cartItems]
  );

  const cartCount = useMemo(() => selectCartCount(cartItems), [cartItems]);
  const cartTotal = useMemo(() => selectCartTotal(cartItems), [cartItems]);

  // Smart Upsell suggestions: if cart has a non-combo item with upsell links not yet in cart
  const upsellSuggestions = useMemo<MenuItem[]>(() => {
    if (!menuData) return [];

    const hasCombo = cartItems.some((ci) => ci.item.is_combo);
    if (hasCombo) return [];

    const suggestedIds = new Set<string>();
    for (const ci of cartItems) {
      if (ci.item.is_combo) continue;
      for (const upsellId of ci.item.upsell_item_ids ?? []) {
        if (!cartItemIds.has(upsellId) && !unavailableSet.has(upsellId)) {
          suggestedIds.add(upsellId);
        }
      }
    }

    return menuData.menuItems
      .filter((item) => suggestedIds.has(item.id) && item.is_active)
      .slice(0, 4);
  }, [menuData, cartItems, cartItemIds, unavailableSet]);

  const handleProceedToPay = () => {
    if (cartItems.length === 0) return;
    setIsCartOpen(false);
    const key = getOrCreateIdempotencyKey();
    setActiveIdempotencyKey(key);

    if (upsellSuggestions.length > 0) {
      setActiveUpsellSuggestions(upsellSuggestions);
      setIsUpsellOpen(true);
    } else {
      setIsCheckoutOpen(true);
    }
  };

  const handleContinueFromUpsell = () => {
    setIsUpsellOpen(false);
    setActiveUpsellSuggestions([]);
    setIsCheckoutOpen(true);
  };

  const placeOrder = useCallback(
    async (paymentMethod: 'upi' | 'counter', paymentStatus: 'pending' | 'paid') => {
      if (!menuData || cartItems.length === 0 || isSubmitting) return;
      setIsSubmitting(true);
      try {
        const key = activeIdempotencyKey || getOrCreateIdempotencyKey();
        const result = await submitKioskOrder({
          brand: menuData.brand,
          branch: menuData.branch,
          orderType,
          paymentMethod,
          paymentStatus,
          cartItems,
          idempotencyKey: key,
          isOffline,
        });

        setConfirmedOrder({
          orderWithItems: result.orderWithItems,
          queuedOffline: result.queuedOffline,
        });
        setIsCheckoutOpen(false);
        setIsUpsellOpen(false);
        setIsCartOpen(false);
        clearCart();
        resetIdempotencyKey();
        setStep('confirmation');
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      menuData,
      cartItems,
      isSubmitting,
      activeIdempotencyKey,
      getOrCreateIdempotencyKey,
      orderType,
      isOffline,
      clearCart,
      resetIdempotencyKey,
    ]
  );

  const handleStartNewOrder = useCallback(() => {
    clearCart();
    resetIdempotencyKey();
    setConfirmedOrder(null);
    setIsCartOpen(false);
    setIsUpsellOpen(false);
    setIsCheckoutOpen(false);
    setSelectedCategoryId('all');
    // Return straight to the menu items screen (with empty cart).
    // The initial welcome/attract screen is only shown on first kiosk boot.
    setStep('menu');
  }, [clearCart, resetIdempotencyKey]);

  const handleSwitchBranch = (newSlug: string) => {
    if (newSlug === branchSlug) return;
    navigate(`/kiosk/${newSlug}`);
  };

  // Back-button trap + context menu lock + 90s idle timeout on abandoned menu sessions
  const handleBackAttempt = useCallback(() => {
    if (isSettingsOpen) {
      setIsSettingsOpen(false);
      return;
    }
    if (isCheckoutOpen) {
      setIsCheckoutOpen(false);
      return;
    }
    if (isUpsellOpen) {
      setIsUpsellOpen(false);
      setActiveUpsellSuggestions([]);
      return;
    }
    if (isCartOpen) {
      setIsCartOpen(false);
      return;
    }
    if (step === 'menu') {
      setStep('attract');
    }
    // When on 'attract' or 'confirmation', intentionally stay inside the kiosk!
  }, [isSettingsOpen, isCheckoutOpen, isUpsellOpen, isCartOpen, step]);

  useKioskLock({
    enabled: true,
    onBackAttempt: handleBackAttempt,
    idleTimeoutMs: 90_000,
    idleEnabled: step === 'menu' && !isSettingsOpen && !isSubmitting,
    onIdleTimeout: handleStartNewOrder,
  });

  const handleStartOrderClick = useCallback(() => {
    if (isDevicePaired) {
      void enterFullscreen();
    }
    setStep('menu');
  }, [isDevicePaired]);

  if (isLoading || !menuData) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50">
        <Loader2 className="h-10 w-10 animate-spin text-rose-600" />
        <p className="mt-3 text-sm font-semibold text-slate-600">Loading kiosk menu...</p>
      </div>
    );
  }

  // Graceful pause screen if SaaS owner suspended this tenant's subscription
  if (menuData.brand.subscription_status === 'suspended') {
    return (
      <>
        <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-900 px-6 text-center text-white">
          <button
            type="button"
            onClick={handleLogoTap}
            className="text-2xl font-extrabold tracking-tight text-white"
          >
            {menuData.brand.name}
          </button>
          <p className="mt-2 text-sm text-slate-400">{menuData.branch.name}</p>
          <div className="mt-6 max-w-md rounded-2xl border border-amber-400/30 bg-amber-500/10 p-5 text-sm text-amber-200">
            Self-ordering is temporarily paused at this outlet. Please place your order at the
            counter.
          </div>
        </main>
        <KioskSettingsModal
          isOpen={isSettingsOpen}
          brand={menuData.brand}
          branch={menuData.branch}
          allBranches={menuData.allBranches}
          onSwitchBranch={handleSwitchBranch}
          onClose={() => setIsSettingsOpen(false)}
        />
      </>
    );
  }

  if (step === 'confirmation' && confirmedOrder) {
    return (
      <ConfirmationScreen
        brand={menuData.brand}
        branch={menuData.branch}
        orderWithItems={confirmedOrder.orderWithItems}
        queuedOffline={confirmedOrder.queuedOffline}
        language={language}
        onStartNewOrder={handleStartNewOrder}
      />
    );
  }

  if (step === 'attract') {
    return (
      <>
        <AttractScreen
          brand={menuData.brand}
          branch={menuData.branch}
          allBranches={menuData.allBranches}
          language={language}
          orderType={orderType}
          isOffline={isOffline}
          isLocked={isDevicePaired}
          onLanguageChange={setLanguage}
          onOrderTypeChange={setOrderType}
          onStartOrder={handleStartOrderClick}
          onSwitchBranch={handleSwitchBranch}
          onLogoTap={handleLogoTap}
        />
        <KioskSettingsModal
          isOpen={isSettingsOpen}
          brand={menuData.brand}
          branch={menuData.branch}
          allBranches={menuData.allBranches}
          onSwitchBranch={handleSwitchBranch}
          onClose={() => setIsSettingsOpen(false)}
        />
      </>
    );
  }

  return (
    <>
      <MenuBrowser
        brand={menuData.brand}
        branch={menuData.branch}
        categories={menuData.categories}
        menuItems={menuData.menuItems}
        unavailableItemIds={unavailableSet}
        selectedCategoryId={selectedCategoryId}
        cartItems={cartItems}
        cartCount={cartCount}
        cartTotal={cartTotal}
        language={language}
        orderType={orderType}
        isOffline={isOffline}
        queuedCount={pendingOfflineOrders.length}
        onSelectCategory={setSelectedCategoryId}
        onLanguageChange={setLanguage}
        onOrderTypeChange={setOrderType}
        onAddItem={addItem}
        onDecrementItem={decrementItem}
        onOpenCart={() => setIsCartOpen(true)}
        onBackHome={() => setStep('attract')}
        onLogoTap={handleLogoTap}
      />

      <CartDrawer
        isOpen={isCartOpen}
        items={cartItems}
        total={cartTotal}
        language={language}
        orderType={orderType}
        onClose={() => setIsCartOpen(false)}
        onAddItem={addItem}
        onDecrementItem={decrementItem}
        onClearCart={clearCart}
        onProceedToPay={handleProceedToPay}
      />

      <UpsellModal
        isOpen={isUpsellOpen}
        suggestions={activeUpsellSuggestions}
        addedItemIds={cartItemIds}
        language={language}
        onAddSuggestion={addItem}
        onContinue={handleContinueFromUpsell}
        onClose={() => {
          setIsUpsellOpen(false);
          setActiveUpsellSuggestions([]);
        }}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        brand={menuData.brand}
        branch={menuData.branch}
        total={cartTotal}
        language={language}
        isOffline={isOffline}
        isSubmitting={isSubmitting}
        idempotencyKey={activeIdempotencyKey || 'pending'}
        onPayCounter={() => void placeOrder('counter', 'pending')}
        onPayUpiConfirmed={() => void placeOrder('upi', 'paid')}
        onClose={() => setIsCheckoutOpen(false)}
      />

      <KioskSettingsModal
        isOpen={isSettingsOpen}
        brand={menuData.brand}
        branch={menuData.branch}
        allBranches={menuData.allBranches}
        onSwitchBranch={handleSwitchBranch}
        onClose={() => setIsSettingsOpen(false)}
      />

      {stockNotice && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed left-1/2 top-20 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-center text-xs font-bold text-white shadow-xl"
        >
          {stockNotice}
        </div>
      )}
    </>
  );
}

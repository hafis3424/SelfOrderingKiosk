import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Bell,
  BellOff,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Home,
  Lock,
  LogOut,
  RefreshCw,
  ShoppingBag,
  UtensilsCrossed,
  Volume2,
  XCircle,
} from 'lucide-react';
import { APP_CONFIG, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  fetchKitchenOrders,
  loadPublicDirectory,
  updateKitchenOrderStatus,
  verifyBranchPin,
} from '../services/kitchenService';
import { useSettingsStore } from '../store/useSettingsStore';
import type { Branch, Brand, OrderStatus, OrderWithItems } from '../types/database';
import { formatToken, localize } from '../utils/format';
import { playOrderChime } from '../utils/sound';

const POLL_INTERVAL_MS = 4000;

function formatElapsed(isoDate: string, nowMs: number): { text: string; minutes: number } {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoDate).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    minutes: mins,
  };
}

export function KitchenPage() {
  const { branchSlug = APP_CONFIG.defaultBranchSlug } = useParams();
  const navigate = useNavigate();
  const { language, setLanguage, isDevicePaired, unpairDevice } = useSettingsStore();

  const [brands, setBrands] = useState<Brand[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [unlockedPin, setUnlockedPin] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(`kds-pin::${branchSlug}`);
    } catch {
      return null;
    }
  });

  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [source, setSource] = useState<'supabase' | 'local'>('local');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const seenOrderIdsRef = useRef<Set<string> | null>(null);

  // Sync unlocked PIN when branch changes
  useEffect(() => {
    seenOrderIdsRef.current = null;
    try {
      setUnlockedPin(sessionStorage.getItem(`kds-pin::${branchSlug}`));
    } catch {
      setUnlockedPin(null);
    }
  }, [branchSlug]);

  useEffect(() => {
    void loadPublicDirectory().then((dir) => {
      setBrands(dir.brands);
      setBranches(dir.branches);
    });
  }, []);

  const currentBranch = useMemo(
    () =>
      branches.find((b) => b.slug === branchSlug) ?? {
        id: branchSlug,
        brand_id: '',
        name: branchSlug,
        slug: branchSlug,
        address: null,
        is_active: true,
        created_at: '',
      },
    [branches, branchSlug]
  );

  const currentBrand = useMemo(
    () => brands.find((b) => b.id === currentBranch.brand_id) ?? null,
    [brands, currentBranch.brand_id]
  );

  useEffect(() => {
    document.title = currentBrand
      ? `${currentBrand.name} — ${currentBranch.name} Kitchen`
      : `${currentBranch.name} — Kitchen Display`;
  }, [currentBrand, currentBranch.name]);

  // Tick elapsed timer every second
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!unlockedPin || !currentBranch.id) return;
    const result = await fetchKitchenOrders(branchSlug, currentBranch.id, unlockedPin);
    setSource(result.source);

    const nextIds = new Set(result.orders.map((o) => o.order.id));
    if (seenOrderIdsRef.current !== null && soundEnabled) {
      const hasNewOrder = result.orders.some(
        (o) => !seenOrderIdsRef.current!.has(o.order.id) && o.order.status === 'new'
      );
      if (hasNewOrder) {
        playOrderChime();
      }
    }
    seenOrderIdsRef.current = nextIds;
    setOrders(result.orders);
  }, [unlockedPin, branchSlug, currentBranch.id, soundEnabled]);

  // Initial load + polling + Supabase Realtime trigger
  useEffect(() => {
    if (!unlockedPin) return;
    void refreshOrders();

    const interval = window.setInterval(() => {
      void refreshOrders();
    }, POLL_INTERVAL_MS);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isSupabaseConfigured && supabase) {
      channel = supabase
        .channel(`kitchen-orders-${currentBranch.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `branch_id=eq.${currentBranch.id}`,
          },
          () => {
            void refreshOrders();
          }
        )
        .subscribe();
    }

    return () => {
      window.clearInterval(interval);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [unlockedPin, currentBranch.id, refreshOrders]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setIsVerifying(true);
    setPinError('');
    try {
      const ok = await verifyBranchPin(branchSlug, pinInput.trim());
      if (!ok) {
        setPinError('Invalid PIN. Check the branch PIN inside Brand HQ.');
        return;
      }
      try {
        sessionStorage.setItem(`kds-pin::${branchSlug}`, pinInput.trim());
      } catch {
        // ignore storage restrictions
      }
      setUnlockedPin(pinInput.trim());
      setPinInput('');
      playOrderChime();
    } finally {
      setIsVerifying(false);
    }
  };

  const handleLock = () => {
    try {
      sessionStorage.removeItem(`kds-pin::${branchSlug}`);
    } catch {
      // ignore
    }
    setUnlockedPin(null);
    setOrders([]);
  };

  const handleExitKitchen = () => {
    const confirmed = !isDevicePaired
      ? true
      : window.confirm(
          `Exit Kitchen Display and unpair this device from "${currentBranch.name}"?`
        );
    if (!confirmed) return;
    try {
      sessionStorage.removeItem(`kds-pin::${branchSlug}`);
    } catch {
      // ignore
    }
    if (isDevicePaired) {
      unpairDevice();
    }
    navigate('/', { replace: true });
  };

  const handleUnpairFromLockScreen = async () => {
    if (!isDevicePaired) {
      navigate('/', { replace: true });
      return;
    }
    if (!pinInput.trim()) {
      setPinError('Enter the Branch PIN first to unpair and exit.');
      return;
    }
    setIsVerifying(true);
    setPinError('');
    try {
      const ok = await verifyBranchPin(branchSlug, pinInput.trim());
      if (!ok) {
        setPinError('Invalid PIN. Cannot exit without the Branch PIN.');
        return;
      }
      try {
        sessionStorage.removeItem(`kds-pin::${branchSlug}`);
      } catch {
        // ignore
      }
      unpairDevice();
      navigate('/', { replace: true });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    if (!unlockedPin) return;
    setUpdatingOrderId(orderId);
    try {
      await updateKitchenOrderStatus(branchSlug, unlockedPin, orderId, nextStatus);
      await refreshOrders();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const lanes = useMemo(() => {
    const newOrders = orders.filter((o) => o.order.status === 'new');
    const preparing = orders.filter((o) => o.order.status === 'preparing');
    const ready = orders.filter((o) => o.order.status === 'ready');
    return { newOrders, preparing, ready };
  }, [orders]);

  // PIN Lock Screen (unified light theme — strictly locked to current branch only!)
  if (!unlockedPin) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-7 shadow-xl">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-sm">
              <ChefHat className="h-6 w-6" />
            </div>
            {!isDevicePaired ? (
              <Link
                to="/"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                <Home className="h-3.5 w-3.5" />
                Home
              </Link>
            ) : (
              <button
                type="button"
                disabled={isVerifying}
                onClick={() => void handleUnpairFromLockScreen()}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Exit
              </button>
            )}
          </div>

          <h1 className="mt-5 text-2xl font-extrabold text-slate-900">Kitchen Display (KDS)</h1>
          <p className="mt-1 text-sm text-slate-500">
            {currentBrand ? `${currentBrand.name} • ` : ''}
            <span className="font-bold text-slate-900">{currentBranch.name}</span>
          </p>

          <form onSubmit={(e) => void handleUnlock(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="kitchen-pin-input"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500"
              >
                Enter Branch PIN
              </label>
              <input
                id="kitchen-pin-input"
                name="kitchen-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={8}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3.5 text-center font-mono text-2xl font-extrabold tracking-[0.4em] text-slate-900 outline-none focus:border-rose-500"
              />
              {pinError && <p className="mt-2 text-xs font-semibold text-rose-600">{pinError}</p>}
            </div>

            <button
              type="submit"
              disabled={isVerifying || !pinInput.trim()}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {isVerifying ? 'Checking PIN...' : 'Unlock Kitchen Screen'}
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] text-slate-500">
            {isDevicePaired
              ? 'To exit and unpair this terminal, enter the Branch PIN and tap Exit.'
              : 'Ask your Brand HQ manager if you need this branch’s PIN.'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-slate-50 text-slate-900">
      {/* Top Bar (unified light theme — paired branch only, zero cross-branch switcher!) */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-sm"
              style={{ backgroundColor: currentBrand?.primary_color || '#E11D48' }}
            >
              {currentBrand?.logo_url ? (
                <img
                  src={currentBrand.logo_url}
                  alt={currentBrand.name}
                  className="h-full w-full bg-white object-cover"
                />
              ) : (
                <ChefHat className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-slate-900">
                  {currentBranch.name} — Kitchen
                </h1>
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    source === 'supabase'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {source === 'supabase' ? 'LIVE SYNC' : 'LOCAL MODE'}
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500">
                {currentBrand && (
                  <span className="font-semibold text-slate-600">{currentBrand.name} •</span>
                )}
                <span className="whitespace-nowrap">Active: {orders.length}</span>
                <span className="whitespace-nowrap">New: {lanes.newOrders.length}</span>
                <span className="whitespace-nowrap">Preparing: {lanes.preparing.length}</span>
                <span className="whitespace-nowrap">Ready: {lanes.ready.length}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language toggle */}
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'ml' : 'en')}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              {language === 'en' ? 'EN / മലയാളം' : 'മലയാളം / EN'}
            </button>

            {/* Sound toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playOrderChime();
              }}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                soundEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
              }`}
            >
              {soundEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              {soundEnabled ? 'Sound On' : 'Muted'}
            </button>

            <button
              type="button"
              onClick={() => playOrderChime()}
              title="Test alert chime"
              aria-label="Test alert chime"
              className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            >
              <Volume2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void refreshOrders()}
              title="Refresh orders"
              aria-label="Refresh orders"
              className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleLock}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock
            </button>

            <button
              type="button"
              onClick={handleExitKitchen}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit
            </button>
          </div>
        </div>
      </header>

      {/* 3-Lane Live Board — stacks on phone/portrait, 2-col on tablet, 3-col on desktop/POS */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-3 sm:p-4 md:grid-cols-2 lg:grid-cols-3">
        {[
          {
            title: 'New Orders',
            count: lanes.newOrders.length,
            headerClass: 'border-rose-200 bg-rose-50 text-rose-700',
            badgeClass: 'bg-rose-600 text-white',
            dot: 'bg-rose-600',
            entries: lanes.newOrders,
          },
          {
            title: 'Preparing',
            count: lanes.preparing.length,
            headerClass: 'border-sky-200 bg-sky-50 text-sky-700',
            badgeClass: 'bg-sky-600 text-white',
            dot: 'bg-sky-600',
            entries: lanes.preparing,
          },
          {
            title: 'Ready for Pickup',
            count: lanes.ready.length,
            headerClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
            badgeClass: 'bg-emerald-600 text-white',
            dot: 'bg-emerald-600',
            spanClass: 'md:col-span-2 lg:col-span-1',
            entries: lanes.ready,
          },
        ].map((lane) => (
          <section
            key={lane.title}
            className={`flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs ${
              'spanClass' in lane ? lane.spanClass : ''
            }`}
          >
            <div
              className={`flex items-center justify-between rounded-t-2xl border-b px-4 py-3 ${lane.headerClass}`}
            >
              <div className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide">
                <span className={`h-2.5 w-2.5 rounded-full ${lane.dot}`} />
                {lane.title}
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${lane.badgeClass}`}>
                {lane.count}
              </span>
            </div>

            <div className="flex-1 space-y-3 bg-slate-50/60 p-3">
              {lane.entries.length === 0 ? (
                <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-400">
                  No tickets here
                </div>
              ) : (
                lane.entries.map(({ order, items }) => {
                  const elapsed = formatElapsed(order.created_at, nowMs);
                  const isBusy = updatingOrderId === order.id;
                  const timerColor =
                    elapsed.minutes >= 10
                      ? 'bg-rose-100 text-rose-700'
                      : elapsed.minutes >= 5
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700';

                  const cardBorder =
                    order.status === 'new'
                      ? 'border-rose-300'
                      : order.status === 'preparing'
                        ? 'border-sky-300'
                        : 'border-emerald-300';

                  return (
                    <article
                      key={order.id}
                      className={`rounded-2xl border-2 bg-white p-4 shadow-xs ${cardBorder}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-3xl font-extrabold tracking-tight text-slate-900">
                            {formatToken(order.token_number)}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                              {order.order_type === 'dine_in' ? (
                                <UtensilsCrossed className="h-3 w-3" />
                              ) : (
                                <ShoppingBag className="h-3 w-3" />
                              )}
                              {order.order_type === 'dine_in' ? 'Dine-In' : 'Takeaway'}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                                order.payment_status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : order.payment_method === 'upi'
                                    ? 'bg-sky-100 text-sky-700'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {order.payment_status === 'paid'
                                ? 'PAID'
                                : order.payment_method === 'upi'
                                  ? 'UPI PENDING'
                                  : 'UNPAID'}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-extrabold ${timerColor}`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {elapsed.text}
                        </div>
                      </div>

                      <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                        {items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="font-bold text-slate-900">
                              <span className="mr-2 inline-flex h-6 min-w-[24px] items-center justify-center rounded-md bg-rose-50 px-1.5 text-xs font-extrabold text-rose-700">
                                {item.quantity}×
                              </span>
                              {localize(language, item.item_name_en, item.item_name_ml)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {order.notes && (
                        <p className="mt-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                          {order.notes}
                        </p>
                      )}

                      <div className="mt-4 flex gap-2">
                        {order.status === 'new' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusChange(order.id, 'preparing')}
                            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-extrabold text-white transition hover:bg-sky-700 disabled:opacity-50"
                          >
                            <Flame className="h-4 w-4" />
                            Start Preparing
                          </button>
                        )}
                        {order.status === 'preparing' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusChange(order.id, 'ready')}
                            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Mark Ready
                          </button>
                        )}
                        {order.status === 'ready' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusChange(order.id, 'completed')}
                            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-extrabold text-white transition hover:bg-slate-800 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Complete
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Cancel ticket"
                          aria-label="Cancel ticket"
                          onClick={() => void handleStatusChange(order.id, 'cancelled')}
                          className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                        >
                          <XCircle className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}

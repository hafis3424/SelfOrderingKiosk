import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  MoreVertical,
  ShieldCheck,
  Store,
  Tag,
  ToggleLeft,
  ToggleRight,
  Building2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  getCurrentAuthAndProfile,
  loadBranchHQData,
  upsertBranchItemStatus,
  type AdminBranchRecord,
} from '../services/adminService';
import { generateStrongPassword, resetStaffPassword } from '../services/staffService';
import type {
  BranchItemStatus,
  Brand,
  Category,
  MenuItem,
  OrderWithItems,
  Profile,
} from '../types/database';
import { formatCurrency } from '../utils/format';

interface BranchSnapshot {
  brand: Brand;
  branch: AdminBranchRecord;
  availableBranches: AdminBranchRecord[];
  categories: Category[];
  menuItems: MenuItem[];
  branchStatuses: BranchItemStatus[];
  todayOrders: OrderWithItems[];
  branchManagers: Profile[];
}

export function BranchHQPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestedBranchId = searchParams.get('branchId');

  const [profile, setProfile] = useState<Profile | null>(null);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [data, setData] = useState<BranchSnapshot | null>(null);
  const [pickerBranches, setPickerBranches] = useState<Array<{
    id: string;
    name: string;
    slug: string;
    brand_id: string;
    brand_name: string;
  }> | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Offer editor modal
  const [offerItem, setOfferItem] = useState<MenuItem | null>(null);
  const [offerPriceInput, setOfferPriceInput] = useState('');
  const [offerLabelInput, setOfferLabelInput] = useState('');
  const [isSavingOffer, setIsSavingOffer] = useState(false);

  // Header three-dot settings modal
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  };

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    setPickerBranches(null);
    try {
      const lookup = await getCurrentAuthAndProfile();
      if (!lookup.authUser) {
        const nextUrl = requestedBranchId
          ? `/branch-hq?branchId=${requestedBranchId}`
          : '/branch-hq';
        navigate(`/branch-hq/login?next=${encodeURIComponent(nextUrl)}`, { replace: true });
        return;
      }
      if (!lookup.profile) {
        setAuthUser(lookup.authUser);
        setProfile(null);
        setErrorMsg('Your account does not have an assigned role yet. Ask the owner to assign your role.');
        return;
      }

      setAuthUser(lookup.authUser);
      setProfile(lookup.profile);

      // Never silently auto-open a random branch for platform_admin (or multi-branch super_admin)
      if (!requestedBranchId && lookup.profile.role !== 'branch_manager' && supabase) {
        let brQ = supabase
          .from('branches')
          .select('id, name, slug, brand_id')
          .is('deleted_at', null)
          .order('name', { ascending: true });
        let brandQ = supabase
          .from('brands')
          .select('id, name')
          .is('deleted_at', null);

        if (lookup.profile.role === 'super_admin' && lookup.profile.brand_id) {
          brQ = brQ.eq('brand_id', lookup.profile.brand_id);
          brandQ = brandQ.eq('id', lookup.profile.brand_id);
        }

        const [brRes, bRes] = await Promise.all([brQ, brandQ]);
        const branchesList = (brRes.data ?? []) as Array<{
          id: string;
          name: string;
          slug: string;
          brand_id: string;
        }>;
        const brandMap = new Map(
          ((bRes.data ?? []) as Array<{ id: string; name: string }>).map((b) => [b.id, b.name])
        );

        if (lookup.profile.role === 'platform_admin' || branchesList.length > 1) {
          setData(null);
          setPickerBranches(
            branchesList.map((b) => ({
              ...b,
              brand_name: brandMap.get(b.brand_id) ?? 'Brand',
            }))
          );
          document.title = 'Select Branch HQ — Self-Ordering Kiosk SaaS';
          return;
        }
      }

      const snapshot = await loadBranchHQData({
        profile: lookup.profile,
        requestedBranchId,
      });
      setData(snapshot);
      document.title = `${snapshot.branch.name} — Branch HQ`;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Branch HQ');
    } finally {
      setIsLoading(false);
    }
  }, [navigate, requestedBranchId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Event-driven Supabase Realtime sync — refreshes silently ONLY when data actually changes (no polling!)
  const refreshSilentlyRef = useRef<() => Promise<void>>(async () => {});
  refreshSilentlyRef.current = async () => {
    if (!profile || !data?.branch.id) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const snapshot = await loadBranchHQData({
        profile,
        requestedBranchId: data.branch.id,
      });
      setData(snapshot);
    } catch {
      // Keep current snapshot on transient network blips
    }
  };

  useEffect(() => {
    if (!profile || !data?.branch.id || !data?.brand.id || !supabase) return;
    const branchId = data.branch.id;
    const brandId = data.brand.id;

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshSilentlyRef.current();
      }, 250);
    };

    const channel = supabase
      .channel(`branch-hq-live-${branchId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `branch_id=eq.${branchId}` },
        scheduleRefresh
      )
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
        { event: '*', schema: 'public', table: 'menu_items', filter: `brand_id=eq.${brandId}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories', filter: `brand_id=eq.${brandId}` },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      void supabase?.removeChannel(channel);
    };
  }, [profile, data?.branch.id, data?.brand.id]);

  const statusMap = useMemo(() => {
    const m = new Map<string, BranchItemStatus>();
    for (const st of data?.branchStatuses ?? []) {
      m.set(st.item_id, st);
    }
    return m;
  }, [data]);

  const todayStats = useMemo(() => {
    const valid = (data?.todayOrders ?? []).filter((o) => o.order.status !== 'cancelled');
    const paid = valid.filter((o) => o.order.payment_status === 'paid');
    const pending = valid.filter((o) => o.order.payment_status === 'pending');
    return {
      orders: valid.length,
      revenue: valid.reduce((s, o) => s + Number(o.order.total_amount), 0),
      paidCount: paid.length,
      pendingCount: pending.length,
    };
  }, [data]);

  const handleToggleStock = async (item: MenuItem) => {
    if (!data) return;
    const current = statusMap.get(item.id);
    const nextAvailable = current ? !current.is_available : false;

    setData((prev) => {
      if (!prev) return prev;
      const others = prev.branchStatuses.filter((s) => s.item_id !== item.id);
      return {
        ...prev,
        branchStatuses: [
          ...others,
          {
            branch_id: prev.branch.id,
            item_id: item.id,
            is_available: nextAvailable,
            offer_price: current?.offer_price ?? null,
            offer_label: current?.offer_label ?? null,
            updated_at: new Date().toISOString(),
          },
        ],
      };
    });

    try {
      await upsertBranchItemStatus({
        branchId: data.branch.id,
        itemId: item.id,
        isAvailable: nextAvailable,
      });
      showToast(nextAvailable ? `${item.name_en}: Available` : `${item.name_en}: Sold Out`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update stock');
      void refresh();
    }
  };

  const openOfferEditor = (item: MenuItem) => {
    const st = statusMap.get(item.id);
    setOfferItem(item);
    setOfferPriceInput(st?.offer_price != null ? String(st.offer_price) : '');
    setOfferLabelInput(st?.offer_label ?? '');
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !offerItem) return;
    const current = statusMap.get(offerItem.id);
    const parsedPrice = offerPriceInput.trim() === '' ? null : Number(offerPriceInput);

    if (parsedPrice !== null && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      showToast('Enter a valid offer price');
      return;
    }
    if (parsedPrice !== null && parsedPrice >= offerItem.price) {
      showToast('Offer price must be lower than regular price');
      return;
    }

    setIsSavingOffer(true);
    try {
      await upsertBranchItemStatus({
        branchId: data.branch.id,
        itemId: offerItem.id,
        isAvailable: current?.is_available ?? true,
        offerPrice: parsedPrice,
        offerLabel: parsedPrice !== null ? offerLabelInput.trim() || "Today's Offer" : null,
      });
      showToast(parsedPrice !== null ? 'Branch offer saved!' : 'Offer removed');
      setOfferItem(null);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save offer');
    } finally {
      setIsSavingOffer(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied`);
    } catch {
      showToast('Copy manually');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetId || newPassword.length < 8) return;
    try {
      await resetStaffPassword({ user_id: resetTargetId, password: newPassword });
      showToast('Password updated');
      setResetTargetId(null);
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Password reset failed');
    }
  };

  const handleSignOut = async () => {
    const role = profile?.role;
    if (supabase) await supabase.auth.signOut();
    if (role === 'platform_admin') navigate('/platform/login', { replace: true });
    else if (role === 'super_admin') navigate('/brand-hq/login', { replace: true });
    else navigate('/branch-hq/login', { replace: true });
  };

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-rose-600" />
      </div>
    );
  }

  if (pickerBranches) {
    const grouped = new Map<string, typeof pickerBranches>();
    for (const br of pickerBranches) {
      const list = grouped.get(br.brand_name) ?? [];
      list.push(br);
      grouped.set(br.brand_name, list);
    }
    return (
      <main className="min-h-dvh bg-slate-50 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">Select a Branch HQ</h1>
              <p className="text-sm text-slate-500">
                Choose the specific outlet you want to manage (Sold Out &amp; local offers).
              </p>
            </div>
            <div className="flex gap-2">
              {profile?.role === 'platform_admin' && (
                <Link
                  to="/platform"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                  Platform
                </Link>
              )}
              {profile?.role === 'super_admin' && (
                <Link
                  to="/brand-hq"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Brand HQ
                </Link>
              )}
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          {pickerBranches.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No active branches found. Create a branch inside Brand HQ first.
            </div>
          ) : (
            <div className="space-y-5">
              {Array.from(grouped.entries()).map(([brandName, list]) => (
                <section key={brandName} className="space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    {brandName}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((br) => (
                      <Link
                        key={br.id}
                        to={`/branch-hq?branchId=${br.id}`}
                        className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-rose-300 hover:shadow-md"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                          <Store className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-extrabold text-slate-900">
                            {br.name}
                          </div>
                          <div className="truncate font-mono text-xs text-slate-400">
                            /{br.slug}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  if (errorMsg || !data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-lg">
          <h1 className="text-xl font-extrabold text-slate-900">Branch HQ</h1>
          <p className="mt-2 text-sm text-rose-600">{errorMsg || 'Unable to load branch.'}</p>
          <div className="mt-5 flex justify-center gap-2">
            {profile?.role === 'platform_admin' && (
              <Link
                to="/platform"
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
              >
                Platform Console
              </Link>
            )}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  const canGoBrandHQ = profile?.role === 'super_admin' || profile?.role === 'platform_admin';
  const canGoPlatform = profile?.role === 'platform_admin';

  return (
    <div className="min-h-dvh overflow-x-clip bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-sm"
              style={{ backgroundColor: data.brand.primary_color || '#E11D48' }}
            >
              {data.brand.logo_url ? (
                <img src={data.brand.logo_url} alt={data.brand.name} className="h-full w-full bg-white object-cover" />
              ) : (
                <Store className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-slate-900">
                  {data.branch.name} — Branch HQ
                </h1>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  {data.brand.name}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Sold Out toggles &amp; local branch offers (inherits Brand Menu Template)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canGoBrandHQ && data.availableBranches.length > 1 && (
              <select
                aria-label="Switch branch"
                value={data.branch.id}
                onChange={(e) => navigate(`/branch-hq?branchId=${e.target.value}`)}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 outline-none"
              >
                {data.availableBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            {canGoBrandHQ && (
              <Link
                to={`/brand-hq?brandId=${data.brand.id}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-800 hover:bg-slate-200"
              >
                <Building2 className="h-3.5 w-3.5" />
                Brand HQ
              </Link>
            )}
            {canGoPlatform && (
              <Link
                to="/platform"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                Platform
              </Link>
            )}
            <button
              type="button"
              aria-label="Branch Settings & Login Details"
              onClick={() => setShowSettingsModal(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            >
              <MoreVertical className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Today's Outlet KPIs */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase text-slate-400">Today's Orders</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{todayStats.orders}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase text-slate-400">Revenue</div>
            <div className="mt-1 text-2xl font-extrabold text-rose-600">
              {formatCurrency(todayStats.revenue)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase text-emerald-600">Paid (UPI)</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{todayStats.paidCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-bold uppercase text-amber-600">Pay at Counter</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{todayStats.pendingCount}</div>
          </div>
        </section>

        {/* Stock & Branch-Specific Offers */}
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Outlet Menu: Sold Out &amp; Branch-Specific Offers
            </h2>
            <p className="text-xs text-slate-500">
              Toggle availability or set a special local offer price for <strong>{data.branch.name}</strong> only. Global Brand HQ prices are never changed.
            </p>
          </div>

          {data.menuItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No menu items in {data.brand.name}'s Brand Menu Template yet.
              {canGoBrandHQ && (
                <div className="mt-3">
                  <Link
                    to={`/brand-hq?brandId=${data.brand.id}`}
                    className="inline-flex rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
                  >
                    Add Items in Brand HQ
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.menuItems.map((item) => {
                const st = statusMap.get(item.id);
                const isAvailable = st?.is_available ?? true;
                const hasOffer =
                  st?.offer_price != null && Number(st.offer_price) < Number(item.price);

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col rounded-2xl border-2 p-4 transition ${
                      isAvailable
                        ? 'border-emerald-200 bg-white'
                        : 'border-slate-200 bg-slate-100 opacity-85'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-extrabold text-slate-900">
                          {item.name_en}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          {hasOffer ? (
                            <>
                              <span className="text-slate-400 line-through">
                                {formatCurrency(item.price)}
                              </span>
                              <span className="font-extrabold text-emerald-700">
                                {formatCurrency(st!.offer_price!)}
                              </span>
                              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                {st?.offer_label || 'OFFER'}
                              </span>
                            </>
                          ) : (
                            <span className="font-bold text-slate-700">
                              {formatCurrency(item.price)}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label={`Toggle stock for ${item.name_en}`}
                        onClick={() => void handleToggleStock(item)}
                        className="shrink-0"
                      >
                        {isAvailable ? (
                          <ToggleRight className="h-9 w-9 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="h-9 w-9 text-slate-400" />
                        )}
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <span
                        className={`text-[11px] font-bold ${
                          isAvailable ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isAvailable ? 'Available' : 'Sold Out'}
                      </span>
                      <button
                        type="button"
                        onClick={() => openOfferEditor(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Tag className="h-3 w-3" />
                        {hasOffer ? 'Edit Offer' : 'Add Offer'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Offer Editor Modal */}
      {offerItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveOffer(e)}
            className="w-full max-w-sm space-y-3.5 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Branch Offer</h3>
              <button type="button" onClick={() => setOfferItem(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              <strong>{offerItem.name_en}</strong> • Regular price:{' '}
              <strong>{formatCurrency(offerItem.price)}</strong>
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-500">
                Offer Price (₹) — leave empty to remove offer
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={`Lower than ${offerItem.price}`}
                value={offerPriceInput}
                onChange={(e) => setOfferPriceInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-500">
                Badge Label (optional)
              </label>
              <input
                placeholder="e.g., Today's Special, Weekend Offer"
                value={offerLabelInput}
                onChange={(e) => setOfferLabelInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={isSavingOffer}
                className="min-h-[46px] flex-1 rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isSavingOffer ? 'Saving...' : 'Save Offer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOfferPriceInput('');
                  setOfferLabelInput('');
                }}
                className="rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-600 hover:bg-slate-200"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setOfferItem(null)}
                className="rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Three-Dot Settings & Login Details Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                Branch Settings &amp; Login
              </h3>
              <button
                type="button"
                aria-label="Close settings modal"
                onClick={() => setShowSettingsModal(false)}
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500">Signed In As:</span>
                <span className="font-bold text-slate-900">{authUser?.email}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500">Role:</span>
                <span className="rounded bg-white px-2 py-0.5 font-mono font-bold text-rose-700 ring-1 ring-rose-200">
                  {profile?.role}
                </span>
              </div>
              {canGoBrandHQ && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">Branch HQ Login URL:</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          `${window.location.origin}/branch-hq/login`,
                          'Branch HQ Login URL'
                        )
                      }
                      className="inline-flex items-center gap-1 font-bold text-rose-600"
                    >
                      <Copy className="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">4-digit Branch PIN:</span>
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900">
                      {showPin ? data.branch.kiosk_pin : '••••'}
                      <button
                        type="button"
                        aria-label={showPin ? 'Hide Branch PIN' : 'Show Branch PIN'}
                        onClick={() => setShowPin((v) => !v)}
                      >
                        {showPin ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {showPin && data.branch.kiosk_pin && (
                        <button
                          type="button"
                          aria-label="Copy Branch PIN"
                          onClick={() => void handleCopy(data.branch.kiosk_pin!, 'Branch PIN')}
                        >
                          <Copy className="h-3.5 w-3.5 text-rose-600" />
                        </button>
                      )}
                    </span>
                  </div>
                </>
              )}
            </div>

            {canGoBrandHQ && data.branchManagers.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">
                  Assigned Branch Manager Logins
                </div>
                {data.branchManagers.map((mgr) => (
                  <div
                    key={mgr.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-semibold text-slate-800">{mgr.email}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTargetId(mgr.id);
                        setNewPassword(generateStrongPassword(12));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 font-bold text-slate-700 hover:bg-slate-200"
                    >
                      <KeyRound className="h-3 w-3" />
                      Reset Password
                    </button>
                  </div>
                ))}
              </div>
            )}

            {resetTargetId && (
              <form
                onSubmit={(e) => void handleResetPassword(e)}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">New Password (min 8 chars)</span>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateStrongPassword(12))}
                    className="font-bold text-rose-600"
                  >
                    Generate
                  </button>
                </div>
                <input
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-slate-900 py-2 text-xs font-bold text-white"
                >
                  Save New Password
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}

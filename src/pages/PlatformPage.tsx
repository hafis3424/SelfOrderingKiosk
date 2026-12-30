import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckCircle2,
  ChefHat,
  Copy,
  CreditCard,
  Edit3,
  KeyRound,
  Loader2,
  LogOut,
  MoreVertical,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  deleteBranchRemote,
  getCurrentAuthAndProfile,
  restoreBranchRemote,
} from '../services/adminService';
import {
  MONTHLY_INFRA_COST_INR,
  SUBSCRIPTION_PLANS,
  cleanupExpiredTrashRemote,
  createTenantBrandRemote,
  loadPlatformSnapshot,
  permanentlyDeleteBrandRemote,
  restoreBrandRemote,
  softDeleteBrandRemote,
  updateBrandSubscriptionRemote,
  type CreateTenantInput,
  type PlatformSnapshot,
} from '../services/platformService';
import {
  createStaffAccount,
  generateStrongPassword,
  resetStaffPassword,
} from '../services/staffService';
import type {
  Brand,
  PlatformBrandMetrics,
  Profile,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../types/database';
import { formatCurrency } from '../utils/format';

type PlatformTab = 'brands' | 'uptime' | 'pricing' | 'bin';

function getUptimeState(lastHeartbeat: string | null | undefined): {
  label: string;
  color: string;
  online: boolean;
} {
  if (!lastHeartbeat) {
    return { label: 'Never Seen', color: 'bg-slate-100 text-slate-600', online: false };
  }
  const diffMin = (Date.now() - new Date(lastHeartbeat).getTime()) / 60_000;
  if (diffMin <= 3) {
    return { label: 'Online', color: 'bg-emerald-100 text-emerald-700', online: true };
  }
  if (diffMin <= 30) {
    return {
      label: `${Math.round(diffMin)}m ago`,
      color: 'bg-amber-100 text-amber-800',
      online: false,
    };
  }
  const hours = Math.round(diffMin / 60);
  return {
    label: hours < 48 ? `Offline (${hours}h)` : `Offline (${Math.round(hours / 24)}d)`,
    color: 'bg-rose-100 text-rose-700',
    online: false,
  };
}

function daysRemainingInBin(deletedAt: string): number {
  const elapsedDays = (Date.now() - new Date(deletedAt).getTime()) / 86_400_000;
  return Math.max(0, Math.ceil(30 - elapsedDays));
}

export function PlatformPage() {
  const navigate = useNavigate();

  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [snapshot, setSnapshot] = useState<PlatformSnapshot | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<PlatformTab>('brands');
  const [toast, setToast] = useState('');

  // Create & Edit Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [ownerInitialPassword, setOwnerInitialPassword] = useState('');
  const [newTenant, setNewTenant] = useState<CreateTenantInput>({
    name: '',
    slug: '',
    primary_color: '#E11D48',
    owner_contact_email: '',
    subscription_plan: 'trial',
    monthly_fee_inr: 0,
    subscription_status: 'trial',
    max_branches: 2,
    first_branch_name: 'Main Branch',
    first_branch_slug: '',
    first_branch_pin: '1001',
  });

  // One-time Credentials Summary Modal
  const [createdCredentials, setCreatedCredentials] = useState<{
    title: string;
    loginUrl: string;
    email: string;
    password?: string;
    pin?: string;
    brandId: string;
    loginError?: string;
  } | null>(null);
  const [brandHQLoginCounts, setBrandHQLoginCounts] = useState<Record<string, number>>({});

  // Three-dot Brand Settings & Login Modal
  const [settingsBrand, setSettingsBrand] = useState<PlatformBrandMetrics | null>(null);
  const [brandHQAdmins, setBrandHQAdmins] = useState<Profile[]>([]);
  const [loadingHQAdmins, setLoadingHQAdmins] = useState(false);
  const [hqNewEmail, setHqNewEmail] = useState('');
  const [hqNewPassword, setHqNewPassword] = useState('');
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const lookup = await getCurrentAuthAndProfile();
      if (!lookup.authUser) {
        navigate('/platform/login', { replace: true });
        return;
      }
      if (lookup.profile?.role !== 'platform_admin') {
        if (lookup.profile?.role === 'branch_manager') {
          navigate('/branch-hq', { replace: true });
        } else {
          navigate('/brand-hq', { replace: true });
        }
        return;
      }
      setAuthUser(lookup.authUser);
      const data = await loadPlatformSnapshot();
      setSnapshot(data);

      if (supabase) {
        const { data: hqRows } = await supabase
          .from('profiles')
          .select('brand_id')
          .eq('role', 'super_admin');
        const counts: Record<string, number> = {};
        for (const r of (hqRows ?? []) as Array<{ brand_id: string | null }>) {
          if (r.brand_id) counts[r.brand_id] = (counts[r.brand_id] ?? 0) + 1;
        }
        setBrandHQLoginCounts(counts);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load platform data');
    } finally {
      setIsLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    document.title = 'Platform Owner Console — Self-Ordering Kiosk SaaS';
    void refresh();
  }, [refresh]);

  const kpis = useMemo(() => {
    if (!snapshot) return null;
    const totalBrands = snapshot.brands.length;
    const activeBrands = snapshot.brands.filter(
      (b) => b.brand.subscription_status === 'active'
    ).length;
    const mrr = snapshot.brands
      .filter((b) => b.brand.subscription_status === 'active')
      .reduce((sum, b) => sum + Number(b.brand.monthly_fee_inr ?? 0), 0);
    const totalBranches = snapshot.brands.reduce((sum, b) => sum + b.branch_count, 0);
    const onlineKiosks = snapshot.brands.reduce((sum, b) => sum + b.online_kiosk_count, 0);
    const orders30d = snapshot.brands.reduce((sum, b) => sum + b.orders_30d, 0);
    const infraCoveragePct = Math.round((mrr / MONTHLY_INFRA_COST_INR) * 100);
    return { totalBrands, activeBrands, mrr, totalBranches, onlineKiosks, orders30d, infraCoveragePct };
  }, [snapshot]);

  const openBrandSettings = async (
    entry: PlatformBrandMetrics,
    options?: { autoResetFirst?: boolean }
  ) => {
    setSettingsBrand(entry);
    setResetTarget(null);
    setHqNewEmail(entry.brand.owner_contact_email ?? '');
    setHqNewPassword(generateStrongPassword(12));
    if (!supabase) return;
    setLoadingHQAdmins(true);
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('brand_id', entry.brand.id)
        .eq('role', 'super_admin')
        .order('created_at', { ascending: true });
      const admins = (data ?? []) as Profile[];
      setBrandHQAdmins(admins);
      if (options?.autoResetFirst && admins.length > 0) {
        setResetTarget(admins[0]);
        setResetPwd(generateStrongPassword(12));
      }
    } finally {
      setLoadingHQAdmins(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied`);
    } catch {
      showToast('Select and copy manually');
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenant.name.trim() || !newTenant.slug.trim()) return;
    try {
      const { brand: created } = await createTenantBrandRemote(newTenant);
      let createdPwd: string | undefined;
      let loginError: string | undefined;

      const trimmedOwnerEmail = newTenant.owner_contact_email.trim().toLowerCase();
      const trimmedOwnerPwd = ownerInitialPassword.trim();

      if (trimmedOwnerEmail && trimmedOwnerPwd.length > 0 && trimmedOwnerPwd.length < 8) {
        loginError = 'Password must be at least 8 characters. Create the HQ login in Brand ⋮ Settings.';
      } else if (trimmedOwnerEmail && trimmedOwnerPwd.length >= 8) {
        try {
          await createStaffAccount({
            email: trimmedOwnerEmail,
            password: trimmedOwnerPwd,
            full_name: `${newTenant.name.trim()} HQ`,
            role: 'super_admin',
            brand_id: created.id,
          });
          createdPwd = trimmedOwnerPwd;
        } catch (acctErr) {
          loginError =
            acctErr instanceof Error ? acctErr.message : 'Failed to create Brand HQ login';
        }
      }

      setShowCreateModal(false);
      setOwnerInitialPassword('');
      setCreatedCredentials({
        title: loginError
          ? `${created.name} — Brand Created (Login Pending)`
          : `${created.name} — Brand Created`,
        loginUrl: `${window.location.origin}/brand-hq/login`,
        email: trimmedOwnerEmail,
        password: createdPwd,
        pin: newTenant.first_branch_pin,
        brandId: created.id,
        loginError,
      });
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create brand');
    }
  };

  const handleCreateHQLoginFromSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsBrand || !hqNewEmail.trim() || hqNewPassword.length < 8) return;
    try {
      const created = await createStaffAccount({
        email: hqNewEmail.trim(),
        password: hqNewPassword,
        full_name: `${settingsBrand.brand.name} HQ`,
        role: 'super_admin',
        brand_id: settingsBrand.brand.id,
      });
      setBrandHQAdmins((prev) => [...prev, created]);
      setBrandHQLoginCounts((prev) => ({
        ...prev,
        [settingsBrand.brand.id]: (prev[settingsBrand.brand.id] ?? 0) + 1,
      }));
      setCreatedCredentials({
        title: `${settingsBrand.brand.name} — Brand HQ Login Created`,
        loginUrl: `${window.location.origin}/brand-hq/login`,
        email: created.email ?? hqNewEmail.trim().toLowerCase(),
        password: hqNewPassword.trim(),
        brandId: settingsBrand.brand.id,
      });
      setSettingsBrand(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create HQ login');
    }
  };

  const handleResetHQPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetPwd.length < 8) return;
    try {
      await resetStaffPassword({ user_id: resetTarget.id, password: resetPwd });
      showToast(`Password reset for ${resetTarget.email}`);
      setCreatedCredentials({
        title: `Password Reset — ${resetTarget.email}`,
        loginUrl: `${window.location.origin}/brand-hq/login`,
        email: resetTarget.email ?? '',
        password: resetPwd.trim(),
        brandId: settingsBrand?.brand.id ?? '',
      });
      setResetTarget(null);
      setResetPwd('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  const handleUpdateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBrand) return;
    try {
      await updateBrandSubscriptionRemote({
        brandId: editingBrand.id,
        subscription_plan: editingBrand.subscription_plan ?? 'trial',
        monthly_fee_inr: Number(editingBrand.monthly_fee_inr ?? 0),
        subscription_status: editingBrand.subscription_status ?? 'trial',
        max_branches: Number(editingBrand.max_branches ?? 1),
        next_billing_date: editingBrand.next_billing_date ?? null,
        owner_contact_email: editingBrand.owner_contact_email ?? null,
      });
      showToast('Subscription updated');
      setEditingBrand(null);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleTrashBrand = async (brand: Brand) => {
    if (
      !window.confirm(
        `Move "${brand.name}" to the 30-day Recycle Bin?\nIts kiosks will pause immediately, and all data stays recoverable for 30 days.`
      )
    ) {
      return;
    }
    try {
      await softDeleteBrandRemote(brand.id);
      setSettingsBrand(null);
      showToast(`"${brand.name}" moved to 30-day Recycle Bin`);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to trash brand');
    }
  };

  const handleRestoreBrand = async (brand: Brand) => {
    try {
      await restoreBrandRemote(brand.id);
      showToast(`Restored "${brand.name}"`);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to restore brand');
    }
  };

  const handlePermanentDeleteBrand = async (brand: Brand) => {
    if (
      !window.confirm(
        `PERMANENTLY delete "${brand.name}" and ALL its branches, menu, and orders? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await permanentlyDeleteBrandRemote(brand.id);
      showToast(`Permanently deleted "${brand.name}"`);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to permanently delete brand');
    }
  };

  const handlePurgeExpired = async () => {
    if (!window.confirm('Permanently delete all brands & branches older than 30 days in Recycle Bin?')) {
      return;
    }
    try {
      const res = await cleanupExpiredTrashRemote();
      showToast(`Purged ${res.brands_purged} brand(s) & ${res.branches_purged} branch(es)`);
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Purge failed');
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-rose-600" />
      </div>
    );
  }

  if (errorMsg || !snapshot || !kpis) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-lg">
          <h1 className="text-xl font-extrabold text-slate-900">Platform Owner Console</h1>
          <p className="mt-2 text-sm text-rose-600">{errorMsg || 'Unable to load console.'}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-4 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-dvh overflow-x-clip bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-slate-900">Platform Owner Console</h1>
                <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  {authUser?.email}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                All brands, outlets, kiosk uptime, billing &amp; Recycle Bin
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={async () => {
                if (supabase) await supabase.auth.signOut();
                navigate('/platform/login', { replace: true });
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* High-Contrast Pill Navigation (matches Brand HQ) */}
        <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3 pt-1 sm:px-6">
          {[
            { id: 'brands' as const, label: 'Brands & Outlets', icon: Building2 },
            { id: 'uptime' as const, label: 'Kiosk Uptime', icon: Activity },
            { id: 'pricing' as const, label: 'Pricing & Infra', icon: CreditCard },
            {
              id: 'bin' as const,
              label:
                snapshot.trashedBrands.length + snapshot.trashedBranches.length > 0
                  ? `Recycle Bin (${snapshot.trashedBrands.length + snapshot.trashedBranches.length})`
                  : 'Recycle Bin',
              icon: Trash2,
            },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold transition ${
                tab === id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="text-xs font-bold uppercase text-slate-500">Est. MRR</div>
            <div className="mt-2 text-3xl font-extrabold text-emerald-600">
              {formatCurrency(kpis.mrr)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {kpis.infraCoveragePct}% of ~₹{MONTHLY_INFRA_COST_INR} Supabase Pro baseline
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="text-xs font-bold uppercase text-slate-500">Customer Brands</div>
            <div className="mt-2 text-3xl font-extrabold text-slate-900">{kpis.totalBrands}</div>
            <div className="mt-1 text-xs text-slate-500">
              {kpis.activeBrands} paying • {kpis.totalBranches} total branches
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="text-xs font-bold uppercase text-slate-500">Online Kiosks</div>
            <div className="mt-2 text-3xl font-extrabold text-sky-600">
              {kpis.onlineKiosks} / {kpis.totalBranches}
            </div>
            <div className="mt-1 text-xs text-slate-500">Heartbeat within last 3 mins</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="text-xs font-bold uppercase text-slate-500">30-Day Orders</div>
            <div className="mt-2 text-3xl font-extrabold text-amber-600">{kpis.orders30d}</div>
            <div className="mt-1 text-xs text-slate-500">Across all tenant outlets</div>
          </div>
        </section>

        {/* TAB 1: BRANDS, OUTLETS & BILLING (directory strictly private to platform_admin!) */}
        {tab === 'brands' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  All Customer Brands &amp; Outlets
                </h2>
                <p className="text-xs text-slate-500">
                  Private owner view. Open any brand's Brand HQ, any outlet's Branch HQ, or click
                  ⋮ for login details &amp; settings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextNum = 1001 + snapshot.kiosks.length;
                  setOwnerInitialPassword(generateStrongPassword(12));
                  setNewTenant((prev) => ({
                    ...prev,
                    name: '',
                    slug: '',
                    owner_contact_email: '',
                    first_branch_name: 'Main Branch',
                    first_branch_slug: '',
                    first_branch_pin: String(nextNum).padStart(4, '0'),
                  }));
                  setShowCreateModal(true);
                }}
                className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700"
              >
                <Plus className="h-4 w-4" />
                Onboard New Brand
              </button>
            </div>

            {snapshot.brands.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No brands yet. Click <strong>+ Onboard New Brand</strong> above to add your first
                restaurant client!
              </div>
            ) : (
              <div className="space-y-4">
                {snapshot.brands.map((entry) => {
                  const b = entry.brand;
                  const brandOutlets = snapshot.kiosks.filter((k) => k.brand_id === b.id);
                  const statusStyle =
                    b.subscription_status === 'active'
                      ? 'bg-emerald-100 text-emerald-700'
                      : b.subscription_status === 'trial'
                        ? 'bg-sky-100 text-sky-700'
                        : b.subscription_status === 'past_due'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-700';

                  return (
                    <article
                      key={b.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-xs"
                            style={{ backgroundColor: b.logo_url ? '#ffffff' : b.primary_color }}
                          >
                            {b.logo_url ? (
                              <img src={b.logo_url} alt={b.name} className="h-full w-full object-cover" />
                            ) : (
                              <Building2 className="h-5 w-5" />
                            )}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-extrabold text-slate-900">{b.name}</h3>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusStyle}`}
                              >
                                {b.subscription_status ?? 'trial'}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                              <span className="font-mono text-rose-600">/{b.slug}</span>
                              <span>
                                <strong className="text-emerald-700">
                                  {formatCurrency(Number(b.monthly_fee_inr ?? 0))}/mo
                                </strong>
                              </span>
                              <span>
                                {entry.branch_count} / {b.max_branches ?? 3} branches
                              </span>
                              <span>
                                {entry.orders_30d} {entry.orders_30d === 1 ? 'order' : 'orders'} (30d)
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  (brandHQLoginCounts[b.id] ?? 0) > 0
                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                                }`}
                              >
                                {(brandHQLoginCounts[b.id] ?? 0) > 0
                                  ? `HQ Login Active (${brandHQLoginCounts[b.id]})`
                                  : 'No HQ Login Yet'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/brand-hq?brandId=${b.id}`}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-extrabold text-white shadow-xs hover:bg-rose-700"
                          >
                            <Building2 className="h-3.5 w-3.5" />
                            Manage Brand HQ
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              void openBrandSettings(entry, {
                                autoResetFirst: (brandHQLoginCounts[b.id] ?? 0) > 0,
                              })
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-rose-600" />
                            {(brandHQLoginCounts[b.id] ?? 0) > 0
                              ? 'Reset Password'
                              : 'Create HQ Login'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBrand(b)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Plan
                          </button>
                          <button
                            type="button"
                            aria-label={`Brand settings and login details for ${b.name}`}
                            onClick={() => void openBrandSettings(entry)}
                            className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Outlet Sub-List (Moved from / into private /platform!) */}
                      {brandOutlets.length > 0 && (
                        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                          {brandOutlets.map((kiosk) => {
                            const state = getUptimeState(kiosk.last_heartbeat_at);
                            return (
                              <div
                                key={kiosk.branch_id}
                                className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="truncate text-sm font-bold text-slate-900">
                                      {kiosk.branch_name}
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-500">
                                      /{kiosk.slug}
                                    </div>
                                  </div>
                                  <span
                                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${state.color}`}
                                  >
                                    {state.online ? (
                                      <Wifi className="h-2.5 w-2.5" />
                                    ) : (
                                      <WifiOff className="h-2.5 w-2.5" />
                                    )}
                                    {state.label}
                                  </span>
                                </div>
                                <div className="mt-2.5 flex flex-wrap gap-1.5">
                                  <Link
                                    to={`/branch-hq?branchId=${kiosk.branch_id}`}
                                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                                  >
                                    Branch HQ
                                  </Link>
                                  <Link
                                    to={`/kiosk/${kiosk.slug}`}
                                    className="rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                                  >
                                    Kiosk
                                  </Link>
                                  <Link
                                    to={`/kitchen/${kiosk.slug}`}
                                    className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                                  >
                                    <ChefHat className="h-3 w-3" />
                                    KDS
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: KIOSK UPTIME */}
        {tab === 'uptime' && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-slate-900">
              Live Kiosk Heartbeat Monitor
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Every active kiosk box pings Supabase once per minute so you can spot powered-off or
              disconnected branches instantly.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {snapshot.kiosks.map((kiosk) => {
                const state = getUptimeState(kiosk.last_heartbeat_at);
                return (
                  <div
                    key={kiosk.branch_id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-rose-600">
                          {kiosk.brand_name}
                        </div>
                        <div className="text-sm font-extrabold text-slate-900">
                          {kiosk.branch_name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">/{kiosk.slug}</div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${state.color}`}
                      >
                        {state.online ? (
                          <Wifi className="h-3 w-3" />
                        ) : (
                          <WifiOff className="h-3 w-3" />
                        )}
                        {state.label}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500">
                      <span>
                        Today: {kiosk.today_orders} {kiosk.today_orders === 1 ? 'order' : 'orders'}
                      </span>
                      <Link
                        to={`/kiosk/${kiosk.slug}`}
                        className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-rose-600"
                      >
                        <Store className="h-3.5 w-3.5" />
                        Open
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: PRICING & INFRA */}
        {tab === 'pricing' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {SUBSCRIPTION_PLANS.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="text-sm font-extrabold text-slate-900">{plan.name}</div>
                <div className="mt-2 text-3xl font-extrabold text-rose-600">
                  {plan.monthlyFeeInr === 0 ? 'Free' : formatCurrency(plan.monthlyFeeInr)}
                  {plan.monthlyFeeInr > 0 && (
                    <span className="text-xs font-semibold text-slate-500">/mo</span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-500">{plan.summary}</p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <li>
                    • Up to {plan.maxBranches} {plan.maxBranches === 1 ? 'branch' : 'branches'} included
                  </li>
                  {plan.extraBranchFeeInr > 0 && (
                    <li>• + {formatCurrency(plan.extraBranchFeeInr)} per extra branch</li>
                  )}
                  <li>• Bilingual EN / മലയാളം Kiosk + KDS</li>
                  <li>• PDF &amp; 58mm Bluetooth printing</li>
                </ul>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: 30-DAY RECYCLE BIN */}
        {tab === 'bin' && (
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">30-Day Recycle Bin</h2>
                <p className="text-xs text-slate-500">
                  Deleted brands and branches stay safely paused for 30 days. Restore anytime, or
                  delete permanently right now.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePurgeExpired()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Purge Expired (30d+)
              </button>
            </div>

            {snapshot.trashedBrands.length === 0 && snapshot.trashedBranches.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
                Recycle Bin is empty.
              </div>
            ) : (
              <div className="space-y-4">
                {snapshot.trashedBrands.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Trashed Brands
                    </h3>
                    {snapshot.trashedBrands.map((tb) => {
                      const daysLeft = tb.deleted_at ? daysRemainingInBin(tb.deleted_at) : 30;
                      return (
                        <div
                          key={tb.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{tb.name}</div>
                            <div className="text-xs text-amber-700">
                              {daysLeft} days left before permanent purge
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRestoreBrand(tb)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePermanentDeleteBrand(tb)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete Forever
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {snapshot.trashedBranches.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Trashed Branches
                    </h3>
                    {snapshot.trashedBranches.map((br) => {
                      const daysLeft = daysRemainingInBin(br.deleted_at);
                      return (
                        <div
                          key={br.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              {br.name}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                ({br.brand_name})
                              </span>
                            </div>
                            <div className="text-xs text-amber-700">{daysLeft} days left</div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await restoreBranchRemote(br.id);
                                showToast(`Restored "${br.name}"`);
                                await refresh();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`PERMANENTLY delete branch "${br.name}"?`)) {
                                  return;
                                }
                                await deleteBranchRemote(br.id);
                                showToast(`Deleted "${br.name}" forever`);
                                await refresh();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete Forever
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      {/* THREE-DOT BRAND SETTINGS & LOGIN DETAILS MODAL */}
      {settingsBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <div className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold">{settingsBrand.brand.name} — Settings</h3>
                <p className="text-xs text-slate-500">Brand HQ Login Details &amp; Controls</p>
              </div>
              <button
                type="button"
                aria-label="Close brand settings modal"
                onClick={() => setSettingsBrand(null)}
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500">Brand HQ Login URL</span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      `${window.location.origin}/brand-hq/login`,
                      'Brand HQ Login URL'
                    )
                  }
                  className="inline-flex items-center gap-1 font-bold text-rose-600"
                >
                  <Copy className="h-3 w-3" />
                  Copy URL
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500">Owner Contact Email</span>
                <span className="font-semibold text-slate-900">
                  {settingsBrand.brand.owner_contact_email || '—'}
                </span>
              </div>
            </div>

            {/* Existing Brand HQ (super_admin) Logins */}
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-500">
                Brand HQ Logins (super_admin)
              </div>
              {loadingHQAdmins ? (
                <p className="text-xs text-slate-500">Loading logins...</p>
              ) : brandHQAdmins.length === 0 ? (
                <form
                  onSubmit={(e) => void handleCreateHQLoginFromSettings(e)}
                  className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                >
                  <p className="text-xs text-slate-600">
                    No Brand HQ login yet. Create one right now:
                  </p>
                  <input
                    required
                    type="email"
                    placeholder="HQ Email"
                    value={hqNewEmail}
                    onChange={(e) => setHqNewEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500"
                  />
                  <div className="flex gap-2">
                    <input
                      required
                      minLength={8}
                      placeholder="Password (min 8 chars)"
                      value={hqNewPassword}
                      onChange={(e) => setHqNewPassword(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => setHqNewPassword(generateStrongPassword(12))}
                      className="rounded-lg bg-slate-200 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-300"
                    >
                      New
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-rose-600 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    Create Brand HQ Login
                  </button>
                </form>
              ) : (
                <ul className="space-y-2">
                  {brandHQAdmins.map((adm) => (
                    <li
                      key={adm.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-semibold text-slate-900">{adm.email}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(adm);
                          setResetPwd(generateStrongPassword(12));
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                      >
                        <KeyRound className="h-3 w-3" />
                        Reset Password
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {resetTarget && (
              <form
                onSubmit={(e) => void handleResetHQPassword(e)}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">
                    New password for {resetTarget.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => setResetPwd(generateStrongPassword(12))}
                    className="font-bold text-rose-600"
                  >
                    Generate
                  </button>
                </div>
                <input
                  required
                  minLength={8}
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Save New Password
                </button>
              </form>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3">
              <Link
                to={`/brand-hq?brandId=${settingsBrand.brand.id}`}
                onClick={() => setSettingsBrand(null)}
                className="flex min-h-[42px] items-center justify-center rounded-xl bg-slate-900 text-xs font-extrabold text-white hover:bg-slate-800"
              >
                Open Brand HQ
              </Link>
              <button
                type="button"
                onClick={() => void handleTrashBrand(settingsBrand.brand)}
                className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Move to Bin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-Time Copy Credentials Modal */}
      {createdCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-emerald-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-emerald-700">
                {createdCredentials.title}
              </h3>
              <button
                type="button"
                aria-label="Close credentials modal"
                onClick={() => setCreatedCredentials(null)}
              >
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {createdCredentials.loginError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                <strong className="block text-rose-900">
                  Brand HQ login was NOT created yet:
                </strong>
                <span className="mt-1 block">{createdCredentials.loginError}</span>
                <span className="mt-1 block text-rose-700">
                  Open this brand’s <strong>⋮ Settings</strong> menu to create a Brand HQ login with a unique email &amp; password (min 8 chars).
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                Save or send these login details now (passwords are hashed and not shown again):
              </p>
            )}
            <div className="space-y-1.5 rounded-2xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
              <div>URL: {createdCredentials.loginUrl}</div>
              {createdCredentials.email && <div>Email: {createdCredentials.email}</div>}
              {createdCredentials.password && <div>Password: {createdCredentials.password}</div>}
              {createdCredentials.pin && <div>Branch PIN: {createdCredentials.pin}</div>}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const lines = [
                    `Login URL: ${createdCredentials.loginUrl}`,
                    createdCredentials.email ? `Email: ${createdCredentials.email}` : '',
                    createdCredentials.password ? `Password: ${createdCredentials.password}` : '',
                    createdCredentials.pin ? `Branch PIN: ${createdCredentials.pin}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n');
                  void handleCopy(lines, 'Login details');
                }}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Details
              </button>
              <Link
                to={`/brand-hq?brandId=${createdCredentials.brandId}`}
                onClick={() => setCreatedCredentials(null)}
                className="flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700"
              >
                Open Brand HQ
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Onboard New Brand Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleCreateTenant(e)}
            className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold">Onboard New Customer Brand</h3>
              <button
                type="button"
                aria-label="Close onboard modal"
                onClick={() => setShowCreateModal(false)}
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Brand Name (e.g., ABC Foods)"
                value={newTenant.name}
                onChange={(e) => {
                  const name = e.target.value;
                  const slug = name
                    .toLowerCase()
                    .trim()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)/g, '');
                  setNewTenant((prev) => ({
                    ...prev,
                    name,
                    slug,
                    first_branch_slug: slug ? `${slug}-main` : '',
                  }));
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-rose-500"
              />
              <input
                required
                placeholder="brand-slug"
                value={newTenant.slug}
                onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-slate-600">Brand Color:</label>
              <input
                type="color"
                value={newTenant.primary_color}
                onChange={(e) =>
                  setNewTenant({ ...newTenant, primary_color: e.target.value })
                }
                className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white"
              />
              <input
                value={newTenant.primary_color}
                onChange={(e) =>
                  setNewTenant({ ...newTenant, primary_color: e.target.value })
                }
                className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none"
              />
            </div>
            <input
              type="email"
              placeholder="Brand HQ Owner Email (for login & billing)"
              value={newTenant.owner_contact_email}
              onChange={(e) =>
                setNewTenant({ ...newTenant, owner_contact_email: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-700">
                  Initial Brand HQ Password{' '}
                  <span className="font-normal text-slate-500">(optional)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setOwnerInitialPassword(generateStrongPassword(12))}
                  className="font-bold text-rose-600 hover:text-rose-700"
                >
                  Generate
                </button>
              </div>
              <input
                type="text"
                minLength={8}
                placeholder="Min 8 chars (auto-creates super_admin login)"
                value={ownerInitialPassword}
                onChange={(e) => setOwnerInitialPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-rose-500"
              />
            </div>
            <div className="grid grid-cols-3 items-end gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Plan</label>
                <select
                  value={newTenant.subscription_plan}
                  onChange={(e) => {
                    const planId = e.target.value as SubscriptionPlan;
                    const meta = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
                    setNewTenant({
                      ...newTenant,
                      subscription_plan: planId,
                      monthly_fee_inr: meta?.monthlyFeeInr ?? 0,
                      max_branches: meta?.maxBranches ?? 1,
                      subscription_status: planId === 'trial' ? 'trial' : 'active',
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2.5 text-xs font-bold outline-none"
                >
                  {SUBSCRIPTION_PLANS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Fee (₹/mo)
                </label>
                <input
                  type="number"
                  value={newTenant.monthly_fee_inr}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, monthly_fee_inr: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Max Branches
                </label>
                <input
                  type="number"
                  value={newTenant.max_branches}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, max_branches: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none"
                />
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3">
              <div className="mb-2 text-xs font-bold text-slate-700">First Branch</div>
              <div className="grid grid-cols-3 items-end gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">
                    Branch Name
                  </label>
                  <input
                    required
                    value={newTenant.first_branch_name}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, first_branch_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">
                    URL Slug
                  </label>
                  <input
                    required
                    value={newTenant.first_branch_slug}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, first_branch_slug: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">
                    4-digit PIN
                  </label>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={newTenant.first_branch_pin}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, first_branch_pin: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700"
            >
              Create Brand &amp; First Branch
            </button>
          </form>
        </div>
      )}

      {/* Edit Subscription Modal */}
      {editingBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleUpdateSubscription(e)}
            className="w-full max-w-md space-y-3.5 rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold">{editingBrand.name} — Billing</h3>
              <button
                type="button"
                aria-label="Close billing modal"
                onClick={() => setEditingBrand(null)}
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={editingBrand.subscription_plan ?? 'trial'}
                onChange={(e) =>
                  setEditingBrand({
                    ...editingBrand,
                    subscription_plan: e.target.value as SubscriptionPlan,
                  })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold"
              >
                {SUBSCRIPTION_PLANS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={editingBrand.subscription_status ?? 'trial'}
                onChange={(e) =>
                  setEditingBrand({
                    ...editingBrand,
                    subscription_status: e.target.value as SubscriptionStatus,
                  })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold"
              >
                <option value="trial">Trial</option>
                <option value="active">Active (Paid)</option>
                <option value="past_due">Past Due</option>
                <option value="suspended">Suspended (Pause Kiosks)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                placeholder="Monthly Fee (₹)"
                value={editingBrand.monthly_fee_inr ?? 0}
                onChange={(e) =>
                  setEditingBrand({
                    ...editingBrand,
                    monthly_fee_inr: Number(e.target.value),
                  })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
              <input
                type="number"
                placeholder="Max Branches"
                value={editingBrand.max_branches ?? 3}
                onChange={(e) =>
                  setEditingBrand({
                    ...editingBrand,
                    max_branches: Number(e.target.value),
                  })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <input
              type="date"
              value={editingBrand.next_billing_date ?? ''}
              onChange={(e) =>
                setEditingBrand({
                  ...editingBrand,
                  next_billing_date: e.target.value || null,
                })
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700"
            >
              Save Subscription
            </button>
          </form>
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

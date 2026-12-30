import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  Home,
  Loader2,
  LogOut,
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
import { createStaffAccount, generateStrongPassword } from '../services/staffService';
import type {
  Brand,
  Profile,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../types/database';
import { formatCurrency } from '../utils/format';

type PlatformTab = 'brands' | 'uptime' | 'pricing' | 'bin';

function daysRemainingInBin(deletedAt: string): number {
  const elapsedDays = (Date.now() - new Date(deletedAt).getTime()) / 86_400_000;
  return Math.max(0, Math.ceil(30 - elapsedDays));
}

function getUptimeState(lastHeartbeat: string | null | undefined): {
  label: string;
  color: string;
  online: boolean;
} {
  if (!lastHeartbeat) {
    return { label: 'Never Seen', color: 'bg-slate-700 text-slate-300', online: false };
  }
  const diffMin = (Date.now() - new Date(lastHeartbeat).getTime()) / 60_000;
  if (diffMin <= 3) {
    return { label: 'Online', color: 'bg-emerald-500/20 text-emerald-300', online: true };
  }
  if (diffMin <= 30) {
    return {
      label: `${Math.round(diffMin)}m ago`,
      color: 'bg-amber-500/20 text-amber-300',
      online: false,
    };
  }
  const hours = Math.round(diffMin / 60);
  return {
    label: hours < 48 ? `Offline (${hours}h)` : `Offline (${Math.round(hours / 24)}d)`,
    color: 'bg-rose-500/20 text-rose-300',
    online: false,
  };
}

export function PlatformPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const forceDemo = searchParams.get('demo') === 'true';

  const [profile, setProfile] = useState<Profile | null>(null);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [snapshot, setSnapshot] = useState<PlatformSnapshot | null>(null);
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

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  };

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const lookup = forceDemo
        ? { profile: null, authUser: null }
        : await getCurrentAuthAndProfile();
      setProfile(lookup.profile);
      setAuthUser(lookup.authUser);
      const isPlatformOwner = lookup.profile?.role === 'platform_admin';
      const data = await loadPlatformSnapshot(isPlatformOwner);
      setSnapshot(data);
    } finally {
      setIsLoading(false);
    }
  }, [forceDemo]);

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

  const handleCopySql = async (sql: string) => {
    try {
      await navigator.clipboard.writeText(sql);
      showToast('SQL copied to clipboard');
    } catch {
      showToast('Select and copy manually');
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !newTenant.name.trim() || !newTenant.slug.trim()) return;
    try {
      if (snapshot.mode === 'supabase') {
        const created = await createTenantBrandRemote(newTenant);
        let accountNote = '';
        if (newTenant.owner_contact_email.trim() && ownerInitialPassword.trim().length >= 8) {
          try {
            await createStaffAccount({
              email: newTenant.owner_contact_email.trim(),
              password: ownerInitialPassword.trim(),
              full_name: `${newTenant.name.trim()} HQ`,
              role: 'super_admin',
              brand_id: created.id,
            });
            accountNote = ' + HQ login created!';
          } catch (acctErr) {
            accountNote = ` (Brand created; HQ login pending: ${
              acctErr instanceof Error ? acctErr.message : 'deploy manage-staff-user'
            })`;
          }
        }
        showToast(`Created "${newTenant.name}"${accountNote}`);
        setOwnerInitialPassword('');
        setShowCreateModal(false);
        navigate(`/admin?brandId=${created.id}`);
        return;
      } else {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                brands: [
                  {
                    brand: {
                      id: `demo-${Date.now()}`,
                      name: newTenant.name,
                      slug: newTenant.slug,
                      logo_url: null,
                      primary_color: newTenant.primary_color,
                      subscription_plan: newTenant.subscription_plan,
                      monthly_fee_inr: newTenant.monthly_fee_inr,
                      subscription_status: newTenant.subscription_status,
                      max_branches: newTenant.max_branches,
                      owner_contact_email: newTenant.owner_contact_email || null,
                      next_billing_date: new Date(Date.now() + 30 * 86_400_000)
                        .toISOString()
                        .slice(0, 10),
                      created_at: new Date().toISOString(),
                    },
                    branch_count: 1,
                    active_branch_count: 1,
                    online_kiosk_count: 0,
                    menu_item_count: 0,
                    today_orders: 0,
                    orders_30d: 0,
                    revenue_30d: 0,
                    last_seen_at: null,
                  },
                  ...prev.brands,
                ],
              }
            : prev
        );
        setShowCreateModal(false);
        showToast(`Demo brand "${newTenant.name}" added`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create brand');
    }
  };

  const handleUpdateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !editingBrand) return;
    try {
      if (snapshot.mode === 'supabase') {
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
      } else {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                brands: prev.brands.map((entry) =>
                  entry.brand.id === editingBrand.id
                    ? { ...entry, brand: editingBrand }
                    : entry
                ),
              }
            : prev
        );
        setEditingBrand(null);
        showToast('Demo subscription updated');
      }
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
      if (snapshot?.mode === 'supabase') {
        await softDeleteBrandRemote(brand.id);
        await refresh();
      } else {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                brands: prev.brands.filter((e) => e.brand.id !== brand.id),
                trashedBrands: [
                  { ...brand, deleted_at: new Date().toISOString() },
                  ...prev.trashedBrands,
                ],
              }
            : prev
        );
      }
      showToast(`"${brand.name}" moved to 30-day Recycle Bin`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to trash brand');
    }
  };

  const handleRestoreBrand = async (brand: Brand) => {
    try {
      if (snapshot?.mode === 'supabase') {
        await restoreBrandRemote(brand.id);
        await refresh();
      } else {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                trashedBrands: prev.trashedBrands.filter((b) => b.id !== brand.id),
              }
            : prev
        );
      }
      showToast(`Restored "${brand.name}"`);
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
      if (snapshot?.mode === 'supabase') {
        await permanentlyDeleteBrandRemote(brand.id);
        await refresh();
      } else {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                trashedBrands: prev.trashedBrands.filter((b) => b.id !== brand.id),
              }
            : prev
        );
      }
      showToast(`Permanently deleted "${brand.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to permanently delete brand');
    }
  };

  const handlePurgeExpired = async () => {
    if (!window.confirm('Permanently delete all brands & branches older than 30 days in Recycle Bin?')) {
      return;
    }
    try {
      if (snapshot?.mode === 'supabase') {
        const res = await cleanupExpiredTrashRemote();
        showToast(
          `Purged ${res.brands_purged} brand(s) & ${res.branches_purged} branch(es)`
        );
        await refresh();
      } else {
        showToast('No expired items in demo mode');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Purge failed');
    }
  };

  if (isLoading || !snapshot || !kpis) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 text-white">
        <Loader2 className="h-9 w-9 animate-spin text-rose-500" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh overflow-x-clip bg-slate-950 text-white">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-700"
            >
              <ShieldCheck className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold">Platform Owner Console</h1>
                <span
                  className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    snapshot.mode === 'supabase'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {snapshot.mode === 'supabase' ? 'LIVE (platform_admin)' : 'DEMO PREVIEW'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-tenant monitoring, kiosk uptime, billing & plans
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              to="/"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <Home className="h-3.5 w-3.5" />
              Setup Hub
            </Link>
            {profile ? (
              <button
                type="button"
                onClick={async () => {
                  if (supabase) await supabase.auth.signOut();
                  window.location.href = '/login';
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 text-xs font-bold text-rose-300 hover:bg-rose-500/30"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <Link
                to="/login"
                className="inline-flex min-h-[40px] items-center rounded-xl bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-200"
              >
                Owner Login
              </Link>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6">
          {[
            { id: 'brands' as const, label: 'Brands & Billing', icon: Building2 },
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
              className={`inline-flex min-h-[46px] shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 text-sm font-bold transition ${
                tab === id
                  ? 'border-rose-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Helpful onboarding notice if signed in without platform_admin role */}
        {authUser && profile?.role !== 'platform_admin' && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            <div className="font-extrabold text-white">
              Signed in as {authUser.email} — promote to <code>platform_admin</code> to unlock live
              cross-brand control:
            </div>
            <p className="mt-1">
              First run <code>supabase/platform_migration.sql</code> in Supabase SQL Editor, then
              run:
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="block flex-1 overflow-x-auto rounded-lg bg-slate-950 px-3 py-2 font-mono text-[11px] text-amber-300">
                {`insert into public.profiles (id, email, full_name, role, brand_id) values ('${authUser.id}', '${authUser.email}', 'Platform Owner', 'platform_admin', null) on conflict (id) do update set role = 'platform_admin', brand_id = null;`}
              </code>
              <button
                type="button"
                onClick={() =>
                  void handleCopySql(
                    `insert into public.profiles (id, email, full_name, role, brand_id) values ('${authUser.id}', '${authUser.email}', 'Platform Owner', 'platform_admin', null) on conflict (id) do update set role = 'platform_admin', brand_id = null;`
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 font-bold text-white hover:bg-rose-700"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy SQL
              </button>
            </div>
          </div>
        )}

        {snapshot.migrationMissing && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
            Run <code>supabase/platform_migration.sql</code> in your Supabase SQL Editor once to
            enable live subscription tracking and kiosk heartbeat monitoring.
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-bold uppercase text-slate-400">Est. MRR</div>
            <div className="mt-2 text-3xl font-extrabold text-emerald-400">
              {formatCurrency(kpis.mrr)}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {kpis.infraCoveragePct}% of ~₹{MONTHLY_INFRA_COST_INR} Supabase Pro baseline
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-bold uppercase text-slate-400">Customer Brands</div>
            <div className="mt-2 text-3xl font-extrabold text-white">{kpis.totalBrands}</div>
            <div className="mt-1 text-xs text-slate-400">
              {kpis.activeBrands} paying • {kpis.totalBranches} total branches
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-bold uppercase text-slate-400">Online Kiosks</div>
            <div className="mt-2 text-3xl font-extrabold text-sky-400">
              {kpis.onlineKiosks} / {kpis.totalBranches}
            </div>
            <div className="mt-1 text-xs text-slate-400">Heartbeat within last 3 mins</div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="text-xs font-bold uppercase text-slate-400">30-Day Orders</div>
            <div className="mt-2 text-3xl font-extrabold text-amber-300">{kpis.orders30d}</div>
            <div className="mt-1 text-xs text-slate-400">Across all tenant outlets</div>
          </div>
        </section>

        {/* TAB 1: BRANDS & BILLING */}
        {tab === 'brands' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold">All Tenant Brands</h2>
                <p className="text-xs text-slate-400">
                  Onboard new restaurant companies, manage monthly plans, or suspend overdue
                  accounts (pauses their kiosks automatically).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextNum = 1001 + (snapshot?.brands.length ?? 0);
                  setNewTenant((prev) => ({
                    ...prev,
                    first_branch_pin: String(nextNum).padStart(4, '0'),
                  }));
                  setShowCreateModal(true);
                }}
                className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700"
              >
                <Plus className="h-4 w-4" />
                Onboard New Brand
              </button>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-3">Brand</th>
                    <th className="py-2.5 pr-3">Plan & Fee</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3">Branches</th>
                    <th className="py-2.5 pr-3">30d Usage</th>
                    <th className="py-2.5 pr-3">Next Bill</th>
                    <th className="py-2.5 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {snapshot.brands.map((entry) => {
                    const b = entry.brand;
                    const statusStyle =
                      b.subscription_status === 'active'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : b.subscription_status === 'trial'
                          ? 'bg-sky-500/20 text-sky-300'
                          : b.subscription_status === 'past_due'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300';

                    return (
                      <tr key={b.id}>
                        <td className="py-3 pr-3">
                          <div className="font-bold text-white">{b.name}</div>
                          <div className="text-xs text-slate-400">
                            {b.owner_contact_email || b.slug}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-bold capitalize text-slate-100">
                            {b.subscription_plan ?? 'trial'}
                          </div>
                          <div className="text-xs text-emerald-400">
                            {formatCurrency(Number(b.monthly_fee_inr ?? 0))}/mo
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${statusStyle}`}
                          >
                            {b.subscription_status ?? 'trial'}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-xs font-semibold text-slate-300">
                          {entry.branch_count} / {b.max_branches ?? 3}
                          <div className="text-[11px] text-slate-400">
                            {entry.online_kiosk_count} online
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-300">
                          <div className="font-bold">{entry.orders_30d} orders</div>
                          <div className="text-slate-400">
                            {formatCurrency(entry.revenue_30d)} GMV
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-300">
                          {b.next_billing_date || '—'}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={
                                snapshot.mode === 'supabase'
                                  ? `/admin?brandId=${b.id}`
                                  : '/admin?demo=true'
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                            >
                              <Store className="h-3.5 w-3.5" />
                              Manage Brand HQ
                            </Link>
                            <button
                              type="button"
                              onClick={() => setEditingBrand(b)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Plan
                            </button>
                            <button
                              type="button"
                              title="Move to 30-day Recycle Bin"
                              aria-label={`Move ${b.name} to Recycle Bin`}
                              onClick={() => void handleTrashBrand(b)}
                              className="inline-flex items-center rounded-lg bg-slate-800 p-1.5 text-slate-400 hover:bg-rose-900/60 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: KIOSK UPTIME */}
        {tab === 'uptime' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-base font-extrabold">Live Kiosk Heartbeat Monitor</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Every active kiosk box pings Supabase once per minute so you can spot powered-off or
              disconnected branches instantly.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {snapshot.kiosks.map((kiosk) => {
                const state = getUptimeState(kiosk.last_heartbeat_at);
                return (
                  <div
                    key={kiosk.branch_id}
                    className="rounded-2xl border border-slate-800 bg-slate-950 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-rose-400">
                          {kiosk.brand_name}
                        </div>
                        <div className="text-sm font-extrabold text-white">{kiosk.branch_name}</div>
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
                    <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
                      <span>Today: {kiosk.today_orders} orders</span>
                      <Link
                        to={`/kiosk/${kiosk.slug}`}
                        className="inline-flex items-center gap-1 font-bold text-slate-200 hover:text-rose-400"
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
                className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-5"
              >
                <div className="text-sm font-extrabold text-white">{plan.name}</div>
                <div className="mt-2 text-3xl font-extrabold text-rose-400">
                  {plan.monthlyFeeInr === 0 ? 'Free' : formatCurrency(plan.monthlyFeeInr)}
                  {plan.monthlyFeeInr > 0 && (
                    <span className="text-xs font-semibold text-slate-400">/mo</span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-400">{plan.summary}</p>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-300">
                  <li>• Up to {plan.maxBranches} branches included</li>
                  {plan.extraBranchFeeInr > 0 && (
                    <li>• + {formatCurrency(plan.extraBranchFeeInr)} per extra branch</li>
                  )}
                  <li>• Bilingual EN / മലയാളം Kiosk + KDS</li>
                  <li>• PDF & 58mm Bluetooth printing</li>
                </ul>
              </div>
            ))}
          </div>
        )}
        {/* TAB 4: 30-DAY RECYCLE BIN */}
        {tab === 'bin' && (
          <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold">30-Day Recycle Bin</h2>
                <p className="text-xs text-slate-400">
                  Deleted brands and branches stay safely paused for 30 days. Restore anytime, or
                  delete permanently right now.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePurgeExpired()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-500/20 px-3.5 text-xs font-bold text-rose-300 hover:bg-rose-500/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Purge Expired (30d+)
              </button>
            </div>

            {snapshot.trashedBrands.length === 0 && snapshot.trashedBranches.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-500">
                Recycle Bin is empty.
              </div>
            ) : (
              <div className="space-y-4">
                {snapshot.trashedBrands.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Trashed Brands
                    </h3>
                    {snapshot.trashedBrands.map((tb) => {
                      const daysLeft = tb.deleted_at ? daysRemainingInBin(tb.deleted_at) : 30;
                      return (
                        <div
                          key={tb.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3"
                        >
                          <div>
                            <div className="font-bold text-white">{tb.name}</div>
                            <div className="text-xs text-amber-300">
                              {daysLeft} days left before permanent purge
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRestoreBrand(tb)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePermanentDeleteBrand(tb)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600/20 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-600/40"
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
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Trashed Branches
                    </h3>
                    {snapshot.trashedBranches.map((br) => {
                      const daysLeft = daysRemainingInBin(br.deleted_at);
                      return (
                        <div
                          key={br.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3"
                        >
                          <div>
                            <div className="font-bold text-white">
                              {br.name}{' '}
                              <span className="text-xs font-normal text-slate-400">
                                ({br.brand_name})
                              </span>
                            </div>
                            <div className="text-xs text-amber-300">{daysLeft} days left</div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await restoreBranchRemote(br.id);
                                showToast(`Restored "${br.name}"`);
                                await refresh();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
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
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600/20 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-600/40"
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

      {/* Onboard New Brand Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleCreateTenant(e)}
            className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold">Onboard New Customer Brand</h3>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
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
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-rose-500"
              />
              <input
                required
                placeholder="brand-slug"
                value={newTenant.slug}
                onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-slate-400">Brand Color:</label>
              <input
                type="color"
                value={newTenant.primary_color}
                onChange={(e) =>
                  setNewTenant({ ...newTenant, primary_color: e.target.value })
                }
                className="h-9 w-12 cursor-pointer rounded-lg border border-slate-700 bg-slate-950"
              />
              <input
                value={newTenant.primary_color}
                onChange={(e) =>
                  setNewTenant({ ...newTenant, primary_color: e.target.value })
                }
                className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs outline-none"
              />
            </div>
            <input
              type="email"
              placeholder="Owner Email (for HQ login & billing)"
              value={newTenant.owner_contact_email}
              onChange={(e) =>
                setNewTenant({ ...newTenant, owner_contact_email: e.target.value })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-300">
                  Initial HQ Login Password <span className="font-normal text-slate-500">(optional)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setOwnerInitialPassword(generateStrongPassword(12))}
                  className="font-bold text-rose-400 hover:text-rose-300"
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
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs outline-none focus:border-rose-500"
              />
            </div>
            <div className="grid grid-cols-3 items-end gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-400">Plan</label>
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
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2.5 text-xs font-bold outline-none"
                >
                  {SUBSCRIPTION_PLANS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-400">
                  Fee (₹/mo)
                </label>
                <input
                  type="number"
                  placeholder="0"
                  value={newTenant.monthly_fee_inr}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, monthly_fee_inr: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-400">
                  Max Branches
                </label>
                <input
                  type="number"
                  placeholder="2"
                  value={newTenant.max_branches}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, max_branches: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm outline-none"
                />
              </div>
            </div>
            <div className="border-t border-slate-800 pt-3">
              <div className="mb-2 text-xs font-bold text-slate-400">First Branch</div>
              <div className="grid grid-cols-3 items-end gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">
                    Branch Name
                  </label>
                  <input
                    required
                    placeholder="Main Branch"
                    value={newTenant.first_branch_name}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, first_branch_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">
                    URL Slug
                  </label>
                  <input
                    required
                    placeholder="abc-main"
                    value={newTenant.first_branch_slug}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, first_branch_slug: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">
                    4-digit PIN
                  </label>
                  <input
                    placeholder="1001"
                    inputMode="numeric"
                    maxLength={6}
                    value={newTenant.first_branch_pin}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, first_branch_pin: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs outline-none"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700"
            >
              Create Brand & First Branch
            </button>
          </form>
        </div>
      )}

      {/* Edit Subscription Modal */}
      {editingBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleUpdateSubscription(e)}
            className="w-full max-w-md space-y-3.5 rounded-3xl border border-slate-700 bg-slate-900 p-6 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold">{editingBrand.name} — Billing</h3>
              <button type="button" onClick={() => setEditingBrand(null)}>
                <X className="h-5 w-5 text-slate-400" />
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
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs font-bold"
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
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs font-bold"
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
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm"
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
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm"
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
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm"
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
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-xs font-bold text-slate-900 shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {toast}
        </div>
      )}
    </div>
  );
}

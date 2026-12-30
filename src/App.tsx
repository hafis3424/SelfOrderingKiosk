import { useEffect, useMemo, useState } from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Building2,
  Database,
  Loader2,
  LogOut,
  MonitorCheck,
  Printer,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { AdminPage } from './pages/AdminPage';
import { BranchHQPage } from './pages/BranchHQPage';
import { KioskPage } from './pages/KioskPage';
import { KitchenPage } from './pages/KitchenPage';
import { LoginPage } from './pages/LoginPage';
import { PlatformPage } from './pages/PlatformPage';
import { getCurrentAuthAndProfile } from './services/adminService';
import { loadPublicDirectory, verifyBranchPin } from './services/kitchenService';
import {
  useSettingsStore,
  type PairedDeviceMode,
} from './store/useSettingsStore';
import type { Branch, Brand } from './types/database';
import { enterFullscreen } from './utils/fullscreen';

function RootRoute() {
  const { isDevicePaired, pairedBranchSlug, pairedDeviceMode } = useSettingsStore();

  // If this terminal has been paired once, ALWAYS boot straight into its assigned screen
  if (isDevicePaired && pairedBranchSlug) {
    const target =
      pairedDeviceMode === 'kitchen'
        ? `/kitchen/${pairedBranchSlug}`
        : `/kiosk/${pairedBranchSlug}`;
    return <Navigate to={target} replace />;
  }

  return <SetupHubView />;
}

function LegacyAdminRedirect() {
  const location = useLocation();
  return <Navigate to={`/brand-hq${location.search}`} replace />;
}

function LegacyLoginRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const next = params.get('next') ?? '';
  if (next.startsWith('/platform')) {
    return <Navigate to={`/platform/login${location.search}`} replace />;
  }
  if (next.startsWith('/branch-hq')) {
    return <Navigate to={`/branch-hq/login${location.search}`} replace />;
  }
  return <Navigate to={`/brand-hq/login${location.search}`} replace />;
}

function SetupHubView() {
  const navigate = useNavigate();
  const { printerMode, defaultBranchSlug, pairDevice } = useSettingsStore();

  const [activeSession, setActiveSession] = useState<{
    email: string;
    role: string | null;
  } | null>(null);

  const [brands, setBrands] = useState<Brand[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoadingDir, setIsLoadingDir] = useState(true);

  const [selectedBrandId, setSelectedBrandId] = useState('');
  const [selectedBranchSlug, setSelectedBranchSlug] = useState('');
  const [selectedMode, setSelectedMode] = useState<PairedDeviceMode>('kiosk');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [isPairing, setIsPairing] = useState(false);

  useEffect(() => {
    document.title = 'Self-Ordering Kiosk SaaS';
    let active = true;
    void getCurrentAuthAndProfile().then((lookup) => {
      if (!active) return;
      if (lookup.authUser) {
        setActiveSession({
          email: lookup.authUser.email,
          role: lookup.profile?.role ?? null,
        });
      } else {
        setActiveSession(null);
      }
    });
    setIsLoadingDir(true);
    void loadPublicDirectory()
      .then((dir) => {
        if (!active) return;
        setBrands(dir.brands);
        setBranches(dir.branches);

        const matchedBranch = dir.branches.find((b) => b.slug === defaultBranchSlug);
        const initialBrandId =
          matchedBranch?.brand_id ||
          dir.brands[0]?.id ||
          dir.branches[0]?.brand_id ||
          '';
        setSelectedBrandId(initialBrandId);

        const brandBranches = dir.branches.filter((b) => b.brand_id === initialBrandId);
        if (matchedBranch && matchedBranch.brand_id === initialBrandId) {
          setSelectedBranchSlug(matchedBranch.slug);
        } else {
          setSelectedBranchSlug(brandBranches[0]?.slug ?? '');
        }
      })
      .finally(() => {
        if (active) setIsLoadingDir(false);
      });
    return () => {
      active = false;
    };
  }, [defaultBranchSlug]);

  const filteredBranches = useMemo(
    () =>
      selectedBrandId
        ? branches.filter((b) => b.brand_id === selectedBrandId)
        : branches,
    [branches, selectedBrandId]
  );

  const handleBrandChange = (brandId: string) => {
    setSelectedBrandId(brandId);
    setPinError('');
    const nextBranches = branches.filter((b) => b.brand_id === brandId);
    setSelectedBranchSlug(nextBranches[0]?.slug ?? '');
  };

  const handlePairTerminal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchSlug || !pin.trim()) return;
    setIsPairing(true);
    setPinError('');
    try {
      const ok = await verifyBranchPin(selectedBranchSlug, pin.trim());
      if (!ok) {
        setPinError('Invalid branch PIN. Check the PIN inside Brand HQ → Branches.');
        return;
      }
      pairDevice(selectedBranchSlug, selectedMode);
      if (selectedMode === 'kiosk') {
        void enterFullscreen();
        navigate(`/kiosk/${selectedBranchSlug}`, { replace: true });
      } else {
        try {
          sessionStorage.setItem(`kds-pin::${selectedBranchSlug}`, pin.trim());
        } catch {
          // ignore storage restrictions
        }
        navigate(`/kitchen/${selectedBranchSlug}`, { replace: true });
      }
    } finally {
      setIsPairing(false);
    }
  };

  const portals = [
    {
      title: 'Platform Owner',
      route: '/platform',
      badge: 'SaaS Owner',
      description: 'Manage all brands, plans, MRR, kiosk uptime heartbeats & Recycle Bin.',
      icon: ShieldCheck,
    },
    {
      title: 'Brand HQ',
      route: '/brand-hq',
      badge: 'HQ Login',
      description: 'Brand logo & color, Brand Menu Template, create branches, PINs & staff logins.',
      icon: Building2,
    },
    {
      title: 'Branch Manager',
      route: '/branch-hq',
      badge: 'Outlet Login',
      description: 'Branch-only Sold Out toggles, local branch offers & today’s outlet orders.',
      icon: Store,
    },
  ];

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
              isSupabaseConfigured
                ? 'bg-sky-50 text-sky-700 ring-sky-200'
                : 'bg-amber-50 text-amber-800 ring-amber-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            {isSupabaseConfigured ? 'Connected' : 'Setup Required (.env)'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
            <Printer className="h-3.5 w-3.5" />
            Printer: {printerMode === 'pdf' ? 'PDF / System Print' : 'Web Bluetooth'}
          </span>
        </div>

        {activeSession && (
          <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
            <span>
              Signed in: <strong className="font-mono">{activeSession.email}</strong>
              {activeSession.role ? ` (${activeSession.role})` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                if (supabase) void supabase.auth.signOut().then(() => setActiveSession(null));
              }}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
            >
              <LogOut className="h-3 w-3" />
              Sign Out
            </button>
          </div>
        )}
      </div>

      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
        Self-Ordering Kiosk SaaS
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
        Pair a kiosk or kitchen terminal once below, or sign in to your management portal.
      </p>

      {/* First-Time Terminal Pairing (NO public brand directory leaked below!) */}
      <section className="mt-7 rounded-3xl border-2 border-rose-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2.5 text-base font-extrabold text-slate-900">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
            <MonitorCheck className="h-5 w-5" />
          </div>
          <div>
            <div>First-Time Terminal Pairing (Lock This Device)</div>
            <p className="text-xs font-medium text-slate-500">
              Stays locked across power cuts &amp; restarts. Unpair anytime via 5-tap logo + Branch PIN.
            </p>
          </div>
        </div>

        {isLoadingDir ? (
          <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
            Loading brands &amp; branches...
          </div>
        ) : (
          <form
            onSubmit={(e) => void handlePairTerminal(e)}
            className="mt-5 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div>
              <label
                htmlFor="pair-brand"
                className="mb-1 block whitespace-nowrap text-xs font-bold uppercase text-slate-500"
              >
                1. Brand
              </label>
              <select
                id="pair-brand"
                value={selectedBrandId}
                onChange={(e) => handleBrandChange(e.target.value)}
                disabled={brands.length === 0}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none focus:border-rose-500 disabled:opacity-50"
              >
                {brands.length === 0 ? (
                  <option value="">No brands found</option>
                ) : (
                  brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="pair-branch"
                className="mb-1 block whitespace-nowrap text-xs font-bold uppercase text-slate-500"
              >
                2. Branch
              </label>
              <select
                id="pair-branch"
                value={selectedBranchSlug}
                onChange={(e) => {
                  setSelectedBranchSlug(e.target.value);
                  setPinError('');
                }}
                disabled={filteredBranches.length === 0}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none focus:border-rose-500 disabled:opacity-50"
              >
                {filteredBranches.length === 0 ? (
                  <option value="">No active branches</option>
                ) : (
                  filteredBranches.map((b) => (
                    <option key={b.id} value={b.slug}>
                      {b.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="pair-mode"
                className="mb-1 block whitespace-nowrap text-xs font-bold uppercase text-slate-500"
              >
                3. Mode
              </label>
              <select
                id="pair-mode"
                value={selectedMode}
                onChange={(e) => setSelectedMode(e.target.value as PairedDeviceMode)}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none focus:border-rose-500"
              >
                <option value="kiosk">Customer Kiosk</option>
                <option value="kitchen">Kitchen Display</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pair-pin"
                className="mb-1 block whitespace-nowrap text-xs font-bold uppercase text-slate-500"
              >
                4. Branch PIN
              </label>
              <input
                id="pair-pin"
                name="pair-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 font-mono text-base font-extrabold tracking-widest outline-none focus:border-rose-500"
              />
            </div>

            <button
              type="submit"
              disabled={isPairing || !selectedBranchSlug || !pin.trim()}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
            >
              {isPairing ? 'Pairing...' : 'Pair & Launch'}
            </button>
          </form>
        )}
        {pinError && <p className="mt-2 text-xs font-bold text-rose-600">{pinError}</p>}
      </section>

      {/* Clean 3-Portal Sign-In Cards (All Auth-Gated) */}
      <div className="mt-7 grid gap-4 sm:grid-cols-3">
        {portals.map(({ title, route, badge, description, icon: Icon }) => (
          <Link
            key={route}
            to={route}
            className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-rose-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 transition group-hover:bg-rose-600 group-hover:text-white">
                <Icon className="h-5 w-5" />
              </div>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                {badge}
              </span>
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">{title}</h2>
            <p className="mt-1 flex-1 text-sm text-slate-600">{description}</p>
            <p className="mt-3 font-mono text-xs font-semibold text-rose-600">{route}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRoute />} />
      <Route path="/setup" element={<SetupHubView />} />
      <Route path="/kiosk/:branchSlug" element={<KioskPage />} />
      <Route path="/kitchen/:branchSlug" element={<KitchenPage />} />
      <Route path="/platform" element={<PlatformPage />} />
      <Route path="/platform/login" element={<LoginPage portal="platform" />} />
      <Route path="/brand-hq" element={<AdminPage />} />
      <Route path="/brand-hq/login" element={<LoginPage portal="brand" />} />
      <Route path="/branch-hq" element={<BranchHQPage />} />
      <Route path="/branch-hq/login" element={<LoginPage portal="branch" />} />
      <Route path="/admin" element={<LegacyAdminRedirect />} />
      <Route path="/login" element={<LegacyLoginRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

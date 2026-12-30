import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import {
  ChefHat,
  CheckCircle2,
  Database,
  LayoutDashboard,
  Loader2,
  Lock,
  MapPin,
  MonitorCheck,
  Printer,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { APP_CONFIG, isSupabaseConfigured } from './lib/supabase';
import { AdminPage } from './pages/AdminPage';
import { KioskPage } from './pages/KioskPage';
import { KitchenPage } from './pages/KitchenPage';
import { LoginPage } from './pages/LoginPage';
import { PlatformPage } from './pages/PlatformPage';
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

function SetupHubView() {
  const navigate = useNavigate();
  const { printerMode, defaultBranchSlug, pairDevice } = useSettingsStore();

  const [brands, setBrands] = useState<Brand[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoadingDir, setIsLoadingDir] = useState(true);

  const [selectedBrandId, setSelectedBrandId] = useState('');
  const [selectedBranchSlug, setSelectedBranchSlug] = useState(defaultBranchSlug);
  const [selectedMode, setSelectedMode] = useState<PairedDeviceMode>('kiosk');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [isPairing, setIsPairing] = useState(false);

  useEffect(() => {
    document.title = 'Self-Ordering Kiosk SaaS';
    let active = true;
    setIsLoadingDir(true);
    void loadPublicDirectory()
      .then((dir) => {
        if (!active) return;
        setBrands(dir.brands);
        setBranches(dir.branches);

        // Preselect brand matching stored default branch if present, else first brand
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
        } else if (brandBranches[0]) {
          setSelectedBranchSlug(brandBranches[0].slug);
        } else if (dir.branches[0]) {
          setSelectedBranchSlug(dir.branches[0].slug);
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

  // Keep selectedBranchSlug valid whenever user picks a different brand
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
        navigate(`/kitchen/${selectedBranchSlug}`, { replace: true });
      }
    } finally {
      setIsPairing(false);
    }
  };

  const groupedBrands = useMemo(
    () =>
      brands.map((brand) => ({
        brand,
        branches: branches.filter((br) => br.brand_id === brand.id),
      })),
    [brands, branches]
  );

  const previewBranchSlug = selectedBranchSlug || branches[0]?.slug || defaultBranchSlug;

  const modules = [
    {
      title: 'Customer Kiosk',
      route: `/kiosk/${previewBranchSlug}`,
      badge: 'Preview',
      description: 'Bilingual EN / മലയാളം touch ordering, upsells, UPI QR, PDF/BT receipts & 5-tap settings.',
      icon: Store,
    },
    {
      title: 'Kitchen Display (KDS)',
      route: `/kitchen/${previewBranchSlug}`,
      badge: 'Preview',
      description: 'PIN-protected live order board, chime alerts, elapsed timers, and 1-tap status workflow.',
      icon: ChefHat,
    },
    {
      title: 'Brand HQ',
      route: '/admin?demo=true',
      badge: 'HQ',
      description: 'Brand logo/color, Brand Menu Template, branches, PINs, stock toggles & analytics.',
      icon: LayoutDashboard,
    },
    {
      title: 'Platform Owner Console',
      route: '/platform',
      badge: 'SaaS HQ',
      description: 'Manage ALL customer brands, monthly plans/MRR, kiosk uptime heartbeats & billing.',
      icon: ShieldCheck,
    },
    {
      title: 'Staff Login',
      route: '/login',
      badge: 'Auth',
      description: 'Supabase Auth login for platform_admin, super_admin, and branch_manager roles.',
      icon: Lock,
    },
  ];

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          All 6 Milestones Built
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
            isSupabaseConfigured
              ? 'bg-sky-50 text-sky-700 ring-sky-200'
              : 'bg-amber-50 text-amber-800 ring-amber-200'
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          {isSupabaseConfigured ? 'Supabase Connected' : 'Local / Mock Mode'}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
          <Printer className="h-3.5 w-3.5" />
          Printer: {printerMode === 'pdf' ? 'PDF / System Print' : 'Web Bluetooth'}
        </span>
        {APP_CONFIG.demoMode && (
          <span className="inline-flex items-center rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
            DEMO_MODE=true
          </span>
        )}
      </div>

      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
        Self-Ordering Kiosk SaaS
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
        Select your <strong>Brand → Branch → Mode → PIN</strong> once to lock this terminal into
        its fullscreen kiosk across restarts and power cuts.
      </p>

      {/* One-Time Physical Terminal Pairing Card (Cascading Brand -> Branch -> Mode -> PIN) */}
      <section className="mt-7 rounded-3xl border-2 border-rose-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2.5 text-base font-extrabold text-slate-900">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
            <MonitorCheck className="h-5 w-5" />
          </div>
          <div>
            <div>First-Time Terminal Pairing (Lock This Device)</div>
            <p className="text-xs font-medium text-slate-500">
              Stays paired forever across restarts. Unpair anytime via 5-tap logo + Branch PIN.
            </p>
          </div>
        </div>

        {isLoadingDir ? (
          <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
            Loading live brands &amp; branches...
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
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none focus:border-rose-500"
              >
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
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

      {/* Preview Cards */}
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map(({ title, route, badge, description, icon: Icon }) => (
          <Link
            key={route}
            to={route}
            className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-rose-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 transition group-hover:bg-rose-600 group-hover:text-white">
                <Icon className="h-5 w-5" />
              </div>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                {badge}
              </span>
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">{description}</p>
            <p className="mt-3 font-mono text-xs text-rose-600">{route}</p>
          </Link>
        ))}
      </div>

      {/* Live Multi-Brand Directory Grouped by Brand */}
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <MapPin className="h-4 w-4 text-rose-600" />
          Live Brands &amp; Outlets
        </div>
        {isLoadingDir ? (
          <p className="mt-3 text-xs text-slate-500">Loading outlets...</p>
        ) : (
          <div className="mt-3 space-y-4">
            {groupedBrands.map(({ brand, branches: bList }) => (
              <div
                key={brand.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: brand.primary_color || '#E11D48' }}
                  />
                  <h3 className="text-sm font-extrabold text-slate-900">{brand.name}</h3>
                  <span className="font-mono text-xs text-slate-400">/{brand.slug}</span>
                  <span className="ml-auto text-xs font-semibold text-slate-500">
                    {bList.length} {bList.length === 1 ? 'branch' : 'branches'}
                  </span>
                </div>

                {bList.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No active branches yet — add one in Brand HQ.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {bList.map((branch) => (
                      <div
                        key={branch.id}
                        className="rounded-xl border border-slate-200 bg-white p-3"
                      >
                        <div className="text-sm font-bold text-slate-900">{branch.name}</div>
                        <div className="font-mono text-[11px] text-slate-400">/{branch.slug}</div>
                        <div className="mt-2 flex gap-2">
                          <Link
                            to={`/kiosk/${branch.slug}`}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                          >
                            Kiosk
                          </Link>
                          <Link
                            to={`/kitchen/${branch.slug}`}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                          >
                            Kitchen
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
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
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/platform" element={<PlatformPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

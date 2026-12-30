import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import {
  ChefHat,
  CheckCircle2,
  Database,
  LayoutDashboard,
  Lock,
  MapPin,
  MonitorCheck,
  Printer,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { DEMO_BRANCHES } from './data/mockSeed';
import { APP_CONFIG, isSupabaseConfigured } from './lib/supabase';
import { AdminPage } from './pages/AdminPage';
import { KioskPage } from './pages/KioskPage';
import { KitchenPage } from './pages/KitchenPage';
import { LoginPage } from './pages/LoginPage';
import { PlatformPage } from './pages/PlatformPage';
import { loadPublicBranches, verifyBranchPin } from './services/kitchenService';
import type { Branch } from './types/database';
import {
  useSettingsStore,
  type PairedDeviceMode,
} from './store/useSettingsStore';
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

  const [branches, setBranches] = useState<Branch[]>(DEMO_BRANCHES);
  const [selectedBranch, setSelectedBranch] = useState(defaultBranchSlug);
  const [selectedMode, setSelectedMode] = useState<PairedDeviceMode>('kiosk');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [isPairing, setIsPairing] = useState(false);

  useEffect(() => {
    document.title = 'Self-Ordering Kiosk SaaS';
    void loadPublicBranches().then((loaded) => {
      if (loaded.length > 0) setBranches(loaded);
    });
  }, []);

  const handlePairTerminal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setIsPairing(true);
    setPinError('');
    try {
      const ok = await verifyBranchPin(selectedBranch, pin.trim());
      if (!ok) {
        setPinError('Invalid branch PIN (demo default: 1234).');
        return;
      }
      pairDevice(selectedBranch, selectedMode);
      if (selectedMode === 'kiosk') {
        void enterFullscreen();
        navigate(`/kiosk/${selectedBranch}`, { replace: true });
      } else {
        navigate(`/kitchen/${selectedBranch}`, { replace: true });
      }
    } finally {
      setIsPairing(false);
    }
  };

  const modules = [
    {
      title: 'Customer Kiosk',
      route: `/kiosk/${defaultBranchSlug}`,
      badge: 'Preview',
      description: 'Bilingual EN / മലയാളം touch ordering, upsells, UPI QR, PDF/BT receipts & 5-tap settings.',
      icon: Store,
    },
    {
      title: 'Kitchen Display (KDS)',
      route: `/kitchen/${defaultBranchSlug}`,
      badge: 'Preview',
      description: 'PIN-protected live order board, chime alerts, elapsed timers, and 1-tap status workflow.',
      icon: ChefHat,
    },
    {
      title: 'HQ & Branch Admin',
      route: '/admin?demo=true',
      badge: 'Preview',
      description: 'Analytics, branch stock toggles, global menu CRUD, image uploads, and branch setup.',
      icon: LayoutDashboard,
    },
    {
      title: 'Platform Owner Console',
      route: '/platform?demo=true',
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
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-10">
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
        Pair a physical terminal once below so it <strong>always boots straight into its branch kiosk</strong>{' '}
        in fullscreen mode after power-off/on — or use the preview cards for testing.
      </p>

      {/* One-Time Physical Terminal Pairing Card */}
      <section className="mt-7 rounded-3xl border-2 border-rose-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2.5 text-base font-extrabold text-slate-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
            <MonitorCheck className="h-5 w-5" />
          </div>
          <div>
            <div>First-Time Terminal Pairing (Lock This Device)</div>
            <p className="text-xs font-medium text-slate-500">
              Stays paired forever across restarts. Unpair anytime via 5-tap logo + Branch PIN.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handlePairTerminal(e)}
          className="mt-5 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <label
              htmlFor="pair-branch"
              className="mb-1 block text-xs font-bold uppercase text-slate-500"
            >
              Branch
            </label>
            <select
              id="pair-branch"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none focus:border-rose-500"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pair-mode"
              className="mb-1 block text-xs font-bold uppercase text-slate-500"
            >
              Device Mode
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
              Branch PIN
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
              placeholder="1234"
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 font-mono text-base font-extrabold tracking-widest outline-none focus:border-rose-500"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isPairing || !pin.trim()}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
            >
              {isPairing ? 'Pairing...' : 'Pair & Launch'}
            </button>
          </div>
        </form>
        {pinError && <p className="mt-2 text-xs font-bold text-rose-600">{pinError}</p>}
      </section>

      {/* Preview Cards */}
      <div className="mt-7 grid gap-4 sm:grid-cols-2">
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

      {/* Multi-Branch Quick Launchers */}
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <MapPin className="h-4 w-4 text-rose-600" />
          Quick Preview by Branch
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {branches.map((branch) => (
            <div
              key={branch.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="text-sm font-extrabold text-slate-900">{branch.name}</div>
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

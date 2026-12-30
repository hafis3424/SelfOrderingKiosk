import { Link, Navigate, Route, Routes } from 'react-router-dom';
import {
  ChefHat,
  CheckCircle2,
  Database,
  LayoutDashboard,
  Lock,
  MapPin,
  Printer,
  Store,
} from 'lucide-react';
import { DEMO_BRANCHES } from './data/mockSeed';
import { APP_CONFIG, isSupabaseConfigured } from './lib/supabase';
import { AdminPage } from './pages/AdminPage';
import { KioskPage } from './pages/KioskPage';
import { KitchenPage } from './pages/KitchenPage';
import { LoginPage } from './pages/LoginPage';
import { useSettingsStore } from './store/useSettingsStore';

function HomeView() {
  const { printerMode, defaultBranchSlug } = useSettingsStore();

  const modules = [
    {
      title: 'Customer Kiosk',
      route: `/kiosk/${defaultBranchSlug}`,
      badge: 'Ready',
      description: 'Bilingual EN / മലയാളം touch ordering, upsells, UPI QR, PDF/BT receipts & 5-tap settings.',
      icon: Store,
    },
    {
      title: 'Kitchen Display (KDS)',
      route: `/kitchen/${defaultBranchSlug}`,
      badge: 'Ready',
      description: 'PIN-protected live order board, chime alerts, elapsed timers, and 1-tap status workflow.',
      icon: ChefHat,
    },
    {
      title: 'HQ & Branch Admin',
      route: '/admin?demo=true',
      badge: 'Ready',
      description: 'Analytics, branch stock toggles, global menu CRUD, image uploads, and branch setup.',
      icon: LayoutDashboard,
    },
    {
      title: 'Staff Login',
      route: '/login',
      badge: 'Ready',
      description: 'Supabase Auth email & password access for super_admin and branch_manager roles.',
      icon: Lock,
    },
  ];

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-12">
      <div className="mb-8 flex flex-wrap items-center gap-3">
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
          {isSupabaseConfigured ? 'Supabase Connected' : 'Local / Mock Mode (.env not configured)'}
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
      <p className="mt-3 max-w-2xl text-base text-slate-600">
        Multi-branch QSR Self-Ordering Kiosk, Kitchen Display System (KDS), PDF/ESC-POS thermal
        printing, Razorpay Edge Functions, and HQ Admin Dashboard. Open two tabs side by side to
        test Kiosk → Kitchen live!
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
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
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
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
      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <MapPin className="h-4 w-4 text-rose-600" />
          Quick Launch by Branch (Demo Default PIN: 1234)
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {DEMO_BRANCHES.map((branch) => (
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
      <Route path="/" element={<HomeView />} />
      <Route path="/kiosk/:branchSlug" element={<KioskPage />} />
      <Route path="/kitchen/:branchSlug" element={<KitchenPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

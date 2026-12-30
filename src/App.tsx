import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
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
import { KioskPage } from './pages/KioskPage';
import { useSettingsStore } from './store/useSettingsStore';

function HomeView() {
  const { printerMode, defaultBranchSlug } = useSettingsStore();

  const modules = [
    {
      title: 'Customer Kiosk',
      route: `/kiosk/${defaultBranchSlug}`,
      milestone: 'Ready (M2)',
      description: 'Bilingual EN / മലയാളം touch ordering, upsells, UPI QR & Pay at Counter.',
      icon: Store,
    },
    {
      title: 'Kitchen Display (KDS)',
      route: `/kitchen/${defaultBranchSlug}`,
      milestone: 'Milestone 3',
      description: 'Live Supabase Realtime order board, chime alerts, and status workflow.',
      icon: ChefHat,
    },
    {
      title: 'HQ & Branch Admin',
      route: '/admin',
      milestone: 'Milestone 6',
      description: 'Global menu CRUD, image uploads, branch stock toggles, and analytics.',
      icon: LayoutDashboard,
    },
    {
      title: 'Staff Login',
      route: '/login',
      milestone: 'Milestone 6',
      description: 'Supabase Auth email & password access for managers and HQ admins.',
      icon: Lock,
    },
  ];

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-12">
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Milestone 2 Ready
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
        Foundation scaffolded with Vite, React, TypeScript, Tailwind CSS, Zustand, PWA support,
        and Supabase PostgreSQL schema (<code className="rounded bg-slate-100 px-1.5 py-0.5 text-sm">supabase/schema.sql</code>).
        Choose a route placeholder below.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {modules.map(({ title, route, milestone, description, icon: Icon }) => (
          <Link
            key={route}
            to={route}
            className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-rose-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 transition group-hover:bg-rose-600 group-hover:text-white">
                <Icon className="h-5 w-5" />
              </div>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {milestone}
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
          Launch Kiosk by Branch (Multi-Chain Demo)
        </div>
        <div className="mt-3 flex flex-wrap gap-2.5">
          {DEMO_BRANCHES.map((branch) => (
            <Link
              key={branch.id}
              to={`/kiosk/${branch.slug}`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-50 px-4 text-sm font-bold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-600 hover:text-white"
            >
              <span>{branch.name}</span>
              <span className="font-mono text-xs opacity-75">/{branch.slug}</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}

function PlaceholderRoute({
  title,
  milestone,
  description,
}: {
  title: string;
  milestone: string;
  description: string;
}) {
  const { branchSlug } = useParams();

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
        Scheduled for {milestone}
      </span>
      <h1 className="mt-4 text-2xl font-extrabold text-slate-900">{title}</h1>
      {branchSlug && (
        <p className="mt-1 font-mono text-sm text-slate-500">branch: {branchSlug}</p>
      )}
      <p className="mt-3 text-sm text-slate-600">{description}</p>
      <Link
        to="/"
        className="mt-6 inline-flex min-h-[48px] items-center rounded-xl bg-rose-600 px-6 text-sm font-semibold text-white transition hover:bg-rose-700"
      >
        Back to Overview
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeView />} />
      <Route path="/kiosk/:branchSlug" element={<KioskPage />} />
      <Route
        path="/kitchen/:branchSlug"
        element={
          <PlaceholderRoute
            title="Kitchen Display System"
            milestone="Milestone 3"
            description="Realtime order cards, audible new-order alert chime, and one-tap status progression will be built here."
          />
        }
      />
      <Route
        path="/admin"
        element={
          <PlaceholderRoute
            title="HQ & Branch Admin Dashboard"
            milestone="Milestone 6"
            description="Global catalog CRUD, Supabase Storage photo uploads, branch stock toggles, and daily sales analytics will be built here."
          />
        }
      />
      <Route
        path="/login"
        element={
          <PlaceholderRoute
            title="Staff Login"
            milestone="Milestone 6"
            description="Supabase Auth email/password login for super_admin and branch_manager roles will be built here."
          />
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

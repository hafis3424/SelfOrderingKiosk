import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Home,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type LoginPortalKind = 'platform' | 'brand' | 'branch';

interface PortalMeta {
  requiredRole: 'platform_admin' | 'super_admin' | 'branch_manager';
  title: string;
  badge: string;
  subtitle: string;
  homePath: string;
  allowedNextPrefix: string;
  placeholderEmail: string;
  helpNote: string;
  allowForgotPassword: boolean;
  icon: typeof ShieldCheck;
  accentBg: string;
}

const PORTAL_CONFIG: Record<LoginPortalKind, PortalMeta> = {
  platform: {
    requiredRole: 'platform_admin',
    title: 'Platform Owner Sign In',
    badge: 'SaaS Owner',
    subtitle: 'Manage all brands, plans, uptime heartbeats & Recycle Bin.',
    homePath: '/platform',
    allowedNextPrefix: '/platform',
    placeholderEmail: 'owner@yourplatform.com',
    helpNote: 'Restricted to Platform Owner accounts only.',
    allowForgotPassword: true,
    icon: ShieldCheck,
    accentBg: 'bg-rose-600',
  },
  brand: {
    requiredRole: 'super_admin',
    title: 'Brand HQ Sign In',
    badge: 'Brand HQ',
    subtitle: 'Manage your brand logo, menu template, branches, PINs & staff logins.',
    homePath: '/brand-hq',
    allowedNextPrefix: '/brand-hq',
    placeholderEmail: 'manager@yourbrand.com',
    helpNote: 'Need access or forgot your password? Ask the Platform Owner to reset it in Settings (⋮).',
    allowForgotPassword: false,
    icon: Building2,
    accentBg: 'bg-rose-600',
  },
  branch: {
    requiredRole: 'branch_manager',
    title: 'Branch HQ Sign In',
    badge: 'Outlet Manager',
    subtitle: 'Control Sold Out / Available items and local offers for your branch.',
    homePath: '/branch-hq',
    allowedNextPrefix: '/branch-hq',
    placeholderEmail: 'outlet@yourbrand.com',
    helpNote: 'Need access or forgot your password? Ask your Brand HQ manager to reset it in Settings (⋮).',
    allowForgotPassword: false,
    icon: Store,
    accentBg: 'bg-rose-600',
  },
};

function getRoleMeta(role: string | null | undefined): {
  label: string;
  homePath: string;
  loginPath: string;
} {
  if (role === 'platform_admin') {
    return {
      label: 'Platform Owner',
      homePath: '/platform',
      loginPath: '/platform/login',
    };
  }
  if (role === 'super_admin') {
    return {
      label: 'Brand HQ Manager',
      homePath: '/brand-hq',
      loginPath: '/brand-hq/login',
    };
  }
  if (role === 'branch_manager') {
    return {
      label: 'Branch Manager',
      homePath: '/branch-hq',
      loginPath: '/branch-hq/login',
    };
  }
  return {
    label: 'Unassigned Account',
    homePath: '/',
    loginPath: '/brand-hq/login',
  };
}

function getSafeNextPath(raw: string | null, allowedPrefix: string): string | null {
  if (!raw) return null;
  if (raw.startsWith(allowedPrefix)) {
    return raw;
  }
  return null;
}

interface LoginPageProps {
  portal?: LoginPortalKind;
}

export function LoginPage({ portal = 'brand' }: LoginPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const config = PORTAL_CONFIG[portal];
  const Icon = config.icon;
  const nextPath = getSafeNextPath(searchParams.get('next'), config.allowedNextPrefix);

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Active session belonging to a DIFFERENT role — never silently hijack into the wrong portal!
  const [mismatchSession, setMismatchSession] = useState<{
    email: string;
    role: string | null;
  } | null>(null);

  useEffect(() => {
    document.title = `${config.title} — Self-Ordering Kiosk SaaS`;
    setMode('login');
    setError('');
    setInfo('');
    setMismatchSession(null);

    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    void supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!active || !session?.user || !supabase) return;
      const { data: roleRow } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .maybeSingle();
      if (!active) return;

      const userRole = (roleRow?.role as string | undefined) ?? null;
      if (userRole === config.requiredRole) {
        navigate(nextPath || config.homePath, { replace: true });
      } else {
        setMismatchSession({
          email: session.user.email ?? '',
          role: userRole,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [config.homePath, config.requiredRole, config.title, navigate, nextPath]);

  const handleSignOutCurrent = async () => {
    if (supabase) await supabase.auth.signOut();
    setMismatchSession(null);
    setError('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!isSupabaseConfigured || !supabase) {
      setError('Supabase is not configured in .env.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    setIsLoading(true);
    try {
      const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });
      if (signInError) {
        setError(
          signInError.message.toLowerCase().includes('invalid')
            ? `Invalid email or password. Make sure a ${config.badge} login has been created (not just a contact email) and try again.`
            : signInError.message
        );
        return;
      }

      if (!authData.user) {
        setError('Unable to verify account session.');
        return;
      }

      const { data: roleRow } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', authData.user.id)
        .maybeSingle();

      const actualRole = (roleRow?.role as string | undefined) ?? null;

      if (actualRole !== config.requiredRole) {
        await supabase.auth.signOut();
        if (!actualRole) {
          setError('This account does not have a role assigned yet. Contact the Platform Owner.');
          return;
        }
        const meta = getRoleMeta(actualRole);
        setError(
          `This account is a ${meta.label} login. Please sign in at ${meta.loginPath} instead.`
        );
        return;
      }

      setMismatchSession(null);
      navigate(nextPath || config.homePath, { replace: true });
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!isSupabaseConfigured || !supabase) {
      setError('Supabase is not configured in .env.');
      return;
    }
    setIsLoading(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        {
          redirectTo: `${window.location.origin}/${portal === 'platform' ? 'platform' : portal === 'branch' ? 'branch-hq' : 'brand-hq'}/login`,
        }
      );
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setInfo('Password reset link sent! Check your email inbox (and spam folder).');
    } finally {
      setIsLoading(false);
    }
  };

  const mismatchMeta = mismatchSession ? getRoleMeta(mismatchSession.role) : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl sm:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm ${config.accentBg}`}
            >
              <Icon className="h-6 w-6" />
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              {config.badge}
            </span>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 hover:bg-slate-200"
          >
            <Home className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>

        <h1 className="mt-5 text-2xl font-extrabold text-slate-900">
          {mode === 'login' ? config.title : 'Reset Password'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {mode === 'login'
            ? config.subtitle
            : 'Enter your account email and we will send a secure password reset link.'}
        </p>

        {/* Active session belongs to a different portal role */}
        {mismatchSession && mismatchMeta && mode === 'login' && (
          <div className="mt-5 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <p className="font-bold leading-relaxed">
              Currently signed in as <span className="underline">{mismatchMeta.label}</span> (
              <span className="font-mono">{mismatchSession.email}</span>).
            </p>
            <p className="text-amber-800">
              Sign out first to log in to {config.badge}, or return to your active portal.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSignOutCurrent()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-900 px-3.5 font-extrabold text-white hover:bg-amber-950"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out &amp; Switch
              </button>
              {mismatchMeta.homePath !== '/' && (
                <Link
                  to={mismatchMeta.homePath}
                  className="inline-flex min-h-[38px] items-center rounded-xl bg-white px-3.5 font-bold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
                >
                  Open {mismatchMeta.label}
                </Link>
              )}
            </div>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={(e) => void handleLogin(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={config.placeholderEmail}
                  className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 text-sm font-medium outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  Password
                </label>
                {config.allowForgotPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setInfo('');
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 text-sm font-medium outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-extrabold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60 ${config.accentBg}`}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Sign In
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleForgotPassword(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500"
              >
                Account Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reset-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={config.placeholderEmail}
                  className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 text-sm font-medium outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                {error}
              </div>
            )}
            {info && (
              <div className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{info}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
            >
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-slate-200 pt-4 text-center text-[11px] leading-relaxed text-slate-500">
          {config.helpNote}
        </p>
      </div>
    </main>
  );
}

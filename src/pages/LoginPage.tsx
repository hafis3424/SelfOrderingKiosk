import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Home, Loader2, Lock, Mail } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

function getSafeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  if (
    raw.startsWith('/platform') ||
    raw.startsWith('/brand-hq') ||
    raw.startsWith('/branch-hq')
  ) {
    return raw;
  }
  return null;
}

function getRoleHome(role: string | null | undefined): string {
  if (role === 'platform_admin') return '/platform';
  if (role === 'super_admin') return '/brand-hq';
  if (role === 'branch_manager') return '/branch-hq';
  return '/brand-hq';
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get('next'));

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // If already signed in, jump directly to requested portal or role home
  useEffect(() => {
    document.title = 'Sign In — Self-Ordering Kiosk SaaS';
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
      if (roleRow?.role) {
        if (roleRow.role === 'branch_manager') {
          navigate('/branch-hq', { replace: true });
        } else {
          navigate(nextPath || getRoleHome(roleRow.role), { replace: true });
        }
      }
    });
    return () => {
      active = false;
    };
  }, [navigate, nextPath]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!isSupabaseConfigured || !supabase) {
      setError('Supabase is not configured in .env.');
      return;
    }

    setIsLoading(true);
    try {
      const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      if (authData.user) {
        const { data: roleRow } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', authData.user.id)
          .maybeSingle();
        if (roleRow?.role === 'branch_manager') {
          navigate('/branch-hq', { replace: true });
          return;
        }
        navigate(nextPath || getRoleHome(roleRow?.role), { replace: true });
        return;
      }
      navigate('/brand-hq', { replace: true });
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
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setInfo('Password reset link sent! Check your email inbox (and spam folder).');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl sm:p-8">
        <div className="flex items-center justify-between">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-sm">
            <Lock className="h-6 w-6" />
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
          {mode === 'login' ? 'Account Sign In' : 'Reset Password'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {mode === 'login'
            ? 'Sign in as Platform Owner, Brand HQ, or Branch Manager.'
            : 'Enter your account email and we will send a secure password reset link.'}
        </p>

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
                  placeholder="name@yourbrand.com"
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
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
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
                  placeholder="owner@yourbrand.com"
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
          Need access? Ask your Brand HQ manager or Platform Owner to create or reset your login
          inside Settings (⋮).
        </p>
      </div>
    </main>
  );
}

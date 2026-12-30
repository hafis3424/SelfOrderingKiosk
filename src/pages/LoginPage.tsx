import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Home, Loader2, Lock, Mail } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!isSupabaseConfigured || !supabase) {
      setError('Supabase is not configured in .env. Use Demo Preview below.');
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
        if (roleRow?.role === 'platform_admin') {
          navigate('/platform');
          return;
        }
      }
      navigate('/admin');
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
          {mode === 'login' ? 'Staff & HQ Login' : 'Reset Password'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {mode === 'login' ? (
            <>
              Sign in for <code>platform_admin</code>, <code>super_admin</code>, or{' '}
              <code>branch_manager</code> access.
            </>
          ) : (
            'Enter your account email and we will send a secure password reset link.'
          )}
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
                  placeholder="admin@yourbrand.com"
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

        <div className="mt-6 border-t border-slate-200 pt-5">
          <button
            type="button"
            onClick={() => navigate('/admin?demo=true')}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 text-xs font-extrabold text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
          >
            <Eye className="h-4 w-4" />
            Open Admin Demo Preview (No Login Required)
          </button>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
            Forgot a client password? Admins can also reset passwords instantly from{' '}
            <strong>Brand &amp; Staff</strong> inside <code>/admin</code>.
          </p>
        </div>
      </div>
    </main>
  );
}

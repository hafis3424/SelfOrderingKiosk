import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Home, Loader2, Lock, Mail } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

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

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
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

        <h1 className="mt-5 text-2xl font-extrabold text-slate-900">Staff & HQ Login</h1>
        <p className="mt-1 text-sm text-slate-500">
          Sign in with your Supabase Auth account for <code>super_admin</code> or{' '}
          <code>branch_manager</code> access.
        </p>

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
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500"
            >
              Password
            </label>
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
            Demo Preview edits stay in memory for testing. To persist real HQ/branch changes, add
            your first user in Supabase <strong>Authentication → Users</strong> and link a row in{' '}
            <code>profiles</code>.
          </p>
        </div>
      </div>
    </main>
  );
}

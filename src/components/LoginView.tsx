import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Compass,
  GraduationCap,
  Loader2,
  Lock,
  ShieldCheck,
  Target,
  User,
} from 'lucide-react';
import { apiFetch, publicFetch, setMemorySessionToken } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { AuthUser, UserRole } from '../types/academic.ts';

interface LoginViewProps {
  onAuthenticated: (user: AuthUser) => void;
}

const LOGIN_HERO_IMAGE = '/src/assets/images/academic_library_split_1798557525146.jpg';

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('admin');

  // First-run admin setup fields
  const [setupFullName, setSetupFullName] = useState('System Administrator');
  const [setupEmail, setSetupEmail] = useState('admin@college.edu');
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupPassword, setSetupPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    publicFetch<{ needsAdminSetup: boolean }>('/api/auth/status')
      .then((res) => {
        setNeedsAdminSetup(res.needsAdminSetup);
      })
      .catch(() => {
        setNeedsAdminSetup(false);
      });
  }, []);

  const handleCredentialLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await publicFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          password,
          role,
        }),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupPassword.length < 6) {
      setError('Choose a password with at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await publicFetch<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({
          username: setupUsername.trim(),
          fullName: setupFullName.trim(),
          email: setupEmail.trim(),
          password: setupPassword,
        }),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      setMemorySessionToken(null);
      await signInWithGoogle();
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.';
      setError(msg.replace('Firebase: ', ''));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12">
      {/* Left institutional showcase column */}
      <div className="relative hidden overflow-hidden bg-navy-900 lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7">
        {!imgFailed ? (
          <img
            src={LOGIN_HERO_IMAGE}
            alt="Modern university research library atrium at dusk"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-navy-950 via-navy-900 to-teal-700" />
        )}

        {/* Measured contrast scrim for crisp readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#091a2b]/95 via-[#0f2942]/80 to-[#0f2942]/60" />

        <div className="relative z-10 flex items-center gap-3 p-10 xl:p-14">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <span className="font-display text-xl font-bold tracking-tight text-white">
            ScholaGap
          </span>
        </div>

        <div className="relative z-10 max-w-2xl px-10 pb-12 xl:px-14 xl:pb-16">
          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
            Academic Knowledge Gap Detection and Personalized Learning Recovery System
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-200">
            Analyze individual student performance across internal and semester assessments, surface
            subject- and topic-level learning gaps per Student ID, and guide recovery through
            structured faculty-reviewed plans.
          </p>

          <div className="mt-10 grid grid-cols-1 gap-6 border-t border-white/15 pt-8 sm:grid-cols-3">
            <div>
              <BarChart3 className="h-5 w-5 text-teal-400" />
              <h2 className="mt-3 text-sm font-semibold text-white">Academic Analytics</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Subject, department, and semester trend insights built from uploaded records.
              </p>
            </div>
            <div>
              <Target className="h-5 w-5 text-teal-400" />
              <h2 className="mt-3 text-sm font-semibold text-white">Knowledge Gap Detection</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Individual diagnosis using admin-configurable marks thresholds.
              </p>
            </div>
            <div>
              <Compass className="h-5 w-5 text-teal-400" />
              <h2 className="mt-3 text-sm font-semibold text-white">Personalized Recovery</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Targeted revision activities linked directly to each student’s weak subjects.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right sign-in column */}
      <div className="flex min-h-screen flex-col justify-center px-6 py-10 sm:px-12 lg:col-span-6 lg:px-14 xl:col-span-5 xl:px-16">
        <div className="mx-auto w-full max-w-md">
          {/* Mobile brand header */}
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold text-navy-900">ScholaGap</span>
          </div>

          <div className="mb-7">
            <h2 className="font-display text-2xl font-bold tracking-tight text-navy-900">
              {mode === 'setup' ? 'Initialize Admin Account' : 'Sign in to your portal'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {mode === 'setup'
                ? 'Set the first administrator password to enable role-based sign-in.'
                : 'Select your role and enter your academic credentials to continue.'}
            </p>
          </div>

          {needsAdminSetup && (
            <div className="mb-6 flex gap-1 rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                Role Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  setError(null);
                }}
                className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === 'setup'
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                First-Run Admin Setup
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {mode === 'setup' ? (
            <form onSubmit={handleAdminSetup} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="setup-name">
                  Full Name
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={setupFullName}
                  onChange={(e) => setSetupFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="setup-user">
                    Username
                  </label>
                  <input
                    id="setup-user"
                    type="text"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="setup-email">
                    Email
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    required
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="setup-pass">
                  Choose Admin Password
                </label>
                <input
                  id="setup-pass"
                  type="password"
                  required
                  minLength={6}
                  placeholder="Minimum 6 characters"
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Claim Admin Account &amp; Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleCredentialLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="login-role">
                  User Role
                </label>
                <div className="relative">
                  <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select
                    id="login-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full appearance-none rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  >
                    <option value="admin">Admin</option>
                    <option value="faculty">Faculty</option>
                    <option value="student">Student</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="login-username">
                  {role === 'student' ? 'Username or Student ID' : 'Username or Email'}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    placeholder={
                      role === 'student'
                        ? 'e.g. S001'
                        : role === 'faculty'
                          ? 'e.g. faculty1'
                          : 'e.g. admin'
                    }
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="login-password">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign In
              </button>
            </form>
          )}

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-500">or continue with</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading}
            className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {googleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-navy-900" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            Sign in with Google
          </button>

          <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">
            Student accounts are isolated by Student ID. Faculty and Admin credentials can be
            issued inside the management workspace.
          </p>
        </div>
      </div>
    </div>
  );
}

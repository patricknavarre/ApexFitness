'use client';

import { useEffect, useState, Suspense } from 'react';
import { signIn, getSession } from 'next-auth/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PWA_SESSION_STORAGE_KEY } from '@/lib/pwa-session';
import { afterAuthPath, cleanRoomCode, withRoom } from '@/lib/ride/room-code';
import { AppCard } from '@/components/ui/AppCard';
import { AppButton } from '@/components/ui/AppButton';

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const searchParams = useSearchParams();
  const room = cleanRoomCode(searchParams.get('room'));
  const destination = afterAuthPath(room);
  const registered = searchParams.get('registered');
  const sessionRedirect = searchParams.get('session') === 'redirect';
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;

    async function checkExisting() {
      try {
        const session = await getSession();
        if (cancelled) return;
        if (session?.user) {
          window.location.replace(destination);
          return;
        }
      } catch {
        /* ignore */
      }

      try {
        if (!window.localStorage.getItem(PWA_SESSION_STORAGE_KEY)) return;
      } catch {
        return;
      }
      if (cancelled) return;
      setRestoring(true);
      // Keepalive should navigate to /dashboard on success; hide banner if not.
      timer = window.setTimeout(() => {
        if (!cancelled) setRestoring(false);
      }, 6000);
    }

    void checkExisting();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [destination]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await signIn('credentials', {
        email,
        password,
        redirect: false,
        callbackUrl: destination,
      });
      setLoading(false);
      if (res?.error) {
        setError('Invalid email or password.');
        return;
      }
      const session = await getSession();
      if (session?.user) {
        try {
          const tokenRes = await fetch('/api/auth/pwa-token', { credentials: 'include' });
          if (tokenRes.ok) {
            const body = (await tokenRes.json()) as { token?: string };
            if (body.token) {
              window.localStorage.setItem(PWA_SESSION_STORAGE_KEY, body.token);
            }
          }
        } catch {
          /* backup is optional; the dashboard keepalive retries */
        }
        window.location.href = res?.url || destination;
        return;
      }
      setError(
        'Sign-in succeeded but session wasn’t set. In Vercel: set NEXTAUTH_URL to your exact app URL (e.g. https://apex-fitness-ecru.vercel.app) and NEXTAUTH_SECRET, then in Project Settings → Environment Variables turn OFF "Automatically expose System Environment Variables" so your NEXTAUTH_URL is used. Redeploy after saving.'
      );
    } catch {
      setLoading(false);
      setError('Something went wrong. Check your connection and try again.');
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 relative z-10">
      <div className="w-full max-w-md space-y-4">
        {restoring && (
          <div className="bg-card border border-border rounded-card p-4">
            <p className="font-sans text-sm text-text">Restoring your session…</p>
          </div>
        )}
        {sessionRedirect && !restoring && (
          <div className="bg-accent2/20 border border-accent2 rounded-card p-4">
            <p className="font-sans text-accent2 text-sm font-medium mb-1">Session could not be verified</p>
            <p className="font-sans text-accent2/90 text-sm">
              This often happens when returning to the app or on mobile if auth env vars are not set on Vercel.
            </p>
            <p className="font-sans text-accent2/90 text-sm mt-2">
              <strong>Fix:</strong> In Vercel → Project → Settings → Environment Variables, add <strong>NEXTAUTH_URL</strong> = your app URL (e.g. <code className="bg-bg3 px-1 rounded">https://ness-ecru.vercel.app</code>) and <strong>NEXTAUTH_SECRET</strong> (run <code className="bg-bg3 px-1 rounded">openssl rand -base64 32</code>). Save, then redeploy.
            </p>
          </div>
        )}
        <AppCard padding="lg" className="p-8">
          <h1 className="font-display text-3xl text-accent uppercase tracking-wide text-center">
            Sign in
          </h1>
          {room && (
            <p className="font-sans text-tan text-sm text-center mt-2">
              Sign in to join group ride <strong>{room}</strong>.
            </p>
          )}
          {registered && (
            <p className="font-sans text-accent text-sm text-center mt-2">
              Account created. Sign in below.
            </p>
          )}
          {error && (
            <p className="font-sans text-accent2 text-sm text-center mt-2">{error}</p>
          )}
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block font-sans text-sm text-muted mb-1">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label htmlFor="password" className="block font-sans text-sm text-muted mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <AppButton type="submit" disabled={loading} className="w-full py-3">
              {loading ? 'Signing in…' : 'Sign in'}
            </AppButton>
          </form>
          <div className="mt-4 flex items-center gap-4">
            <span className="flex-1 h-px bg-border" />
            <span className="font-sans text-muted text-sm">or</span>
            <span className="flex-1 h-px bg-border" />
          </div>
          <AppButton
            variant="secondary"
            className="w-full mt-4 py-3 font-medium normal-case tracking-normal"
            onClick={() => signIn('google', { callbackUrl: destination })}
          >
            Continue with Google
          </AppButton>
          <p className="font-sans text-muted text-sm text-center mt-6">
            Don&apos;t have an account?{' '}
            <Link href={withRoom('/auth/signup', room)} className="text-accent hover:underline">
              Sign up
            </Link>
          </p>
        </AppCard>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <div className="bg-card border border-border rounded-card p-8 w-full max-w-md animate-pulse h-80" />
      </main>
    }>
      <LoginForm />
    </Suspense>
  );
}

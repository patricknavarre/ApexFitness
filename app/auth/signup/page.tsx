'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { afterAuthPath, cleanRoomCode, withRoom } from '@/lib/ride/room-code';
import { AppCard } from '@/components/ui/AppCard';
import { AppButton } from '@/components/ui/AppButton';

const GOALS = [
  'lose weight',
  'build muscle',
  'improve endurance',
  'general fitness',
];

function SignupForm() {
  const router = useRouter();
  const room = cleanRoomCode(useSearchParams().get('room'));
  const destination = afterAuthPath(room);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    age: '',
    sex: '',
    heightIn: '',
    weightLbs: '',
    goal: '',
  });

  function update(f: string, value: string) {
    setForm((prev) => ({ ...prev, [f]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name || undefined,
          email: form.email,
          password: form.password,
          age: form.age ? Number(form.age) : undefined,
          sex: form.sex || undefined,
          heightCm: form.heightIn ? Number(form.heightIn) * 2.54 : undefined,
          weightKg: form.weightLbs ? Number(form.weightLbs) / 2.205 : undefined,
          goal: form.goal || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Sign up failed.');
        setLoading(false);
        return;
      }
      const signInRes = await signIn('credentials', {
        email: form.email,
        password: form.password,
        redirect: false,
        callbackUrl: destination,
      });
      if (signInRes?.url) {
        window.location.href = signInRes.url;
        return;
      }
      if (!signInRes?.error && !signInRes?.url) {
        window.location.href = destination;
        return;
      }
      router.push(withRoom('/auth/login?registered=1', room));
    } catch {
      setError('Something went wrong.');
    }
    setLoading(false);
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 relative z-10">
      <div className="w-full max-w-md">
        <AppCard padding="lg" className="p-8">
          <h1 className="font-display text-3xl text-accent uppercase tracking-wide text-center">
            {room ? 'Join the ride' : 'Create account'}
          </h1>
          {room && (
            <p className="font-sans text-tan text-sm text-center mt-2">
              You&apos;re invited to group ride <strong>{room}</strong>. Create a
              free account and we&apos;ll take you straight to the lobby. Only
              email and password are required.
            </p>
          )}
          <AppButton
            href={withRoom('/auth/login', room)}
            variant="secondary"
            className="w-full mt-5 py-3 font-medium normal-case tracking-normal"
          >
            Already have an account? Log in
          </AppButton>
          {error && (
            <p className="font-sans text-accent2 text-sm text-center mt-2">{error}</p>
          )}
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block font-sans text-sm text-muted mb-1">Name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label className="block font-sans text-sm text-muted mb-1">Email *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                required
                className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label className="block font-sans text-sm text-muted mb-1">Password * (min 8)</label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                required
                minLength={8}
                className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-sans text-sm text-muted mb-1">Age</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={form.age}
                  onChange={(e) => update('age', e.target.value)}
                  className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div>
                <label className="block font-sans text-sm text-muted mb-1">Sex</label>
                <select
                  value={form.sex}
                  onChange={(e) => update('sex', e.target.value)}
                  className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="">—</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-sans text-sm text-muted mb-1">Height (in)</label>
                <input
                  type="number"
                  min={1}
                  placeholder="e.g. 70"
                  value={form.heightIn}
                  onChange={(e) => update('heightIn', e.target.value)}
                  className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div>
                <label className="block font-sans text-sm text-muted mb-1">Weight (lbs)</label>
                <input
                  type="number"
                  min={1}
                  placeholder="e.g. 165"
                  value={form.weightLbs}
                  onChange={(e) => update('weightLbs', e.target.value)}
                  className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>
            <div>
              <label className="block font-sans text-sm text-muted mb-1">Primary goal</label>
              <select
                value={form.goal}
                onChange={(e) => update('goal', e.target.value)}
                className="w-full bg-bg2 border border-border rounded-card px-4 py-3 font-sans text-text focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="">—</option>
                {GOALS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <AppButton type="submit" disabled={loading} className="w-full py-3">
              {loading ? 'Creating account…' : 'Sign up'}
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
        </AppCard>
      </div>
    </main>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center">
          <div className="bg-card border border-border rounded-card p-8 w-full max-w-md animate-pulse h-80" />
        </main>
      }
    >
      <SignupForm />
    </Suspense>
  );
}

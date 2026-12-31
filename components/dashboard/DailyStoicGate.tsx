'use client';

import { useEffect, useState } from 'react';
import type { DailyStoicResponse } from '@/lib/daily-stoic';
import { DailyStoicModal } from '@/components/daily-stoic/DailyStoicModal';

const STORAGE_KEY = 'apex-daily-stoic-seen';

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function isMeditationResponse(data: unknown): data is DailyStoicResponse {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  return (
    typeof d.title === 'string' &&
    typeof d.quote === 'string' &&
    typeof d.reflection === 'string' &&
    typeof d.dateLabel === 'string'
  );
}

export function DailyStoicGate() {
  const [meditation, setMeditation] = useState<DailyStoicResponse | null>(null);

  useEffect(() => {
    // Friends following a group-ride invite go straight to the lobby; it can wait.
    if (new URLSearchParams(window.location.search).has('room')) return;

    const today = todayKey();
    try {
      if (localStorage.getItem(STORAGE_KEY) === today) return;
    } catch {
      return;
    }

    let cancelled = false;

    fetch('/api/daily-stoic')
      .then((res) => {
        if (!res.ok) return null;
        return res.json() as Promise<DailyStoicResponse>;
      })
      .then((data) => {
        if (!cancelled && data && isMeditationResponse(data)) setMeditation(data);
      })
      .catch(() => {
        // silently skip if fetch fails
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handleDismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, todayKey());
    } catch {
      // ignore storage errors
    }
    setMeditation(null);
  }

  if (!meditation) return null;

  return <DailyStoicModal meditation={meditation} onDismiss={handleDismiss} />;
}

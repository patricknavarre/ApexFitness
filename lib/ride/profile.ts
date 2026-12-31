export type RiderProfile = { name: string; color: number };

/** Clamp untrusted input to a number in range. */
export const num = (v: unknown, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

export function cleanProfile(p: unknown): RiderProfile {
  const o = (p ?? {}) as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 14) : '';
  return { name: name || 'Rider', color: Math.floor(num(o.color, 0, 7)) };
}

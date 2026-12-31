import { getRideCourse } from './courses';

/** Faster than this averaged over a whole course isn't a bike ride (108 km/h). */
const MAX_AVG_MS = 30;
const MAX_FINISH_SECONDS = 12 * 60 * 60;

/** A believable finish time in seconds (one decimal), or undefined. */
export function cleanFinishSeconds(
  courseId: unknown,
  seconds: unknown,
  distanceMeters: unknown
): number | undefined {
  const course = typeof courseId === 'string' ? getRideCourse(courseId) : null;
  if (!course || typeof seconds !== 'number' || !Number.isFinite(seconds)) return undefined;
  if (typeof distanceMeters !== 'number' || distanceMeters < course.lengthMeters - 1) return undefined;
  if (seconds < course.lengthMeters / MAX_AVG_MS || seconds > MAX_FINISH_SECONDS) return undefined;
  return Math.round(seconds * 10) / 10;
}

export function formatFinish(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const h = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const s = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Real trainers first, fastest first; mock times follow, unranked. */
export function rankFinishes<T extends { seconds: number; mock: boolean }>(
  rows: T[]
): (T & { rank: number | null })[] {
  let n = 0;
  return [...rows]
    .sort((a, b) => Number(a.mock) - Number(b.mock) || a.seconds - b.seconds)
    .map((r) => ({ ...r, rank: r.mock ? null : ++n }));
}

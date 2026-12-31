'use client';

import { useEffect, useState } from 'react';
import { colorCss } from '@/lib/cycling/world3d/colors';
import { getRideCourse } from '@/lib/ride/courses';
import { formatFinish, rankFinishes } from '@/lib/ride/finish';

export type FinishRow = {
  id: string;
  name: string;
  color: number;
  seconds: number;
  mock: boolean;
  you: boolean;
};

type BestRow = Omit<FinishRow, 'id'> & { rank: number | null; at: string | null };

function Row({
  rank,
  row,
  note,
}: {
  rank: number | null;
  row: { name: string; color: number; seconds: number; mock: boolean; you: boolean };
  note?: string;
}) {
  return (
    <li className="flex items-center gap-3 py-2 font-sans text-sm">
      <span className={`w-5 text-right font-mono ${rank === 1 ? 'text-accent' : 'text-muted'}`}>
        {rank ?? '–'}
      </span>
      <span
        className="h-3.5 w-3.5 rounded-full shrink-0"
        style={{ background: colorCss(row.color) }}
        aria-hidden
      />
      <span className={`flex-1 truncate ${row.you ? 'text-accent font-medium' : 'text-text'}`}>
        {row.name}
        {row.you ? ' (you)' : ''}
        {row.mock ? <span className="text-muted font-normal"> · mock trainer</span> : null}
      </span>
      {note ? <span className="text-xs text-muted">{note}</span> : null}
      <span className="font-mono text-text">{formatFinish(row.seconds)}</span>
    </li>
  );
}

/** Finish order for the group ride that is on now, or has just ended. */
export function GroupResults({
  courseId,
  rows,
  stillRiding,
}: {
  courseId: string;
  rows: FinishRow[];
  stillRiding: string[];
}) {
  if (!rows.length) return null;
  const ranked = rankFinishes(rows);
  const first = ranked[0]!;
  return (
    <div className="rounded-card border border-accent/35 bg-bg2 px-4 py-3" role="status">
      <h3 className="font-display text-lg text-accent uppercase tracking-wide">
        Ride results · {getRideCourse(courseId)?.name}
      </h3>
      <ol className="divide-y divide-border/60">
        {ranked.map((r) => (
          <Row
            key={r.id}
            rank={r.rank}
            row={r}
            note={
              r.rank != null && r.rank > 1
                ? `+${(r.seconds - first.seconds).toFixed(1)}s`
                : undefined
            }
          />
        ))}
      </ol>
      {stillRiding.length ? (
        <p className="font-sans text-xs text-muted pt-2">Still riding: {stillRiding.join(', ')}</p>
      ) : null}
    </div>
  );
}

/** Everyone's best saved time on one course. */
export function CourseLeaderboard({
  courseId,
  refresh,
}: {
  courseId: string;
  /** Change this to load again, e.g. after saving a ride. */
  refresh: string;
}) {
  const [loaded, setLoaded] = useState<{ courseId: string; rows: BestRow[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    setFailed(false);
    fetch(`/api/workout/ride/leaderboard?courseId=${encodeURIComponent(courseId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => !gone && setLoaded(d))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [courseId, refresh]);

  const rows = loaded?.courseId === courseId ? loaded.rows : null;
  return (
    <section className="rounded-card border border-border bg-card p-4 md:p-6">
      <h2 className="font-display text-lg text-accent uppercase tracking-wide">
        Leaderboard · {getRideCourse(courseId)?.name}
      </h2>
      <p className="font-sans text-xs text-muted mt-1 mb-2">
        Best times for you and friends you’ve ridden with. Finish the course, then End &amp; save.
      </p>
      {failed ? (
        <p className="font-sans text-sm text-accent2">Couldn’t load the leaderboard.</p>
      ) : !rows ? (
        <p className="font-sans text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="font-sans text-sm text-text">No times yet. Set the first one.</p>
      ) : (
        <ol className="divide-y divide-border/60">
          {rows.map((r, i) => (
            <Row
              key={i}
              rank={r.rank}
              row={r}
              note={
                r.at
                  ? new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                  : undefined
              }
            />
          ))}
        </ol>
      )}
    </section>
  );
}

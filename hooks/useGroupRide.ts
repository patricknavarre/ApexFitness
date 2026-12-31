'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorldRider } from '@/lib/cycling/world3d/engine';
import {
  GroupRoom,
  type GoSignal,
  type RidePresence,
  type RiderProfile,
  type RoomEvents,
  type RoomState,
} from '@/lib/ride/group-room';

type Heard = Record<string, { p: RidePresence; at: number }>;

/** Side-by-side places across the road, the same on every rider's screen. */
export function laneFor(ids: string[], id: string): number {
  const sorted = [...ids].sort();
  const n = sorted.length;
  if (n < 2) return 1.3;
  const gap = Math.min(1.25, 6.6 / (n - 1));
  return (Math.max(0, sorted.indexOf(id)) - (n - 1) / 2) * gap;
}

export function useGroupRide(onGo: (go: GoSignal) => void) {
  const roomRef = useRef<GroupRoom | null>(null);
  const attemptRef = useRef(0);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [heard, setHeard] = useState<Heard>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const onGoRef = useRef(onGo);
  onGoRef.current = onGo;

  const connect = useCallback(async (make: (ev: RoomEvents) => Promise<GroupRoom>) => {
    if (roomRef.current) return;
    const attempt = ++attemptRef.current;
    const current = () => attempt === attemptRef.current;
    setBusy(true);
    setNotice('');
    try {
      const made = await make({
        onState: (s) => current() && setRoom(s),
        onPresence: (all) => {
          if (!current()) return;
          const now = performance.now();
          setHeard((prev) =>
            Object.fromEntries(
              Object.entries(all).map(([id, p]) => {
                // The host repeats old news; only a real change is fresh.
                const old = prev[id];
                const same =
                  old && old.p.rid === p.rid && old.p.d === p.d && old.p.v === p.v && old.p.paused === p.paused && old.p.f === p.f;
                return [id, same ? old : { p, at: now }];
              })
            )
          );
        },
        onGo: (go) => current() && onGoRef.current(go),
        onClosed: (reason) => {
          if (!current()) return;
          roomRef.current = null;
          setRoom(null);
          setHeard({});
          setNotice(reason);
        },
      });
      if (!current()) {
        made.leave();
        return;
      }
      roomRef.current = made;
    } catch (e) {
      if (current()) {
        setRoom(null);
        setNotice(e instanceof Error ? e.message : 'Could not connect.');
      }
    } finally {
      if (current()) setBusy(false);
    }
  }, []);

  const open = useCallback(
    (me: RiderProfile, courseId: string | null) =>
      connect((ev) => GroupRoom.open(me, courseId, ev)),
    [connect]
  );
  const join = useCallback(
    (code: string, me: RiderProfile) => connect((ev) => GroupRoom.join(code, me, ev)),
    [connect]
  );
  const leave = useCallback(() => {
    attemptRef.current++;
    roomRef.current?.leave();
    roomRef.current = null;
    setRoom(null);
    setHeard({});
    setBusy(false);
    setNotice('');
  }, []);

  useEffect(() => {
    // A closed tab should leave at once, not after the timeout.
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [leave]);

  /** Everyone else to draw: the line-up in the lobby, or whoever started with us. */
  function othersFor(rideId: string | null): WorldRider[] {
    if (!room) return [];
    const inScene = Object.entries(room.riders).filter(([id, r]) => {
      if (id === room.selfId) return true;
      if (!rideId) return !r.out;
      const h = heard[id];
      return r.out && (!h || h.p.rid === rideId);
    });
    const ids = inScene.map(([id]) => id);
    return inScene
      .filter(([id]) => id !== room.selfId)
      .map(([id, r]) => {
        const h = rideId ? heard[id] : undefined;
        return {
          id,
          name: r.name,
          color: r.color,
          d: h?.p.d ?? 0,
          at: h?.at ?? 0,
          v: h?.p.v ?? 0,
          cadence: h?.p.c ?? 0,
          moving: Boolean(h && !h.p.paused && h.p.v > 1),
          lane: laneFor(ids, id),
          finished: h?.p.f ?? null,
        };
      });
  }

  return { room, heard, roomRef, busy, notice, open, join, leave, othersFor };
}

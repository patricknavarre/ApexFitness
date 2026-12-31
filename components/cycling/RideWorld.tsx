'use client';

import { useEffect, useRef, useState } from 'react';
import { RideWorldFlat } from '@/components/cycling/RideWorldFlat';
import type {
  CameraMode,
  RideEngine,
  WorldInput,
  WorldRider,
} from '@/lib/cycling/world3d/engine';
import { colorCss } from '@/lib/cycling/world3d/colors';
import { formatFinish } from '@/lib/ride/finish';
import {
  formatSpeed,
  HR_ZONE_GLOW,
  type HrZone,
  type SpeedUnit,
} from '@/lib/ride/stats';

const STOP_SPEED_KMH = 2;
const STOP_CADENCE_RPM = 25;
const CAMERA_KEY = 'apex.ride.camera';
const CAMERAS: { id: CameraMode; label: string }[] = [
  { id: 'chase', label: 'Chase' },
  { id: 'bars', label: 'Handlebars' },
  { id: 'front', label: 'Front' },
];

type Props = {
  /** Pedalling counts right now (riding and not paused). */
  active: boolean;
  /** A ride is under way, paused or not. */
  riding: boolean;
  courseId: string | null;
  distanceM: number;
  speedKmh: number;
  cadenceRpm: number;
  powerWatts: number;
  ftp: number;
  gradePct: number;
  hrBpm: number | null;
  hrZone: HrZone | null;
  surge: boolean;
  speedUnit: SpeedUnit;
  onToggleSpeedUnit: () => void;
  rider: { name: string; color: number; lane: number };
  /** This rider's finish time in seconds, once over the line. */
  finished: number | null;
  others: WorldRider[];
  /** 3, 2, 1 before a group start. */
  countdown: number | null;
};

export function RideWorld(p: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<RideEngine | null>(null);
  const [flat, setFlat] = useState(false);
  const [loading, setLoading] = useState(true);
  const [camera, setCamera] = useState<CameraMode>('chase');
  const [reducedMotion, setReducedMotion] = useState(false);

  // When did we learn the current distance? The world fills in between updates.
  const known = useRef({ d: -1, at: 0 });
  if (known.current.d !== p.distanceM) {
    known.current = { d: p.distanceM, at: typeof performance === 'undefined' ? 0 : performance.now() };
  }

  const moving =
    p.active && (p.speedKmh >= STOP_SPEED_KMH || p.cadenceRpm >= STOP_CADENCE_RPM);
  const input: WorldInput = {
    self: {
      id: 'self',
      name: p.rider.name,
      color: p.rider.color,
      d: p.riding ? p.distanceM : 0,
      at: known.current.at,
      v: p.speedKmh,
      cadence: p.cadenceRpm,
      moving,
      lane: p.rider.lane,
      finished: p.finished,
    },
    others: p.others,
    riding: p.riding,
    gradePct: p.gradePct,
    camera,
    unit: p.speedUnit,
    reducedMotion,
  };
  const inputRef = useRef(input);
  inputRef.current = input;
  const courseRef = useRef(p.courseId);
  courseRef.current = p.courseId;

  useEffect(() => {
    const saved = window.localStorage.getItem(CAMERA_KEY);
    if (CAMERAS.some((c) => c.id === saved)) setCamera(saved as CameraMode);
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    let gone = false;
    import('@/lib/cycling/world3d/engine')
      .then(({ RideEngine: Engine }) => {
        if (gone || !hostRef.current) return;
        engineRef.current = new Engine(hostRef.current, inputRef.current, courseRef.current);
        setLoading(false);
      })
      .catch((e) => {
        console.warn('3D ride view unavailable, using the flat road', e);
        if (!gone) setFlat(true);
      });
    return () => {
      gone = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setInput(input);
  });
  useEffect(() => {
    engineRef.current?.setCourse(p.courseId);
  }, [p.courseId]);

  function nextCamera() {
    const i = CAMERAS.findIndex((c) => c.id === camera);
    const next = CAMERAS[(i + 1) % CAMERAS.length]!.id;
    setCamera(next);
    window.localStorage.setItem(CAMERA_KEY, next);
  }

  const effort = p.ftp > 0 ? p.powerWatts / p.ftp : 0;
  // Reports are up to a second old, so compare where everyone should be by now.
  const nowM = (r: WorldRider) =>
    r.moving && typeof performance !== 'undefined'
      ? r.d + (r.v / 3.6) * Math.min(3, Math.max(0, (performance.now() - r.at) / 1000))
      : r.d;
  const myM = nowM(input.self);
  const board =
    p.riding && p.others.length
      ? [{ ...input.self, name: 'You' }, ...p.others]
          .map((r) => ({ ...r, d: nowM(r), paused: !r.moving }))
          .sort((a, b) => b.d - a.d)
      : [];

  return (
    <div
      className={`ride-stage ${p.surge ? 'ride-stage--surge' : ''}`}
      style={{
        ['--zone-glow' as string]: p.hrZone != null ? HR_ZONE_GLOW[p.hrZone] : 'transparent',
      }}
    >
      {flat ? (
        <RideWorldFlat
          active={p.active}
          speedKmh={p.speedKmh}
          cadenceRpm={p.cadenceRpm}
          powerWatts={p.powerWatts}
          ftp={p.ftp}
          gradePct={p.gradePct}
          hrBpm={p.hrBpm}
          hrZone={p.hrZone}
          surge={p.surge}
        />
      ) : (
        <div
          ref={hostRef}
          className="absolute inset-0"
          role="img"
          aria-label="Cartoon view of your cyclist riding through the course"
        />
      )}
      {!flat && loading ? (
        <p className="ride-stage__loading font-sans">Building the world…</p>
      ) : null}
      <div className="ride-stage__zone" aria-hidden />

      {p.countdown != null ? (
        <div className="ride-stage__count" role="status">
          <span key={p.countdown} className="font-display">
            {p.countdown > 0 ? p.countdown : 'Ride!'}
          </span>
        </div>
      ) : null}

      <div className="ride-stage__foot">
        {board.length ? (
          <ol className="ride-stage__board font-sans" aria-label="Riders">
            {board.map((r) => {
              const gap = Math.round(r.d - myM);
              return (
                <li key={r.id} className={r.id === 'self' ? 'is-self' : ''}>
                  <i style={{ background: colorCss(r.color) }} aria-hidden />
                  <b>{r.name}</b>
                  <span className="font-mono">
                    {r.finished ? formatFinish(r.finished) : r.id === 'self' ? '' : r.paused ? 'stopped' : formatGap(gap, p.speedUnit)}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}
        <div className="ride-stage__hud font-mono">
          <button type="button" onClick={p.onToggleSpeedUnit} title="Toggle km/h ↔ mph">
            {formatSpeed(p.speedKmh, p.speedUnit, 0)}
          </button>
          <span>
            {p.gradePct >= 0 ? '+' : ''}
            {p.gradePct.toFixed(1)}%
          </span>
          <span>{Math.round(p.cadenceRpm)} rpm</span>
          {effort >= 1 ? (
            <span className="text-accent">{effort >= 1.2 ? 'On another level' : 'Above FTP'}</span>
          ) : null}
          {!flat && p.riding ? (
            <button type="button" className="ml-auto" onClick={nextCamera} title="Change camera">
              View: {CAMERAS.find((c) => c.id === camera)!.label}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function formatGap(m: number, unit: SpeedUnit): string {
  const sign = m > 0 ? '+' : m < 0 ? '−' : '';
  const a = Math.abs(m);
  if (unit === 'mph') {
    const ft = a * 3.28084;
    return ft < 1000 ? `${sign}${Math.round(ft)} ft` : `${sign}${(a / 1609.34).toFixed(1)} mi`;
  }
  return a < 1000 ? `${sign}${a} m` : `${sign}${(a / 1000).toFixed(1)} km`;
}

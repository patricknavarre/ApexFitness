'use client';

import { useEffect, useRef, useState } from 'react';
import { RIDER_COLORS, colorCss } from '@/lib/cycling/world3d/colors';
import { getRideCourse } from '@/lib/ride/courses';
import type { RiderProfile, RoomState } from '@/lib/ride/group-room';
import { cleanRoomCode, inviteUrl } from '@/lib/ride/room-code';

type Props = {
  profile: RiderProfile;
  onProfile: (p: RiderProfile) => void;
  room: RoomState | null;
  busy: boolean;
  notice: string;
  riding: boolean;
  trainerConnected: boolean;
  bleOk: boolean;
  onConnectTrainer: () => void;
  onMockTrainer: () => void;
  onOpen: () => void;
  onJoin: (code: string) => void;
  onLeave: () => void;
  onReady: (v: boolean) => void;
  onRide: () => void;
};

const BTN =
  'font-sans text-sm px-4 py-2 min-h-[44px] rounded-card border border-border text-text hover:bg-bg2 disabled:opacity-40 disabled:pointer-events-none';
const BTN_MAIN =
  'font-sans text-sm px-4 py-2 min-h-[44px] rounded-card bg-accent text-bg font-medium hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none';
const FIELD =
  'bg-bg3 border border-border text-text font-sans text-base px-3 py-2 min-h-[44px] rounded-card focus:outline-none focus:ring-2 focus:ring-accent';

export function GroupLobby(p: Props) {
  const { room } = p;
  const riders = Object.entries(room?.riders ?? {});
  const waiting = riders.filter(([, r]) => !r.out);
  const out = riders.length - waiting.length;
  const allReady = waiting.length > 0 && waiting.every(([, r]) => r.ready);
  const me = room?.riders[room.selfId];

  if (room && p.riding) {
    return (
      <section className="rounded-card border border-border bg-card px-4 py-3 flex flex-wrap items-center gap-3">
        <p className="font-sans text-sm text-text flex-1 min-w-[12rem]">
          {out > 1
            ? `Riding with ${out - 1} ${out === 2 ? 'friend' : 'friends'}.`
            : 'Group ride.'}{' '}
          <span className="text-muted">
            {room.isHost
              ? 'You opened this room, so it closes if you leave the page.'
              : 'You go back to the lobby when you end the ride.'}
          </span>
        </p>
        <button type="button" className={BTN} onClick={p.onLeave}>
          Leave room, keep riding
        </button>
      </section>
    );
  }

  if (p.riding) {
    // Riding on alone, perhaps because the room just closed.
    return p.notice ? (
      <p className="font-sans text-sm text-muted" role="status">
        {p.notice} Your ride carries on.
      </p>
    ) : null;
  }

  const status = !room
    ? p.notice
    : riders.length === 1
      ? 'Send the link to your friends. New riders sign up first, then land here.'
      : allReady
        ? 'Everyone is ready. Anyone can press Ride.'
        : out
          ? `${out} out riding. You can start without them.`
          : 'Waiting for everyone to be ready.';

  return (
    <section
      className="rounded-card border border-accent/35 bg-card p-4 md:p-6 space-y-4"
      aria-labelledby="group-ride-title"
    >
      <div>
        <h2
          id="group-ride-title"
          className="font-display text-lg text-accent uppercase tracking-wide"
        >
          {room ? 'Meet at the start line' : 'Ride with friends'}
        </h2>
        <p className="font-sans text-sm text-muted mt-1" role="status">
          {p.busy
            ? 'Connecting…'
            : status || 'Open a room, send the link, and start together. Up to eight riders.'}
        </p>
      </div>

      {room ? <InviteLink code={room.code} /> : null}

      <RiderLook profile={p.profile} onProfile={p.onProfile} />

      {!room ? (
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" className={BTN_MAIN} disabled={p.busy} onClick={p.onOpen}>
            Invite friends
          </button>
          <JoinForm busy={p.busy} onJoin={p.onJoin} />
        </div>
      ) : (
        <>
          <p className="font-sans text-sm text-muted">
            Course:{' '}
            <span className="text-text">
              {getRideCourse(room.courseId)?.name ?? 'Free ride on the flat'}
            </span>
            {room.isHost ? ' · change it under Hill course below' : ' · picked by the host'}
          </p>
          <ul className="divide-y divide-border/60">
            {riders.map(([id, r]) => (
              <li key={id} className="flex items-center gap-3 py-2 font-sans text-sm">
                <span
                  className="h-4 w-4 rounded-full shrink-0"
                  style={{ background: colorCss(r.color) }}
                  aria-hidden
                />
                <span className="text-text flex-1 truncate">
                  {r.name}
                  {id === room.selfId ? ' (you)' : ''}
                </span>
                <span className={r.ready ? 'text-accent font-medium' : 'text-muted'}>
                  {r.out ? 'Out riding' : r.ready ? 'Ready' : 'Not ready'}
                </span>
              </li>
            ))}
          </ul>
          {!p.trainerConnected ? (
            <div className="rounded-card bg-bg2 border border-border p-3 space-y-3">
              <p className="font-sans text-sm text-text">
                Connect your trainer to get ready.{' '}
                <span className="text-muted">
                  No trainer here? The mock trainer pedals for you.
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BTN_MAIN} disabled={!p.bleOk} onClick={p.onConnectTrainer}>
                  Connect trainer
                </button>
                <button type="button" className={BTN} onClick={p.onMockTrainer}>
                  Mock trainer
                </button>
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={me?.ready ? `${BTN} border-accent text-accent` : BTN}
              aria-pressed={Boolean(me?.ready)}
              disabled={!p.trainerConnected || !me}
              onClick={() => p.onReady(!me?.ready)}
            >
              {me?.ready ? 'Ready. Tap to undo' : 'Ready'}
            </button>
            <button
              type="button"
              className={`${BTN_MAIN} px-8`}
              disabled={!allReady}
              onClick={p.onRide}
            >
              Ride
            </button>
            <button type="button" className={`${BTN} text-muted`} onClick={p.onLeave}>
              Leave room
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function RiderLook({
  profile,
  onProfile,
}: {
  profile: RiderProfile;
  onProfile: (p: RiderProfile) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
      <label className="font-sans text-sm text-muted">
        <span className="block mb-1">Rider name</span>
        <input
          type="text"
          maxLength={14}
          value={profile.name}
          placeholder="Rider"
          autoComplete="off"
          onChange={(e) => onProfile({ ...profile, name: e.target.value })}
          className={`${FIELD} w-44`}
        />
      </label>
      <fieldset>
        <legend className="font-sans text-sm text-muted mb-1">Jersey</legend>
        <div className="flex flex-wrap gap-1">
          {RIDER_COLORS.map((c, i) => (
            <label key={c.name} className="relative h-11 w-9 grid place-items-center cursor-pointer" title={c.name}>
              <input
                type="radio"
                name="jersey"
                checked={profile.color === i}
                onChange={() => onProfile({ ...profile, color: i })}
                className="peer absolute inset-0 opacity-0 cursor-pointer"
                aria-label={c.name}
              />
              <span
                className="h-7 w-7 rounded-full ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-text peer-focus-visible:ring-2 peer-focus-visible:ring-accent"
                style={{ background: colorCss(i) }}
              />
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function JoinForm({ busy, onJoin }: { busy: boolean; onJoin: (code: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const c = cleanRoomCode(code);
        if (c) onJoin(c);
      }}
    >
      <label className="font-sans text-sm text-muted">
        <span className="block mb-1">Have a room code?</span>
        <input
          type="text"
          value={code}
          maxLength={5}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          className={`${FIELD} w-28 font-mono uppercase tracking-widest`}
        />
      </label>
      <button type="submit" className={BTN} disabled={busy || !cleanRoomCode(code)}>
        Join
      </button>
    </form>
  );
}

function InviteLink({ code }: { code: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState('Copy invite link');
  const timer = useRef(0);
  const url = inviteUrl(code);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function send() {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'APEX group ride', text: 'Come ride with me', url });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      // Clipboard blocked: leave the link selected to copy by hand.
      field.current?.focus();
      field.current?.select();
    }
    setLabel(ok ? 'Copied' : 'Press Ctrl/⌘+C to copy');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLabel('Copy invite link'), ok ? 2600 : 8000);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="font-mono text-2xl tracking-[0.2em] text-text">{code}</span>
      <input
        ref={field}
        readOnly
        value={url}
        aria-label="Invite link"
        onFocus={(e) => e.target.select()}
        className={`${FIELD} flex-1 min-w-[12rem] text-sm`}
      />
      <button type="button" className={BTN_MAIN} onClick={() => void send()}>
        {label}
      </button>
    </div>
  );
}

/**
 * Group-ride rooms. Same design as First Chair's "Ride with friends": one rider
 * opens a room, friends follow a link, browsers talk directly over WebRTC and
 * the host relays everybody's messages. PeerJS's public server only introduces
 * the browsers to each other, so no names or ride data are sent through it.
 */
import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import { getRideCourse } from './courses';
import { newRoomCode } from './room-code';

export const MAX_RIDERS = 8;
const PREFIX = 'apexride-';
const TIMEOUT_MS = 20_000;

export type RiderProfile = { name: string; color: number };
export type LobbyRider = RiderProfile & { ready: boolean; out: boolean };

/** What a riding browser broadcasts a few times a second. */
export type RidePresence = {
  /** Ride id, so only people who started together see each other. */
  rid: string;
  /** Metres since the start. */
  d: number;
  /** km/h */
  v: number;
  /** rpm */
  c: number;
  paused: boolean;
};

export type RoomState = {
  code: string;
  selfId: string;
  isHost: boolean;
  courseId: string | null;
  riders: Record<string, LobbyRider>;
};

export type GoSignal = { rid: string; courseId: string | null };

export type RoomEvents = {
  onState: (s: RoomState) => void;
  onPresence: (all: Record<string, RidePresence>) => void;
  onGo: (go: GoSignal) => void;
  /** The room is gone (host left, connection lost, full). Not called for leave(). */
  onClosed: (reason: string) => void;
};

type Msg = { k?: unknown; [key: string]: unknown };
type HostRider = LobbyRider & { seen: number };

const num = (v: unknown, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

export function cleanProfile(p: unknown): RiderProfile {
  const o = (p ?? {}) as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 14) : '';
  return { name: name || 'Rider', color: Math.floor(num(o.color, 0, 7)) };
}

function cleanPresence(p: unknown): RidePresence | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  if (typeof o.rid !== 'string') return null;
  return {
    rid: o.rid.slice(0, 24),
    d: num(o.d, 0, 1e6),
    v: num(o.v, 0, 130),
    c: num(o.c, 0, 220),
    paused: o.paused === true,
  };
}

const cleanCourse = (id: unknown) =>
  typeof id === 'string' && getRideCourse(id) ? id : null;

/** Optional self-hosted PeerServer, e.g. NEXT_PUBLIC_PEER_SERVER=http://localhost:9000 */
function peerOptions(): PeerOptions {
  const raw = process.env.NEXT_PUBLIC_PEER_SERVER;
  if (!raw) return {};
  const u = new URL(raw);
  const secure = u.protocol === 'https:';
  return {
    host: u.hostname,
    port: Number(u.port) || (secure ? 443 : 80),
    path: u.pathname,
    secure,
  };
}

function openPeer(id?: string): Promise<PeerType> {
  return import('peerjs').then(
    ({ Peer }) =>
      new Promise<PeerType>((resolve, reject) => {
        const p = id ? new Peer(id, peerOptions()) : new Peer(peerOptions());
        const timer = setTimeout(() => {
          p.destroy();
          reject(new Error('timeout'));
        }, 15_000);
        p.once('open', () => {
          clearTimeout(timer);
          resolve(p);
        });
        p.once('error', (e) => {
          clearTimeout(timer);
          p.destroy();
          reject(e);
        });
      })
  );
}

export class GroupRoom {
  private peer: PeerType;
  private hostConn: DataConnection | null = null;
  /** Host side: one connection per friend. */
  private guests = new Map<string, DataConnection>();
  private riders: Record<string, HostRider> = {};
  private presence: Record<string, RidePresence> = {};
  private courseId: string | null = null;
  private lastHeard = performance.now();
  private heartbeat: ReturnType<typeof setInterval>;
  private relay: ReturnType<typeof setInterval>;
  private dirty = false;
  private closed = false;

  private constructor(
    peer: PeerType,
    readonly code: string,
    readonly isHost: boolean,
    private me: RiderProfile,
    private ev: RoomEvents
  ) {
    this.peer = peer;
    peer.on('disconnected', () => {
      // Lost the introduction server only; live rides keep going.
      setTimeout(() => {
        if (!this.closed && !peer.destroyed) peer.reconnect();
      }, 1500);
    });
    peer.on('error', (e) => console.warn('[group ride]', e.type));
    this.heartbeat = setInterval(() => this.beat(), 2000);
    this.relay = setInterval(() => {
      if (!this.dirty) return;
      this.dirty = false;
      this.broadcast({ k: 'w', all: this.presence });
    }, 200);
  }

  get selfId() {
    return this.peer.id;
  }

  static async open(
    me: RiderProfile,
    courseId: string | null,
    ev: RoomEvents
  ): Promise<GroupRoom> {
    for (let i = 0; i < 4; i++) {
      const code = newRoomCode();
      let peer: PeerType;
      try {
        peer = await openPeer(PREFIX + code);
      } catch (e) {
        if ((e as { type?: string }).type === 'unavailable-id') continue;
        throw new Error('Could not open a room. Check your connection and try again.');
      }
      const room = new GroupRoom(peer, code, true, me, ev);
      room.courseId = courseId;
      room.riders[room.selfId] = { ...me, ready: false, out: false, seen: Infinity };
      peer.on('connection', (c) => room.accept(c));
      room.tell();
      return room;
    }
    throw new Error('Could not open a room. Try again.');
  }

  static async join(code: string, me: RiderProfile, ev: RoomEvents): Promise<GroupRoom> {
    let peer: PeerType | null = null;
    try {
      peer = await openPeer();
      const p = peer;
      const conn = p.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), 15_000);
        conn.once('open', () => {
          clearTimeout(timer);
          resolve();
        });
        p.once('error', (e) => {
          clearTimeout(timer);
          reject(e);
        });
      });
      const room = new GroupRoom(p, code, false, me, ev);
      room.hostConn = conn;
      conn.on('data', (m) => room.fromHost(m as Msg));
      conn.on('close', () => room.shut('The host closed the room.'));
      conn.send({ k: 'me', me });
      return room;
    } catch (e) {
      peer?.destroy();
      throw new Error(
        (e as { type?: string }).type === 'peer-unavailable'
          ? `No room called ${code}. Ask your friend for a new link.`
          : 'Could not connect. Some work and school networks block this. Try another connection.'
      );
    }
  }

  // —— What the UI can ask for ——

  setProfile(me: RiderProfile) {
    this.me = me;
    this.ask({ k: 'me', me });
  }

  setReady(v: boolean) {
    this.ask({ k: 'ready', v });
  }

  /** Host only; clears everyone's ready so nobody starts a course they didn't see. */
  setCourse(id: string | null) {
    if (this.isHost) this.ask({ k: 'course', id });
  }

  /** Start for everyone in the lobby. Ignored unless all of them are ready. */
  go() {
    this.ask({ k: 'go' });
  }

  /** Back in the lobby after a ride. */
  back() {
    this.ask({ k: 'back' });
  }

  sendPresence(p: RidePresence) {
    if (!this.isHost) {
      this.send(this.hostConn, { k: 'p', p });
      return;
    }
    this.presence[this.selfId] = p;
    this.dirty = true;
  }

  leave() {
    this.dispose();
  }

  // —— Internals ——

  private dispose() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    clearInterval(this.relay);
    this.peer.destroy();
  }

  private shut(reason: string) {
    if (this.closed) return;
    this.dispose();
    this.ev.onClosed(reason);
  }

  private send(c: DataConnection | null | undefined, m: Msg) {
    if (c?.open) void c.send(m);
  }

  private broadcast(m: Msg) {
    this.guests.forEach((c) => this.send(c, m));
  }

  private ask(m: Msg) {
    if (this.closed) return;
    if (this.isHost) this.hostDo(this.selfId, m);
    else this.send(this.hostConn, m);
  }

  private publicRiders(): Record<string, LobbyRider> {
    return Object.fromEntries(
      Object.entries(this.riders).map(([id, { name, color, ready, out }]) => [
        id,
        { name, color, ready, out },
      ])
    );
  }

  private emitState() {
    this.ev.onState({
      code: this.code,
      selfId: this.selfId,
      isHost: this.isHost,
      courseId: this.courseId,
      riders: this.publicRiders(),
    });
  }

  private tell() {
    this.broadcast({ k: 'L', courseId: this.courseId, riders: this.publicRiders() });
    this.emitState();
  }

  private accept(c: DataConnection) {
    c.on('open', () => {
      if (this.closed) return;
      if (Object.keys(this.riders).length >= MAX_RIDERS) {
        this.send(c, { k: 'full' });
        setTimeout(() => c.close(), 400);
        return;
      }
      this.guests.set(c.peer, c);
      this.riders[c.peer] = {
        ...cleanProfile(null),
        ready: false,
        out: false,
        seen: performance.now(),
      };
      this.tell();
    });
    c.on('data', (m) => {
      if (this.guests.get(c.peer) === c) this.hostDo(c.peer, m as Msg);
    });
    const bye = () => {
      if (this.guests.get(c.peer) !== c) return;
      this.guests.delete(c.peer);
      delete this.riders[c.peer];
      delete this.presence[c.peer];
      if (this.closed) return;
      this.ev.onPresence({ ...this.presence });
      this.tell();
    };
    c.on('close', bye);
    c.on('error', bye);
  }

  /** Every request lands here: the host's own clicks and guests' messages alike. */
  private hostDo(id: string, m: Msg) {
    const r = this.riders[id];
    if (!r || !m || typeof m !== 'object') return;
    if (id !== this.selfId) r.seen = performance.now();
    switch (m.k) {
      case 'p': {
        const p = cleanPresence(m.p);
        if (!p) return;
        this.presence[id] = p;
        this.dirty = true;
        this.ev.onPresence({ ...this.presence });
        return;
      }
      case 'ping':
        return;
      case 'me':
        Object.assign(r, cleanProfile(m.me));
        break;
      case 'ready':
        r.ready = m.v === true && !r.out;
        break;
      case 'back':
        r.out = false;
        r.ready = false;
        delete this.presence[id];
        break;
      case 'course': {
        const next = cleanCourse(m.id);
        if (id !== this.selfId || next === this.courseId) return;
        this.courseId = next;
        for (const q of Object.values(this.riders)) q.ready = false;
        break;
      }
      case 'go': {
        const waiting = Object.entries(this.riders).filter(([, q]) => !q.out);
        if (r.out || !waiting.every(([, q]) => q.ready)) return;
        const go: GoSignal = { rid: newRoomCode() + newRoomCode(), courseId: this.courseId };
        for (const [k, q] of waiting) {
          q.out = true;
          q.ready = false;
          this.send(this.guests.get(k), { k: 'go', ...go });
        }
        this.tell();
        if (waiting.some(([k]) => k === this.selfId)) this.ev.onGo(go);
        return;
      }
      default:
        return;
    }
    this.tell();
  }

  private fromHost(m: Msg) {
    if (this.closed || !m || typeof m !== 'object') return;
    this.lastHeard = performance.now();
    if (m.k === 'w' && m.all && typeof m.all === 'object') {
      const all: Record<string, RidePresence> = {};
      for (const [id, raw] of Object.entries(m.all).slice(0, MAX_RIDERS)) {
        const p = cleanPresence(raw);
        if (p) all[id] = p;
      }
      this.ev.onPresence(all);
    } else if (m.k === 'L' && m.riders && typeof m.riders === 'object') {
      this.courseId = cleanCourse(m.courseId);
      this.riders = {};
      for (const [id, raw] of Object.entries(m.riders).slice(0, MAX_RIDERS)) {
        const o = (raw ?? {}) as Record<string, unknown>;
        this.riders[id] = {
          ...cleanProfile(raw),
          ready: o.ready === true,
          out: o.out === true,
          seen: 0,
        };
      }
      this.emitState();
    } else if (m.k === 'go' && typeof m.rid === 'string') {
      this.ev.onGo({ rid: m.rid.slice(0, 24), courseId: cleanCourse(m.courseId) });
    } else if (m.k === 'full') {
      this.shut('That room is full.');
    }
  }

  private beat() {
    const now = performance.now();
    if (this.isHost) {
      for (const [id, r] of Object.entries(this.riders)) {
        if (now - r.seen > TIMEOUT_MS) this.guests.get(id)?.close();
      }
      this.broadcast({ k: 'w', all: this.presence });
    } else {
      this.send(this.hostConn, { k: 'ping' });
      if (now - this.lastHeard > TIMEOUT_MS) this.shut('Lost the connection to the room.');
    }
  }
}

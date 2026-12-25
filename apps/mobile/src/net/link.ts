import {
  ClockSync, START_LEAD_MS, cueAt, musicCue, showMs,
  type ClientMessage, type ErrorCode, type LiveCue, type Look, type ServerMessage, type ShowState, type Spot,
} from '@taara/core';
import { LIVE_URL } from './config';

export type Phase = 'idle' | 'countdown' | 'live' | 'done';
export interface LinkState {
  status: 'connecting' | 'open' | 'lost' | 'refused';
  refusal: ErrorCode | null;
  show: ShowState | null;
  count: number;
  /** Rounded worst-case clock error, or null until the first burst finishes. */
  errorMs: number | null;
}
export interface Playing { look: Look; ms: number; bpm: number; index: number | null }

type Hello = { role: 'guest'; code: string; spot: Spot } | { role: 'host'; code: string; token: string };
const BURST = 14;
const FATAL: ErrorCode[] = ['not_found', 'forbidden', 'full', 'ended'];

/** One phone's connection to a show. The whole program is held here, so a dropped network never stops the light. */
export class ShowLink {
  state: LinkState = { status: 'connecting', refusal: null, show: null, count: 0, errorMs: null };
  spots: readonly number[] = [];
  private clock = new ClockSync();
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private closed = false;
  private retry = 0;
  private heldLive: LiveCue | null = null;

  constructor(private hello: Hello) { this.open(); }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.state;
  private set(part: Partial<LinkState>) {
    this.state = { ...this.state, ...part };
    for (const f of this.listeners) f();
  }

  /** The server's clock, as this phone understands it. */
  now = (): number => performance.now() + this.clock.offset;
  /** 0 to 1: how settled the clock is. */
  settled = (): number => Math.min(1, this.clock.size / BURST);

  private later(f: () => void, ms: number) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.closed) f(); }, ms);
    this.timers.add(t);
  }

  private open() {
    const ws = new WebSocket(LIVE_URL);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      const h = this.hello;
      this.send(h.role === 'host' ? { t: 'host', code: h.code, token: h.token } : { t: 'join', code: h.code, spot: h.spot });
      this.syncBurst();
      this.keepSynced(ws);
    };
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(String(e.data)) as ServerMessage); };
    ws.onclose = () => {
      if (this.closed || ws !== this.ws || this.state.status === 'refused') return;
      this.set({ status: this.state.show ? 'lost' : 'connecting' });
      // Spread out reconnects so a whole crowd does not come back in the same instant.
      this.later(() => this.open(), Math.min(8000, 400 * 2 ** this.retry++) * (0.5 + Math.random()));
    };
  }

  private send(m: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }
  private ping() { this.send({ t: 'ping', t0: performance.now() }); }
  private syncBurst() { for (let i = 0; i < BURST; i++) this.later(() => this.ping(), i * 110); }
  private keepSynced(ws: WebSocket) {
    this.later(() => { if (ws === this.ws && ws.readyState === WebSocket.OPEN) { this.ping(); this.keepSynced(ws); } }, 4000);
  }
  /** Call when the app returns to the front: clocks can stall while a phone sleeps. */
  resync() { this.clock.reset(); this.syncBurst(); }

  private receive(m: ServerMessage) {
    switch (m.t) {
      case 'pong': {
        this.clock.add(m.t0, m.ts, performance.now());
        if (this.clock.size >= BURST - 2) {
          const errorMs = Math.max(1, Math.ceil(this.clock.errorMs));
          if (errorMs !== this.state.errorMs) this.set({ errorMs });
        }
        return;
      }
      case 'state': {
        // Keep showing the current live cue until its replacement is due.
        const old = this.state.show?.live;
        this.heldLive = m.show.live && old && old.at !== m.show.live.at ? old : null;
        return this.set({ status: 'open', show: m.show });
      }
      case 'crowd':
        this.spots = m.spots;
        return this.set({ count: m.count });
      case 'error':
        if (FATAL.includes(m.code) || (m.code === 'slow_down' && !this.state.show)) {
          this.set({ status: 'refused', refusal: m.code });
        }
    }
  }

  place(spot: Spot) {
    if (this.hello.role === 'guest') this.hello = { ...this.hello, spot };
    this.send({ t: 'place', spot });
  }
  command(m: Extract<ClientMessage, { t: 'start' | 'stop' | 'live' | 'release' | 'program' | 'tune' | 'music' }>) { this.send(m); }

  /** False until the server's time is known. */
  synced = (): boolean => this.clock.ready;

  /** Milliseconds to the first light; zero or less once it has started. */
  msLeft = (): number => {
    const at = this.state.show?.startAt;
    return at && this.clock.ready ? Math.min(START_LEAD_MS, at - this.now()) : 0;
  };

  phase = (): Phase => {
    const { show } = this.state;
    if (!show || !this.clock.ready) return 'idle';
    const now = this.now();
    if (show.live && (now >= show.live.at || this.heldLive)) return 'live';
    if (show.startAt === null) return 'idle';
    if (now < show.startAt) return 'countdown';
    return now < show.startAt + showMs(show) ? 'live' : 'done';
  };

  /** What the lights should be doing now, or `ahead` ms from now for lights that are slow to respond. */
  playing = (ahead = 0): Playing | null => {
    const { show } = this.state;
    if (!show || !this.clock.ready) return null;
    const now = this.now() + ahead;
    const { bpm } = show.music ?? show.program;
    const live = show.live && now >= show.live.at ? show.live : show.live ? this.heldLive : null;
    if (live) return { look: live, ms: Math.max(0, now - live.at), bpm, index: null };
    if (show.startAt === null) return null;
    const at = now - show.startAt;
    if (show.music) return at >= 0 && at < showMs(show) ? { ...musicCue(show.music, at), ms: at, index: null } : null;
    const c = cueAt(show.program, at);
    return c && { look: c.cue, ms: c.ms, bpm, index: c.index };
  };

  close() {
    this.closed = true;
    for (const t of this.timers) clearTimeout(t);
    this.ws?.close();
    this.listeners.clear();
  }
}

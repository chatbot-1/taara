import type { IncomingMessage, Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  LIVE_LEAD_MS, LIVE_MIN_GAP_MS, START_LEAD_MS, clientMessageSchema, showMs,
  type ClientMessage, type ErrorCode, type ServerMessage, type Spot,
} from '@taara/core';
import { originAllowed, type Config } from './config';
import { TokenBucket } from '@chatbot-1/governor';
import { visitorKey, type Limit } from './limits';
import { publicState, type Show, type Store } from './shows';
import { serverNow } from './time';

const MAX_GUESTS = 3000;
const MAX_HOSTS = 5;
const MAX_SPOTS = 250;
const MAX_BUFFERED = 256 * 1024;
const HELLO_TIMEOUT_MS = 10_000;

interface Client {
  ws: WebSocket;
  ip: string;
  alive: boolean;
  role: 'none' | 'guest' | 'host';
  room: Room | null;
  spot: Spot | null;
  limiter: TokenBucket;
  queue: Promise<void>;
}
interface Room { show: Show; guests: Set<Client>; hosts: Set<Client>; dirty: boolean; lastLiveAt: number }

const send = (c: Client, m: ServerMessage | string) => {
  // A phone that cannot keep up is skipped: it already has the whole program.
  if (c.ws.readyState === WebSocket.OPEN && c.ws.bufferedAmount < MAX_BUFFERED) {
    c.ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  }
};

export function attachHub(server: Server, store: Store, config: Config, badCodes: Limit) {
  const rooms = new Map<string, Room>();
  const clients = new Set<Client>();
  const wss = new WebSocketServer({
    server, path: '/live', maxPayload: 8 * 1024, perMessageDeflate: false,
    verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) =>
      originAllowed(config, origin, req.headers.host),
  });

  /** A running show is already here, so a whole crowd arriving at once asks the database only once or twice. */
  const find = async (code: string): Promise<Show | undefined> => rooms.get(code)?.show ?? await store.get(code);

  const fail = (c: Client, code: ErrorCode, close = false) => {
    send(c, { t: 'error', code });
    if (close) c.ws.close(1008, code);
  };

  const broadcast = (room: Room) => {
    store.save(room.show);
    const m = JSON.stringify({ t: 'state', show: publicState(room.show) } satisfies ServerMessage);
    for (const c of room.hosts) send(c, m);
    for (const c of room.guests) send(c, m);
  };

  const crowdMessage = (room: Room): string => {
    const spots: number[] = [];
    for (const g of room.guests) {
      if (!g.spot) continue;
      spots.push(Math.round(g.spot.x * 99), Math.round(g.spot.y * 99));
      if (spots.length >= MAX_SPOTS * 2) break;
    }
    return JSON.stringify({ t: 'crowd', count: room.guests.size, spots } satisfies ServerMessage);
  };

  const enter = async (c: Client, role: 'guest' | 'host', code: string, token?: string): Promise<void> => {
    if (c.room) return fail(c, 'bad_message');
    if (badCodes.blocked(c.ip)) return fail(c, 'slow_down', true);
    const show = await find(code);
    if (c.ws.readyState !== WebSocket.OPEN) return;
    if (!show) { void badCodes.take(c.ip); return fail(c, 'not_found', true); }
    if (role === 'host' && !store.isHost(show, token!)) { void badCodes.take(c.ip); return fail(c, 'forbidden', true); }
    let room = rooms.get(code);
    if (!room) rooms.set(code, (room = { show, guests: new Set(), hosts: new Set(), dirty: false, lastLiveAt: 0 }));
    const members = role === 'host' ? room.hosts : room.guests;
    if (members.size >= (role === 'host' ? MAX_HOSTS : MAX_GUESTS)) return fail(c, 'full', true);
    members.add(c);
    if (role === 'host') void Promise.resolve(store.keep(code)).catch(console.error);
    c.role = role;
    c.room = room;
    room.dirty = true;
    send(c, { t: 'state', show: publicState(room.show) });
    send(c, crowdMessage(room));
  };

  const onHostMessage = (c: Client, room: Room, m: ClientMessage) => {
    const { show } = room;
    const now = serverNow();
    const playing = show.startAt !== null && now < show.startAt + showMs(show);
    switch (m.t) {
      case 'start':
        if (playing) return;
        // A host may pick the moment, to land on a beat, but only near the usual one.
        show.startAt = m.at !== undefined && Math.abs(m.at - now - START_LEAD_MS) < 4000 ? m.at : now + START_LEAD_MS;
        show.music = m.music ?? null;
        show.live = null;
        break;
      case 'tune': {
        if (!playing || !show.music) return;
        // Following the music moves the show by a beat at most. Anything else is not the same show.
        const beats = (at: number, bpm: number) => ((now - at) * bpm) / 60_000;
        if (Math.abs(beats(m.startAt, m.bpm) - beats(show.startAt!, show.music.bpm)) > 1) return fail(c, 'bad_message');
        show.music = { ...show.music, bpm: m.bpm };
        show.startAt = m.startAt;
        break;
      }
      case 'stop':
        show.startAt = null;
        show.live = null;
        show.music = null;
        break;
      case 'music':
        if (!show.music) return;
        show.music = { ...m.style, bpm: show.music.bpm };
        break;
      case 'program':
        // Changing the timeline under a running show would throw phones out of step.
        if (playing) return fail(c, 'bad_message');
        show.program = m.program;
        show.startAt = null;
        break;
      case 'live':
        if (now - room.lastLiveAt < LIVE_MIN_GAP_MS) return;
        room.lastLiveAt = now;
        show.live = { ...m.look, at: now + LIVE_LEAD_MS };
        break;
      case 'release':
        show.live = null;
        break;
      default:
        return fail(c, 'bad_message');
    }
    broadcast(room);
  };

  const onMessage = async (c: Client, m: ClientMessage) => {
    if (c.ws.readyState !== WebSocket.OPEN) return;
    if (m.t === 'join') { await enter(c, 'guest', m.code); if (m.spot && c.role === 'guest') c.spot = m.spot; return; }
    if (m.t === 'host') return enter(c, 'host', m.code, m.token);
    if (!c.room) return fail(c, 'bad_message');
    if (m.t === 'place' && c.role === 'guest') { c.spot = m.spot; c.room.dirty = true; return; }
    if (c.role !== 'host') return fail(c, 'forbidden');
    onHostMessage(c, c.room, m);
  };

  wss.on('connection', (ws, req) => {
    const c: Client = {
      ws, ip: visitorKey(req, config), alive: true, role: 'none', room: null, spot: null,
      limiter: new TokenBucket({ limit: 50, windowMs: 5000 }), queue: Promise.resolve(),
    };
    clients.add(c);
    const hello = setTimeout(() => { if (!c.room) ws.close(1008, 'no_hello'); }, HELLO_TIMEOUT_MS);
    ws.on('pong', () => { c.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('message', async (data, binary) => {
      if (binary) return ws.close(1003);
      if (!(await c.limiter.isAllowed('m')).allowed) return fail(c, 'slow_down', true);
      if (ws.readyState !== WebSocket.OPEN) return;
      let json: unknown;
      try { json = JSON.parse(data.toString()); } catch { return fail(c, 'bad_message', true); }
      const parsed = clientMessageSchema.safeParse(json);
      if (!parsed.success) return fail(c, 'bad_message');
      const m = parsed.data;
      // Clock checks are answered at once. Everything else keeps its order, even while a show is being looked up.
      if (m.t === 'ping') return send(c, { t: 'pong', t0: m.t0, ts: serverNow() });
      c.queue = c.queue.then(() => onMessage(c, m)).catch((e) => { console.error(e); ws.close(1011); });
    });
    ws.on('close', () => {
      clearTimeout(hello);
      clients.delete(c);
      const room = c.room;
      if (!room) return;
      room.guests.delete(c);
      room.hosts.delete(c);
      room.dirty = true;
      if (!room.guests.size && !room.hosts.size && rooms.get(room.show.code) === room) rooms.delete(room.show.code);
    });
  });

  let tick = 0;
  const crowdTimer = setInterval(() => {
    tick++;
    for (const room of rooms.values()) {
      if (!room.dirty) continue;
      const m = crowdMessage(room);
      for (const h of room.hosts) send(h, m);
      // Guests hear less often: with a full room this is the biggest message we send.
      if (tick % 4 === 0) { for (const g of room.guests) send(g, m); room.dirty = false; }
    }
  }, 500);

  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.ws.ping();
    }
  }, 30_000);

  return {
    find,
    /** Tells everyone the show is over and lets them go. */
    end(code: string) {
      const room = rooms.get(code);
      rooms.delete(code);
      if (room) for (const c of [...room.hosts, ...room.guests]) fail(c, 'ended', true);
    },
    close() {
      clearInterval(crowdTimer);
      clearInterval(heartbeat);
      for (const c of clients) c.ws.terminate();
      wss.close();
    },
  };
}

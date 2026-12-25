import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRESETS, type ClientMessage, type CreatedShow, type ServerMessage } from '@taara/core';
import { buildServer } from '../src/app';
import { originAllowed, type Config } from '../src/config';
import { PostgresStore } from '../src/postgres';
import { testDatabase } from './database';

const config: Config = {
  port: 0, production: false, publicWebUrl: 'http://web', webOrigins: [], trustProxy: 0, clientIpHeader: null, databaseUrl: null, databasePath: ':memory:', redisUrl: null, webDir: null,
};
describe.each(['file', 'postgres'])('server with shows in %s', (kind) => {
let app: ReturnType<typeof buildServer>;
let base = '';
beforeAll(async () => {
  app = buildServer(config, kind === 'postgres' ? await PostgresStore.open(testDatabase()) : undefined);
  await new Promise<void>((r) => app.server.listen(0, r));
  base = `localhost:${(app.server.address() as AddressInfo).port}`;
}, 30_000);
afterAll(() => app.close());

const program = PRESETS[0]!.program;
const create = async (): Promise<CreatedShow> => (await fetch(`http://${base}/shows`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Test', program }),
})).json() as Promise<CreatedShow>;

class Peer {
  log: ServerMessage[] = [];
  closed = false;
  constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => this.log.push(JSON.parse(d.toString())));
    ws.on('close', () => { this.closed = true; });
  }
  static open(): Promise<Peer> {
    const ws = new WebSocket(`ws://${base}/live`);
    const p = new Peer(ws);
    return new Promise((r) => ws.on('open', () => r(p)));
  }
  say(m: ClientMessage | object) { this.ws.send(JSON.stringify(m)); }
  async until(f: (m: ServerMessage) => boolean): Promise<any> {
    return expect.poll(() => this.log.find(f), { timeout: 4000 }).toBeTruthy().then(() => this.log.find(f));
  }
}

describe('http', () => {
  it('creates and looks up a show without leaking the token', async () => {
    const made = await create();
    expect(made.joinUrl).toBe(`http://web/j/${made.show.code}`);
    const body = await (await fetch(`http://${base}/shows/${made.show.code}`)).json();
    expect(body).toEqual({ code: made.show.code, name: 'Test' });
    expect(JSON.stringify(made.show)).not.toContain('token');
  });
  it('rejects junk', async () => {
    const r = await fetch(`http://${base}/shows`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":""}' });
    expect(r.status).toBe(400);
  });
  it('lets only the host delete a show, and tells the guests', async () => {
    const { show, token } = await create();
    const g = await Peer.open();
    g.say({ t: 'join', code: show.code });
    await g.until((m) => m.t === 'state');
    const remove = (t: string) => fetch(`http://${base}/shows/${show.code}`, { method: 'DELETE', headers: { authorization: `Bearer ${t}` } });
    expect((await remove('x'.repeat(43))).status).toBe(403);
    expect((await remove(token)).status).toBe(204);
    await g.until((m) => m.t === 'error' && m.code === 'ended');
    expect((await fetch(`http://${base}/shows/${show.code}`)).status).toBe(404);
  });
  it('checks origins', () => {
    const prod = { ...config, production: true, webOrigins: ['https://taara.app'] };
    expect(originAllowed(prod, 'https://taara.app')).toBe(true);
    expect(originAllowed(prod, 'https://evil.example')).toBe(false);
    expect(originAllowed(prod, 'http://localhost:8081')).toBe(false);
    expect(originAllowed(config, 'http://10.evil.example')).toBe(false);
  });
});

describe('live', () => {
  it('starts every phone at the same moment', async () => {
    const { show, token } = await create();
    const [host, g1, g2] = await Promise.all([Peer.open(), Peer.open(), Peer.open()]);
    host.say({ t: 'host', code: show.code, token });
    g1.say({ t: 'join', code: show.code, spot: { x: 0.2, y: 0.4 } });
    g2.say({ t: 'join', code: show.code });
    await host.until((m) => m.t === 'crowd' && m.count === 2);
    host.say({ t: 'start' });
    const a = await g1.until((m) => m.t === 'state' && m.show.startAt !== null);
    const b = await g2.until((m) => m.t === 'state' && m.show.startAt !== null);
    expect(a.show.startAt).toBe(b.show.startAt);
    host.say({ t: 'live', look: { effect: 'wave', a: 'rani', b: 'raat' } });
    expect((await g1.until((m) => m.t === 'state' && m.show.live !== null)).show.live.effect).toBe('wave');
  });
  it('starts on the beat of the music and follows it', async () => {
    const { show, token } = await create();
    const h = await Peer.open();
    h.say({ t: 'host', code: show.code, token });
    await h.until((m) => m.t === 'state');
    const at = Date.now() + 4400;
    const style = { design: 'heart', a: 'rani', b: 'neel', calm: false };
    h.say({ t: 'start', at, music: { ...style, bpm: 124 } });
    await h.until((m) => m.t === 'state' && m.show.startAt === at && m.show.music?.design === 'heart');
    h.say({ t: 'tune', bpm: 126.5, startAt: at + 100 });
    await h.until((m) => m.t === 'state' && m.show.music?.bpm === 126.5 && m.show.startAt === at + 100);
    h.say({ t: 'music', style: { ...style, design: 'sun', calm: true } });
    await h.until((m) => m.t === 'state' && m.show.music?.design === 'sun' && m.show.music.bpm === 126.5);
    h.say({ t: 'tune', bpm: 126.5, startAt: at + 60_000 });
    await h.until((m) => m.t === 'error' && m.code === 'bad_message');
    // The host's own program is left as it was.
    expect(await app.store.get(show.code)).toMatchObject({ startAt: at + 100, program, music: { bpm: 126.5, calm: true } });
  });
  it('keeps guests from running the show', async () => {
    const { show } = await create();
    const g = await Peer.open();
    g.say({ t: 'join', code: show.code });
    g.say({ t: 'start' });
    await g.until((m) => m.t === 'error' && m.code === 'forbidden');
    expect((await app.store.get(show.code))!.startAt).toBeNull();
  });
  it('refuses a wrong host token', async () => {
    const { show } = await create();
    const h = await Peer.open();
    h.say({ t: 'host', code: show.code, token: 'x'.repeat(43) });
    await h.until((m) => m.t === 'error' && m.code === 'forbidden');
    await expect.poll(() => h.closed).toBe(true);
  });
  it('cuts off a flood', async () => {
    const g = await Peer.open();
    for (let i = 0; i < 80; i++) g.say({ t: 'ping', t0: i });
    await expect.poll(() => g.closed).toBe(true);
  });
});
});

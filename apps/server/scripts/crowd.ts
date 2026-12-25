// Pretends to be a crowd: `npm run crowd -w @taara/server -- [phones] [server]`. Makes its own show, starts it, and checks every phone agrees.
import { WebSocket } from 'ws';
import { ClockSync, PRESETS, type CreatedShow, type ServerMessage } from '@taara/core';

const phones = Number(process.argv[2]) || 500;
const base = (process.argv[3] ?? 'http://localhost:4000').replace(/\/$/, '');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const made = await (await fetch(`${base}/shows`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Crowd test', program: PRESETS[0]!.program }),
})).json() as CreatedShow;
const { code } = made.show;

const starts: number[] = []; const heard: number[] = []; const errors: number[] = [];
let dropped = 0; let seen = 0; let pressed = 0;
const connect = (hello: object) => new Promise<WebSocket>((ok, no) => {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/live`);
  ws.on('open', () => { ws.send(JSON.stringify(hello)); ok(ws); });
  ws.on('error', no);
});
const host = await connect({ t: 'host', code, token: made.token });
host.on('message', (d) => { const m = JSON.parse(String(d)) as ServerMessage; if (m.t === 'crowd') seen = Math.max(seen, m.count); });
const crowd: WebSocket[] = [];
let leaving = false;
const began = performance.now();
for (let i = 0; i < phones; i += 50) {
  crowd.push(...await Promise.all(Array.from({ length: Math.min(50, phones - i) }, async () => {
    const ws = await connect({ t: 'join', code, spot: { x: Math.random(), y: Math.random() } });
    const clock = new ClockSync();
    ws.on('close', () => { if (!leaving) dropped++; });
    ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as ServerMessage;
      if (m.t === 'pong') clock.add(m.t0, m.ts, performance.now());
      if (m.t === 'state' && m.show.startAt !== null) {
        starts.push(m.show.startAt); heard.push(performance.now() - pressed);
        errors.push(Math.abs(clock.offset - performance.timeOrigin));
      }
    });
    for (let p = 0; p < 14; p++) setTimeout(() => ws.send(JSON.stringify({ t: 'ping', t0: performance.now() })), p * 110);
    return ws;
  })));
}
console.log(`${phones} phones joined in ${Math.round(performance.now() - began)} ms`);
await wait(3000);
pressed = performance.now();
host.send(JSON.stringify({ t: 'start' }));
await wait(3000);
leaving = true;
const worst = (l: number[]) => Math.max(...l).toFixed(1);
console.log(`host saw ${seen}; ${starts.length} got the start, ${new Set(starts).size} different start time(s); last heard after ${worst(heard)} ms of the 6000 ms countdown; worst clock error ${worst(errors)} ms; ${dropped} dropped`);
for (const ws of [host, ...crowd]) ws.close();
await fetch(`${base}/shows/${code}`, { method: 'DELETE', headers: { authorization: `Bearer ${made.token}` } });
process.exit(starts.length === phones && !dropped && new Set(starts).size === 1 ? 0 : 1);

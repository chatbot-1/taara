import { afterAll, describe, expect, it, vi } from 'vitest';
import { PRESETS } from '@taara/core';
import { visitorKey } from '../src/limits';
import { PostgresStore, type Database } from '../src/postgres';
import { testDatabase } from './database';

const DAY = 86_400_000;
const program = PRESETS[0]!.program;

describe('postgres store', () => {
  const db = testDatabase();
  let down = false;
  let writes = 0;
  const flaky: Database = {
    query: (t, p) => { if (t.startsWith('UPDATE')) writes++; return down ? Promise.reject(new Error('asleep')) : db.query(t, p); },
    end: async () => {},
  };
  const open = () => PostgresStore.open(flaky, { gapMs: 20 });
  afterAll(() => db.end());

  it('keeps a show, its host and its start time through a restart', async () => {
    const first = await open();
    const { show, token } = (await first.create("Riya'); DROP TABLE shows;--", program))!;
    show.startAt = 1_800_000_000_123.456;
    show.live = { effect: 'wave', a: 'rani', b: 'raat', at: 5 };
    show.music = { design: 'heart', a: 'rani', b: 'neel', calm: false, bpm: 124.5 };
    first.save(show);
    await first.close();
    const second = await open();
    const back = (await second.get(show.code))!;
    const { tokenHash, ...rest } = show;
    expect(back).toMatchObject(rest);
    expect(second.isHost(back, token)).toBe(true);
    expect(second.isHost(back, 'x'.repeat(43))).toBe(false);
    await second.remove(show.code);
    expect(await second.get(show.code)).toBeUndefined();
    await second.close();
  });

  it('keeps the newest state when the database is away for a while, without a write per change', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = await open();
    const { show } = (await s.create('a', program))!;
    writes = 0;
    down = true;
    for (let i = 1; i <= 200; i++) { show.startAt = i; s.save(show); }
    await new Promise((r) => setTimeout(r, 50));
    expect((await s.get(show.code))!.startAt).toBe(200);
    down = false;
    await expect.poll(async () => (await db.query('SELECT start_at FROM shows WHERE code = $1', [show.code])).rows[0].start_at).toBe(200);
    expect(writes).toBeLessThan(10);
    quiet.mockRestore();
    await s.close();
  });

  it('forgets unopened shows after a day and opened ones after thirty', async () => {
    const s = await open();
    const a = (await s.create('a', program))!.show.code;
    const b = (await s.create('b', program))!.show.code;
    await s.keep(b);
    await s.sweep(Date.now() + 2 * DAY);
    expect(await s.get(a)).toBeUndefined();
    expect(await s.get(b)).toBeDefined();
    await s.sweep(Date.now() + 31 * DAY);
    expect(await s.get(b)).toBeUndefined();
    await s.close();
  });
});

describe('visitor address', () => {
  const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: '10.0.0.1' } }) as any;
  it('believes only what it was told to believe', () => {
    const headers = { 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9, 5.6.7.8' };
    expect(visitorKey(req(headers), { trustProxy: 0, clientIpHeader: null })).toBe('10.0.0.1');
    expect(visitorKey(req(headers), { trustProxy: 1, clientIpHeader: null })).toBe('5.6.7.8');
    expect(visitorKey(req(headers), { trustProxy: 1, clientIpHeader: 'cf-connecting-ip' })).toBe('1.2.3.4');
    expect(visitorKey(req({ 'cf-connecting-ip': 'junk' }), { trustProxy: 0, clientIpHeader: 'cf-connecting-ip' })).toBe('10.0.0.1');
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PRESETS } from '@taara/core';
import { buildServer } from '../src/app';
import { loadConfig } from '../src/config';
import { ShowStore } from '../src/shows';

const dir = mkdtempSync(join(tmpdir(), 'taara-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
const program = PRESETS[0]!.program;

describe('store', () => {
  it('keeps a show, its host and its start time through a restart', () => {
    const path = join(dir, 'nested', 'a.db');
    const first = new ShowStore(path);
    const { show, token } = first.create("Riya'); DROP TABLE shows;--", program)!;
    show.startAt = 1_800_000_000_123.456;
    show.live = { effect: 'wave', a: 'rani', b: 'raat', at: 5 };
    first.save(show);
    first.close();
    const second = new ShowStore(path);
    const back = second.get(show.code)!;
    expect(back).toMatchObject({ name: "Riya'); DROP TABLE shows;--", program, startAt: show.startAt, live: show.live });
    expect(second.isHost(back, token)).toBe(true);
    expect(second.isHost(back, 'x'.repeat(43))).toBe(false);
    second.close();
  });
  it('forgets unopened shows after a day and opened ones after thirty', () => {
    const s = new ShowStore(':memory:');
    const a = s.create('a', program)!.show.code;
    const b = s.create('b', program)!.show.code;
    s.keep(b);
    s.sweep(Date.now() + 2 * DAY);
    expect(s.get(a)).toBeUndefined();
    expect(s.get(b)).toBeDefined();
    s.sweep(Date.now() + 31 * DAY);
    expect(s.get(b)).toBeUndefined();
    s.close();
  });
});

describe('production', () => {
  it('refuses to start without a safe address', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/PUBLIC_WEB_URL/);
    expect(() => loadConfig({ NODE_ENV: 'production', PUBLIC_WEB_URL: 'http://taara.example' })).toThrow(/https/);
  });
  it('hands out the web app on every page, but not in place of missing files', async () => {
    writeFileSync(join(dir, 'index.html'), '<title>Taara</title>');
    const app = buildServer({ ...loadConfig({ NODE_ENV: 'production', PUBLIC_WEB_URL: 'https://taara.example', WEB_DIR: dir }), databasePath: ':memory:' });
    await new Promise<void>((r) => app.server.listen(0, r));
    const base = `http://localhost:${(app.server.address() as AddressInfo).port}`;
    const page = await fetch(`${base}/j/ABCDEF`);
    expect(await page.text()).toContain('Taara');
    expect(page.headers.get('content-security-policy')).toContain('wss://taara.example');
    expect((await fetch(`${base}/_expo/static/none.js`)).status).toBe(404);
    expect((await fetch(`${base}/a.db`)).status).toBe(404);
    expect((await fetch(`${base}/health`)).status).toBe(200);
    await app.close();
  });
});

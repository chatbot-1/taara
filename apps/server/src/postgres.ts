import { Pool } from 'pg';
import type { Program } from '@taara/core';
import { KEEP_MS, MAX_SHOWS, UNOPENED_MS, hostMatches, newCode, newToken, type Made, type Show, type Store } from './shows';

/** The one thing needed from a Postgres client, so tests can bring their own. */
export interface Database {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
  end(): Promise<void>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS shows (
    code text PRIMARY KEY,
    name text NOT NULL,
    program jsonb NOT NULL,
    start_at double precision,
    live jsonb,
    music jsonb,
    token_hash bytea NOT NULL,
    expires_at bigint NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS shows_expiry ON shows (expires_at)',
];

export function connectPostgres(url: string): Database {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  // Always encrypted, and the certificate is always checked, whatever the address asks for.
  u.searchParams.delete('sslmode');
  const pool = new Pool({
    connectionString: u.toString(), ssl: !local, max: 5,
    connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000, query_timeout: 10_000,
  });
  // A sleeping database drops idle connections. The pool opens new ones by itself.
  pool.on('error', (e) => console.warn(`Database connection closed: ${e.message}`));
  return pool;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Shows, kept in Postgres. Saving never holds up the lights: the newest state of each show is written in the
 * background, and tried again until the database answers.
 */
export class PostgresStore implements Store {
  private readonly unsaved = new Map<string, Show>();
  private saving: Promise<void> | null = null;
  private closing = false;

  private constructor(private readonly db: Database, private readonly gapMs: number) {}

  static async open(db: Database, { gapMs = 1000, tries = 5 } = {}): Promise<PostgresStore> {
    for (let i = 1; ; i++) {
      try {
        for (const q of SCHEMA) await db.query(q);
        return new PostgresStore(db, gapMs);
      } catch (e) {
        if (i >= tries) throw e;
        await wait(2000);
      }
    }
  }

  async create(name: string, program: Program): Promise<Made | null> {
    const { rows: [n] } = await this.db.query('SELECT count(*)::int AS n FROM shows');
    if (n.n >= MAX_SHOWS) return null;
    const { token, tokenHash } = newToken();
    for (;;) {
      const code = newCode();
      const { rows } = await this.db.query(
        'INSERT INTO shows (code, name, program, token_hash, expires_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING code',
        [code, name, JSON.stringify(program), tokenHash, Date.now() + UNOPENED_MS],
      );
      if (rows.length) return { show: { code, name, program, startAt: null, live: null, music: null, tokenHash }, token };
    }
  }

  async get(code: string): Promise<Show | undefined> {
    const newest = this.unsaved.get(code);
    if (newest) return newest;
    const { rows: [r] } = await this.db.query('SELECT * FROM shows WHERE code = $1 AND expires_at > $2', [code, Date.now()]);
    return r && { code: r.code, name: r.name, program: r.program, startAt: r.start_at, live: r.live, music: r.music, tokenHash: r.token_hash };
  }

  save(show: Show): void {
    this.unsaved.set(show.code, show);
    this.saving ??= this.writeAll();
  }

  private async writeAll(): Promise<void> {
    while (this.unsaved.size) {
      let failed = false;
      for (const [code, s] of [...this.unsaved]) {
        const values = [JSON.stringify(s.program), s.startAt, s.live && JSON.stringify(s.live), s.music && JSON.stringify(s.music)];
        const same = () => this.unsaved.get(code) === s && s.startAt === values[1]
          && JSON.stringify([s.program, s.live, s.music]) === before;
        const before = JSON.stringify([s.program, s.live, s.music]);
        try {
          await this.db.query('UPDATE shows SET program = $1, start_at = $2, live = $3, music = $4, expires_at = $5 WHERE code = $6',
            [...values, Date.now() + KEEP_MS, code]);
          if (same()) this.unsaved.delete(code);
        } catch (e) {
          failed = true;
          console.error(`Could not save a show yet: ${(e as Error).message}`);
        }
      }
      if (this.closing && failed) break;
      // A host painting live changes the show several times a second. Once a second is enough to keep.
      if (this.unsaved.size || !this.closing) await this.pause(failed ? this.gapMs * 3 : this.gapMs);
    }
    this.saving = null;
  }

  private wake = () => {};
  private pause(ms: number): Promise<void> {
    if (this.closing) return Promise.resolve();
    return new Promise((r) => { const t = setTimeout(r, ms); this.wake = () => { clearTimeout(t); r(); }; });
  }

  async keep(code: string): Promise<void> {
    await this.db.query('UPDATE shows SET expires_at = $1 WHERE code = $2', [Date.now() + KEEP_MS, code]);
  }

  async remove(code: string): Promise<void> {
    await this.db.query('DELETE FROM shows WHERE code = $1', [code]);
    this.unsaved.delete(code);
  }

  isHost(show: Show, token: string): boolean { return hostMatches(show, token); }

  async sweep(now = Date.now()): Promise<void> { await this.db.query('DELETE FROM shows WHERE expires_at <= $1', [now]); }

  async close(): Promise<void> {
    this.closing = true;
    this.wake();
    await this.saving;
    await this.db.end();
  }
}

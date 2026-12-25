import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CODE_ALPHABET, CODE_LENGTH, type Program, type ShowState } from '@taara/core';

export interface Show extends ShowState { tokenHash: Uint8Array }
export interface Made { show: Show; token: string }
type Soon<T> = T | Promise<T>;

/** Where shows are kept: a file on this computer (below), or Postgres (postgres.ts). */
export interface Store {
  create(name: string, program: Program): Soon<Made | null>;
  get(code: string): Soon<Show | undefined>;
  /** Returns at once, even when the writing happens later. */
  save(show: Show): void;
  /** Starts the thirty days again. */
  keep(code: string): Soon<void>;
  remove(code: string): Soon<void>;
  isHost(show: Show, token: string): boolean;
  sweep(now?: number): Soon<void>;
  close(): Soon<void>;
}

const DAY = 24 * 60 * 60_000;
/** A show can be prepared well before the event. Each visit starts the thirty days again. */
export const KEEP_MS = 30 * DAY;
/** One that no host ever opened is most likely a script's. */
export const UNOPENED_MS = DAY;
export const MAX_SHOWS = 50_000;
const hash = (token: string) => createHash('sha256').update(token).digest();
export const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
export function newToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hash(token) };
}
export const hostMatches = (show: Show, token: string) => timingSafeEqual(show.tokenHash, hash(token));

interface Row { code: string; name: string; program: string; start_at: number | null; live: string | null; music: string | null; token_hash: Uint8Array }

/** Shows, kept in one SQLite file so a restart loses nothing. */
export class ShowStore implements Store {
  private readonly db: DatabaseSync;
  private readonly sql;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path, { timeout: 2000 });
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS shows (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        program TEXT NOT NULL,
        start_at REAL,
        live TEXT,
        token_hash BLOB NOT NULL,
        expires_at INTEGER NOT NULL
      ) STRICT, WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS shows_expiry ON shows (expires_at);
    `);
    if (!this.db.prepare("SELECT 1 FROM pragma_table_info('shows') WHERE name = 'music'").get()) {
      this.db.exec('ALTER TABLE shows ADD COLUMN music TEXT');
    }
    this.sql = {
      count: this.db.prepare('SELECT count(*) AS n FROM shows'),
      insert: this.db.prepare('INSERT OR IGNORE INTO shows (code, name, program, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)'),
      get: this.db.prepare('SELECT * FROM shows WHERE code = ? AND expires_at > ?'),
      save: this.db.prepare('UPDATE shows SET program = ?, start_at = ?, live = ?, music = ?, expires_at = ? WHERE code = ?'),
      keep: this.db.prepare('UPDATE shows SET expires_at = ? WHERE code = ?'),
      remove: this.db.prepare('DELETE FROM shows WHERE code = ?'),
      sweep: this.db.prepare('DELETE FROM shows WHERE expires_at <= ?'),
    };
  }

  create(name: string, program: Program): Made | null {
    if ((this.sql.count.get() as { n: number }).n >= MAX_SHOWS) return null;
    const { token, tokenHash } = newToken();
    let code: string;
    do code = newCode();
    while (!this.sql.insert.run(code, name, JSON.stringify(program), tokenHash, Date.now() + UNOPENED_MS).changes);
    return { show: { code, name, program, startAt: null, live: null, music: null, tokenHash }, token };
  }

  get(code: string): Show | undefined {
    const r = this.sql.get.get(code, Date.now()) as Row | undefined;
    return r && {
      code: r.code, name: r.name, program: JSON.parse(r.program), startAt: r.start_at,
      live: r.live === null ? null : JSON.parse(r.live), music: r.music === null ? null : JSON.parse(r.music), tokenHash: r.token_hash,
    };
  }

  save(s: Show): void {
    this.sql.save.run(JSON.stringify(s.program), s.startAt, s.live && JSON.stringify(s.live), s.music && JSON.stringify(s.music), Date.now() + KEEP_MS, s.code);
  }

  keep(code: string): void { this.sql.keep.run(Date.now() + KEEP_MS, code); }

  remove(code: string): void { this.sql.remove.run(code); }

  isHost(show: Show, token: string): boolean { return hostMatches(show, token); }

  sweep(now = Date.now()): void { this.sql.sweep.run(now); }

  close(): void { this.db.close(); }
}

/** The part of a show that may leave the server. Never includes the token hash. */
export const publicState = ({ code, name, program, startAt, live, music }: Show): ShowState =>
  ({ code, name, program, startAt, live, music });

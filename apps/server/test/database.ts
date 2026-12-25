import { PGlite } from '@electric-sql/pglite';
import type { Database } from '../src/postgres';

/** A real Postgres that lives inside the test. */
export function testDatabase(): Database {
  const db = new PGlite();
  return { query: (text, params) => db.query(text, params as any[]), end: () => db.close() };
}

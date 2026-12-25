import { useSyncExternalStore } from 'react';
import { SERVER_URL } from './config';

// Free hosting puts the server to sleep after 15 quiet minutes, and waking it takes about a minute.
const FRESH_MS = 10 * 60_000;
const TRY_MS = 20_000;
const GIVE_UP_MS = 150_000;
/** A server that is awake answers well before this. */
const SLOW_MS = 2500;

let heardAt = -Infinity;
let asking: Promise<boolean> | null = null;
let slow = false;
const listeners = new Set<() => void>();
const setSlow = (v: boolean) => { if (v !== slow) { slow = v; for (const f of listeners) f(); } };

/** Any answer from the server shows that it is awake. */
export function heardServer() { heardAt = Date.now(); }

async function answers(): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TRY_MS);
  try {
    const res = await fetch(`${SERVER_URL}/health`, { cache: 'no-store', signal: abort.signal });
    // While it wakes, the hosting service may send a waiting page of its own instead.
    return res.ok && (await res.json())?.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ask(): Promise<boolean> {
  const began = Date.now();
  const timer = setTimeout(() => setSlow(true), SLOW_MS);
  try {
    do {
      if (await answers()) { heardServer(); return true; }
      // With no network at all there is nothing to wait for.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      await new Promise((r) => setTimeout(r, 1500));
    } while (Date.now() - began < GIVE_UP_MS);
    return false;
  } finally {
    clearTimeout(timer);
    setSlow(false);
  }
}

/** Wakes the server when needed. True as soon as it answers; false when it can't be reached. */
export function serverAwake(): Promise<boolean> {
  if (Date.now() - heardAt < FRESH_MS) return Promise.resolve(true);
  return (asking ??= ask().finally(() => { asking = null; }));
}

export const useWaking = (): boolean =>
  useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => slow, () => false);

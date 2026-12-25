import type { CreatedShow, ErrorCode, Program, ShowLookup } from '@taara/core';
import { SERVER_URL } from './config';
import { heardServer, serverAwake } from './wake';

export type Problem = ErrorCode | 'offline' | 'server';

export const PROBLEMS: Record<Problem, string> = {
  not_found: "There's no show with that code. Check it with the host and try again.",
  forbidden: 'This show is run from another phone. Open it there, or host a new one.',
  full: 'This show has no room left. Try again in a few minutes.',
  bad_message: "That didn't go through. Try once more.",
  slow_down: 'Too many tries from this network. Wait a minute, then try again.',
  ended: 'This show has ended.',
  offline: "Can't reach Taara. Check your connection and try again.",
  server: 'Something broke on our side. Try again in a moment.',
};

export class ApiError extends Error {
  constructor(readonly problem: Problem) { super(PROBLEMS[problem]); }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  if (!(await serverAwake())) throw new ApiError('offline');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 10_000);
  try {
    const res = await fetch(`${SERVER_URL}${path}`, { ...init, signal: abort.signal });
    heardServer();
    if (res.status === 204) return undefined as T;
    const body = await res.json();
    if (!res.ok) throw new ApiError(body?.error in PROBLEMS ? body.error : 'server');
    return body as T;
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError('offline');
  } finally {
    clearTimeout(timer);
  }
}

export const createShow = (name: string, program: Program) => call<CreatedShow>('/shows', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, program }),
});
export const findShow = (code: string) => call<ShowLookup>(`/shows/${encodeURIComponent(code)}`);
export const deleteShow = (code: string, token: string) => call<void>(`/shows/${encodeURIComponent(code)}`, {
  method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
});
export const problemOf = (e: unknown): Problem => (e instanceof ApiError ? e.problem : 'server');

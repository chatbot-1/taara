import { deleteShow, findShow, ApiError } from './api';
import { dropSecret, readSecret, saveSecret } from './storage';

/** What this phone needs to run a show. Whoever holds the token is the host. */
export interface Keys { token: string; joinUrl: string }
export interface MyShow { code: string; name: string }

// Phones allow about 2 KB in one secure entry.
const MOST = 20;

export async function myShows(): Promise<MyShow[]> {
  try { return JSON.parse((await readSecret('shows')) ?? '[]') as MyShow[]; } catch { return []; }
}
const saveList = (list: MyShow[]) => saveSecret('shows', JSON.stringify(list));

export async function rememberShow({ code, name }: MyShow, keys: Keys): Promise<void> {
  await saveSecret(`show.${code}`, JSON.stringify(keys));
  const list = [{ code, name }, ...(await myShows()).filter((s) => s.code !== code)];
  for (const old of list.splice(MOST)) await dropSecret(`show.${old.code}`);
  await saveList(list);
}

export async function keysFor(code: string): Promise<Keys | null> {
  const s = await readSecret(`show.${code}`);
  return s ? (JSON.parse(s) as Keys) : null;
}

export async function forgetShow(code: string): Promise<void> {
  await dropSecret(`show.${code}`);
  await saveList((await myShows()).filter((s) => s.code !== code));
}

/** My shows that still exist. When the server can't be reached, all of them. */
export async function liveShows(): Promise<MyShow[]> {
  const list = await myShows();
  const gone = await Promise.all(list.map((s) => findShow(s.code).then(() => false, (e) => e instanceof ApiError && e.problem === 'not_found')));
  for (const [i, s] of list.entries()) if (gone[i]) await forgetShow(s.code);
  return list.filter((_, i) => !gone[i]);
}

export async function removeShow(code: string, token: string): Promise<void> {
  await deleteShow(code, token);
  await forgetShow(code);
}

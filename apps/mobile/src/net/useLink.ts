import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { LinkState, Phase, ShowLink } from './link';

const IDLE: LinkState = { status: 'connecting', refusal: null, show: null, count: 0, errorMs: null };
const noop = () => () => {};

export function useLinkState(link: ShowLink | null): LinkState {
  return useSyncExternalStore(link?.subscribe ?? noop, link?.snapshot ?? (() => IDLE), () => IDLE);
}

/** Phase and current cue, checked a few times a second. The lights themselves never go through React. */
export function usePhase(link: ShowLink | null): { phase: Phase; index: number | null } {
  const [value, setValue] = useState<{ phase: Phase; index: number | null }>({ phase: 'idle', index: null });
  useEffect(() => {
    if (!link) return;
    const check = () => {
      const phase = link.phase();
      const index = link.playing()?.index ?? null;
      setValue((v) => (v.phase === phase && v.index === index ? v : { phase, index }));
    };
    check();
    const timer = setInterval(check, 100);
    return () => clearInterval(timer);
  }, [link]);
  return value;
}

export function useResyncOnReturn(link: ShowLink | null) {
  useEffect(() => {
    if (!link) return;
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') link.resync(); });
    return () => sub.remove();
  }, [link]);
}

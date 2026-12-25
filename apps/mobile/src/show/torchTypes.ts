import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { readSecret, saveSecret } from '../net/storage';

export interface Torch {
  state: 'off' | 'starting' | 'on' | 'unavailable';
  /** Something the guest should know, such as a refused permission. */
  note: string | null;
  turnOn: () => Promise<void>;
  turnOff: () => void;
  /** Cheap enough to call every frame. */
  set: (lit: boolean) => void;
  /** How many ms early to call set() so the light lands on time. */
  lead: () => number;
  /** This phone's own correction in ms, found by the guest and remembered. */
  tune: number;
  setTune: (ms: number) => void;
  /** Must stay mounted while the flashlight is in use. */
  element: ReactNode;
}

export const TORCH_NOTES = {
  denied: 'The flashlight needs camera permission. Allow it in your settings, then try again.',
  missing: 'The flashlight can’t be used here. Your screen will still light up.',
};

export const TUNE_STEP = 20;
export const TUNE_MAX = 300;

/** Every phone model lights its flashlight after a different delay, so each phone keeps its own correction. */
export function useTune() {
  const [tune, show] = useState(0);
  const live = useRef(0);
  const apply = useCallback((ms: number) => {
    live.current = Math.max(-TUNE_MAX, Math.min(TUNE_MAX, ms));
    show(live.current);
  }, []);
  useEffect(() => { void readSecret('torch.tune').then((v) => { if (v && Number.isFinite(+v)) apply(+v); }, () => {}); }, [apply]);
  const setTune = useCallback((ms: number) => { apply(ms); void saveSecret('torch.tune', String(live.current)).catch(() => {}); }, [apply]);
  return { tune, setTune, tuned: live };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { TORCH_NOTES, useTune, type Torch } from './torchTypes';

/** The flashlight in a browser. Only some phones allow it, and only on a secure (https) page. */
export function useTorch(): Torch {
  const [state, setState] = useState<Torch['state']>('off');
  const [note, setNote] = useState<string | null>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const want = useRef(false);
  const is = useRef(false);
  const busy = useRef(false);
  const delays = useRef<number[]>([]);
  const gone = useRef(false);
  const resume = useRef(false);
  const { tune, setTune, tuned } = useTune();

  const release = useCallback(() => {
    want.current = is.current = false;
    // Stopping the camera also puts the light out.
    track.current?.stop();
    track.current = null;
  }, []);
  const turnOff = useCallback(() => { release(); setState('off'); }, [release]);

  const set = useCallback((lit: boolean) => {
    want.current = lit;
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      // One change at a time; anything asked for meanwhile is caught by the next turn.
      while (track.current && is.current !== want.current) {
        const next = want.current;
        const t0 = performance.now();
        try {
          await track.current.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
        } catch {
          release();
          if (!gone.current) { setState('unavailable'); setNote(TORCH_NOTES.missing); }
          break;
        }
        is.current = next;
        delays.current = [...delays.current.slice(-8), performance.now() - t0];
      }
      busy.current = false;
    })();
  }, [release]);

  const lead = useCallback(() => {
    const d = [...delays.current].sort((a, b) => a - b);
    return Math.min(150, d[Math.floor(d.length / 2)] ?? 0) + tuned.current;
  }, [tuned]);

  const turnOn = useCallback(async () => {
    setNote(null);
    const missing = () => { release(); setState('unavailable'); setNote(TORCH_NOTES.missing); };
    if (!navigator.mediaDevices?.getUserMedia) return missing();
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: 'environment' } } });
      const t = stream.getVideoTracks()[0]!;
      if (gone.current) return t.stop();
      track.current = t;
      if (!(t.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) return missing();
      t.onended = turnOff;
      setState('on');
    } catch (e) {
      if (gone.current) return;
      if ((e as Error).name !== 'NotAllowedError') return missing();
      setState('off');
      setNote(TORCH_NOTES.denied);
    }
  }, [release, turnOff]);

  useEffect(() => {
    gone.current = false;
    // Take the light back when the guest returns from another app.
    const hide = () => {
      if (document.hidden && track.current) { turnOff(); resume.current = true; }
      else if (!document.hidden && resume.current) { resume.current = false; void turnOn(); }
    };
    document.addEventListener('visibilitychange', hide);
    return () => { gone.current = true; document.removeEventListener('visibilitychange', hide); release(); };
  }, [release, turnOff, turnOn]);

  return { state, note, turnOn, turnOff, set, lead, tune, setTune, element: null };
}

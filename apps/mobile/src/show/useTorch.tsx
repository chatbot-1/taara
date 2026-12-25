import { CameraView, useCameraPermissions } from 'expo-camera';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { TORCH_NOTES, useTune, type Torch } from './torchTypes';

/** Holds the light's state by itself, so a flash never re-renders the screen around it. */
function Lamp({ bind, onReady, onFail }: { bind: (f: ((lit: boolean) => void) | null) => void; onReady: () => void; onFail: () => void }) {
  const [lit, setLit] = useState(false);
  useEffect(() => { bind(setLit); return () => bind(null); }, [bind]);
  return (
    <CameraView
      facing="back"
      enableTorch={lit}
      onCameraReady={onReady}
      onMountError={onFail}
      pointerEvents="none"
      style={{ position: 'absolute', width: 2, height: 2, opacity: 0.01 }}
    />
  );
}

/** The flashlight on iOS and Android. It belongs to the camera, so a tiny hidden camera view drives it. */
export function useTorch(): Torch {
  const [, ask] = useCameraPermissions();
  const [state, setState] = useState<Torch['state']>('off');
  const [note, setNote] = useState<string | null>(null);
  const { tune, setTune, tuned } = useTune();
  const lead = useCallback(() => tuned.current, [tuned]);
  const resume = useRef(false);
  const lamp = useRef<((lit: boolean) => void) | null>(null);
  const last = useRef(false);

  const set = useCallback((lit: boolean) => {
    if (last.current === lit) return;
    last.current = lit;
    lamp.current?.(lit);
  }, []);
  const bind = useCallback((f: ((lit: boolean) => void) | null) => { lamp.current = f; last.current = false; }, []);
  const turnOff = useCallback(() => { resume.current = false; set(false); setState('off'); }, [set]);
  const turnOn = async () => {
    setNote(null);
    const { granted } = await ask();
    if (granted) setState('starting');
    else setNote(TORCH_NOTES.denied);
  };
  // The system takes the camera away in the background, so take it back on return.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' && lamp.current) { turnOff(); resume.current = true; }
      else if (s === 'active' && resume.current) { resume.current = false; setState('starting'); }
    });
    return () => sub.remove();
  }, [turnOff]);

  const element = state === 'starting' || state === 'on'
    ? <Lamp bind={bind} onReady={() => setState('on')} onFail={() => { setState('unavailable'); setNote(TORCH_NOTES.missing); }} />
    : null;
  return { state, note, turnOn, turnOff, set, lead, tune, setTune, element };
}

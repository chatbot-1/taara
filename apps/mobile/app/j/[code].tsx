import { FlashGuard, TorchGate, cleanCode, cueColor, type RGB, type Spot } from '@taara/core';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { countdownFigure, plain, starFigure, syncFigure, venueFigure } from '../../src/sky/figures';
import { sky } from '../../src/sky/store';
import { PROBLEMS, findShow, problemOf, type Problem } from '../../src/net/api';
import { useWaking } from '../../src/net/wake';
import { ShowLink } from '../../src/net/link';
import { useLinkState, usePhase, useResyncOnReturn } from '../../src/net/useLink';
import { TUNE_STEP, type Torch } from '../../src/show/torchTypes';
import { useTorch } from '../../src/show/useTorch';
import { TextLink } from '../../src/ui/Actions';
import { Stage } from '../../src/ui/Stage';
import { Toggle } from '../../src/ui/Toggle';
import { MoodContext, T } from '../../src/ui/type';

const NONE: readonly number[] = [];

/** Holds the flashlight, so it stays on however the guest moves through the show. */
export default function Guest() {
  const torch = useTorch();
  return <>{torch.element}<GuestFlow torch={torch} /></>;
}

function GuestFlow({ torch }: { torch: Torch }) {
  const router = useRouter();
  const code = cleanCode(String(useLocalSearchParams<{ code: string }>().code ?? ''));
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const waking = useWaking();
  const [attempt, setAttempt] = useState(0);
  const [calm, setCalm] = useState<boolean | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);

  useEffect(() => {
    let live = true;
    setProblem(null);
    findShow(code).then((s) => { if (live) setName(s.name); }, (e) => { if (live) setProblem(problemOf(e)); });
    return () => { live = false; };
  }, [code, attempt]);

  if (problem) {
    return (
      <Stage
        mood="alert"
        figure={plain}
        actions={[
          { label: 'Try again', onPress: () => setAttempt((n) => n + 1) },
          { label: 'Enter a different code', onPress: () => router.replace('/join'), quiet: true },
        ]}
      >
        <T kind="title">This show won’t open</T>
        <T kind="lead">{PROBLEMS[problem]}</T>
      </Stage>
    );
  }
  if (calm === null) {
    return (
      <Stage
        mood="alert"
        figure={starFigure}
        back={{ label: 'Leave', onPress: () => router.replace('/') }}
        actions={name === null ? [] : [
          { label: 'Join with flashes', onPress: () => setCalm(false) },
          { label: 'Join with slow fades only', onPress: () => setCalm(true), quiet: true },
        ]}
      >
        <T kind="title">{name !== null ? name : waking ? 'Getting Taara ready, up to a minute' : 'Finding the show'}</T>
        <T kind="lead" soft>This show has flashing lights. If flashes make you or anyone near you unwell, choose slow fades.</T>
      </Stage>
    );
  }
  if (!spot) return <Place onPick={setSpot} onBack={() => setCalm(null)} />;
  return <InShow code={code} calm={calm} spot={spot} torch={torch} onMove={() => setSpot(null)} />;
}

function Place({ onPick, onBack }: { onPick: (s: Spot) => void; onBack: () => void }) {
  const [at, setAt] = useState<Spot | null>(null);
  const ref = useRef<Spot | null>(null);
  ref.current = at;
  const figure = useMemo(() => venueFigure(() => NONE, () => ref.current), []);
  const anywhere = () => onPick({ x: Math.random(), y: Math.random() });
  return (
    <Stage
      mood="join"
      figure={figure}
      back={{ label: 'Back', onPress: onBack }}
      onSky={(x, y) => setAt({ x, y })}
      skyLabel="Map of the venue with the stage at the top. Tap where you are standing."
      actions={at
        ? [{ label: 'I’m standing here', onPress: () => onPick(at) }]
        : [{ label: 'Skip this', onPress: anywhere, quiet: true }]}
    >
      <T kind="title">Where are you standing?</T>
      <T kind="lead" soft style={{ minHeight: 50 }}>{at ? 'Tap again if that’s not right.' : 'The bright line is the stage. Tap your place in the crowd.'}</T>
    </Stage>
  );
}

function InShow({ code, calm, spot, torch, onMove }: { code: string; calm: boolean; spot: Spot; torch: Torch; onMove: () => void }) {
  useKeepAwake();
  const router = useRouter();
  const [link, setLink] = useState<ShowLink | null>(null);
  useEffect(() => {
    const l = new ShowLink({ role: 'guest', code, spot });
    setLink(l);
    return () => l.close();
  }, [code, spot]);
  const { status, refusal, count, errorMs, show } = useLinkState(link);
  const { phase } = usePhase(link);
  useResyncOnReturn(link);
  const [menu, setMenu] = useState(false);
  const inset = useSafeAreaInsets();

  // The whole screen becomes this phone's pixel, painted straight from the render loop.
  useEffect(() => {
    if (!link) return;
    const out: RGB = [0, 0, 0];
    const guard = new FlashGuard();
    sky.flood = () => {
      const p = link.playing();
      return p && guard.apply(cueColor(p.look, p.ms, p.bpm, spot, calm, out), performance.now());
    };
    return () => { sky.flood = null; };
  }, [link, spot, calm]);

  // Slow fades means no flashlight: it can only be on or off.
  // Matching only happens while waiting. When a show starts, the flashlight goes straight to it.
  const [tuneOpen, setTuneOpen] = useState(false);
  const tuning = tuneOpen && phase === 'idle';
  useEffect(() => { if (phase !== 'idle') setTuneOpen(false); }, [phase]);
  const withTorch = !calm && torch.state === 'on';
  const { set: setTorch, lead } = torch;
  useEffect(() => {
    if (!link || !withTorch || tuning) return;
    const gate = new TorchGate();
    let raf = 0;
    const loop = () => {
      const p = link.playing(lead());
      setTorch(gate.next(p?.look ?? null, p?.ms ?? 0, p?.bpm ?? 120, spot, performance.now()));
      raf = requestAnimationFrame(loop);
    };
    // One blink first, so the guest sees that it works, unless the show is already on.
    const blink = !link.playing();
    if (blink) setTorch(true);
    const start = setTimeout(loop, blink ? 500 : 0);
    return () => { clearTimeout(start); cancelAnimationFrame(raf); setTorch(false); };
  }, [link, withTorch, tuning, spot, setTorch, lead]);

  const waiting = useMemo(() => (link ? syncFigure(link.now, link.settled) : starFigure), [link]);
  const counting = useMemo(() => (link ? countdownFigure(link.msLeft, plain) : plain), [link]);

  const screen = () => {
    // A server that forgets the show mid-song must not turn the lights off: this phone has the whole program.
    if (refusal && phase !== 'live' && phase !== 'countdown') {
      return (
        <Stage mood="alert" figure={plain} actions={[{ label: 'Enter a different code', onPress: () => router.replace('/join') }]}>
          <T kind="title">This show won’t open</T>
          <T kind="lead">{PROBLEMS[refusal]}</T>
        </Stage>
      );
    }
    if (phase === 'live') {
      return (
        <MoodContext.Provider value="wait">
          <View style={{ flex: 1 }}>
            <Pressable
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel="Your phone is lit. Tap for options."
              accessibilityState={{ expanded: menu }}
              onPress={() => setMenu((m) => !m)}
            />
            {menu && (
              <View style={{ backgroundColor: '#0A0B1C', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 24 + inset.bottom, gap: 4 }}>
                <T kind="heading">{withTorch ? 'Phone up, light towards the stage' : 'Hold your phone up, screen out'}</T>
                {!calm && torch.state === 'off' && (
                <TextLink label="Turn on my flashlight" onPress={() => void torch.turnOn()} />
              )}
              <TextLink label="Leave the show" onPress={() => router.replace('/')} />
              </View>
            )}
          </View>
        </MoodContext.Provider>
      );
    }
    if (phase === 'countdown') {
      return (
        <Stage mood="home" figure={counting}>
          <T kind="title">{withTorch ? 'Phones up, light towards the stage' : 'Phones up, screens out'}</T>
        </Stage>
      );
    }
    if (phase === 'done') {
      return (
        <Stage
          key="done"
          mood="finale"
          figure={starFigure}
          actions={[{ label: 'Leave the show', onPress: () => router.replace('/') }]}
        >
          <T kind="title">{count > 1 ? `You were one of ${count} lights` : 'That was you'}</T>
          <T kind="lead" soft>Stay on this screen and you’ll be in the next one too.</T>
        </Stage>
      );
    }
    const others = Math.max(0, count - 1);
    const ready = errorMs !== null && status === 'open';
    return (
      <Stage mood="wait" figure={waiting} back={{ label: 'Leave', onPress: () => router.replace('/') }}>
        <T kind="title">{ready ? 'You’re in!' : status === 'lost' ? 'Reconnecting' : 'Getting ready'}</T>
        <T kind="lead" soft accessibilityLiveRegion="polite">
          {!show ? 'Connecting to the show.'
            : `Keep this screen open and bright. ${show.name} starts by itself when the host is ready${others ? `, for you and ${others} other ${others === 1 ? 'phone' : 'phones'}` : ''}.`}
        </T>
        <View style={{ marginTop: 12 }}>
          {!calm && torch.state !== 'unavailable' && (
            <Toggle
              label="Flashlight"
              hint={withTorch ? 'It will flash with the show' : 'Make your phone even brighter'}
              on={withTorch}
              busy={torch.state === 'starting'}
              onPress={() => (withTorch ? torch.turnOff() : void torch.turnOn())}
            />
          )}
          {!calm && torch.note && <T kind="strong" color="#FF9DB8" role="alert" style={{ marginTop: 8 }}>{torch.note}</T>}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 12, paddingBottom: inset.bottom }}>
          <TextLink label="Change my place" onPress={onMove} />
          {withTorch && <TextLink label="Flashlight out of step?" onPress={() => setTuneOpen(true)} />}
        </View>
      </Stage>
    );
  };

  if (tuning && withTorch) return <Tune torch={torch} onDone={() => setTuneOpen(false)} />;
  return screen();
}

/** The screen and flashlight blink together once a second; the guest nudges one until they agree. */
function Tune({ torch, onDone }: { torch: Torch; onDone: () => void }) {
  const { set, lead, tune, setTune } = torch;
  useEffect(() => {
    const PERIOD = 1000;
    const BRIGHT: RGB = [1, 0.95, 0.86];
    const DARK: RGB = [0.04, 0.043, 0.11];
    const lit = (t: number) => ((t % PERIOD) + PERIOD) % PERIOD < 250;
    const before = sky.flood;
    sky.flood = () => (lit(performance.now()) ? BRIGHT : DARK);
    let raf = 0;
    const loop = () => { set(lit(performance.now() + lead())); raf = requestAnimationFrame(loop); };
    loop();
    return () => { cancelAnimationFrame(raf); set(false); sky.flood = before; };
  }, [set, lead]);
  return (
    <Stage
      mood="wait"
      figure={plain}
      actions={[
        { label: 'They match', onPress: onDone },
        { label: 'Screen is first', onPress: () => setTune(tune + TUNE_STEP), quiet: true },
        { label: 'Flashlight is first', onPress: () => setTune(tune - TUNE_STEP), quiet: true },
      ]}
    >
      <View style={{ backgroundColor: '#1B1D3A', borderRadius: 26, padding: 20, gap: 6 }}>
        <T kind="heading">Make them blink together</T>
        <T>Hold your phone near a wall to see both. Which one blinks first?</T>
        <T kind="strong" accessibilityLiveRegion="polite">{tune === 0 ? 'No correction yet' : `Flashlight moved ${Math.abs(tune)} ms ${tune > 0 ? 'earlier' : 'later'}`}</T>
      </View>
    </Stage>
  );
}

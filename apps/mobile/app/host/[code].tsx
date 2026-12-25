import { cleanCode, cueAt, type Look, type Program } from '@taara/core';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { countdownFigure, crowdFigure, musicFigure, plain, venueFigure } from '../../src/sky/figures';
import { PROBLEMS, problemOf } from '../../src/net/api';
import { ShowLink } from '../../src/net/link';
import { forgetShow, keysFor, removeShow, type Keys } from '../../src/net/myShows';
import { useLinkState, usePhase, useResyncOnReturn } from '../../src/net/useLink';
import { Invite } from '../../src/show/Invite';
import { LivePads } from '../../src/show/LivePads';
import { ProgramEditor } from '../../src/show/ProgramEditor';
import { useEar } from '../../src/show/useEar';
import { forgetSong, useSong } from '../../src/show/useSong';
import { TextLink } from '../../src/ui/Actions';
import { Stage } from '../../src/ui/Stage';
import { T, useMood } from '../../src/ui/type';

const TABS = { invite: 'Invite guests', live: 'Play live', program: 'Edit show' } as const;
type Tab = keyof typeof TABS;

export default function Console() {
  const router = useRouter();
  const code = cleanCode(String(useLocalSearchParams<{ code: string }>().code ?? ''));
  const [secret, setSecret] = useState<Keys | 'missing' | null>(null);
  useEffect(() => {
    void keysFor(code).then((k) => setSecret(k ?? 'missing'), () => setSecret('missing'));
  }, [code]);
  if (secret === null) return <Stage mood="host" figure={plain} />;
  if (secret === 'missing') return <Refused text={PROBLEMS.forbidden} onNew={() => router.replace('/host')} />;
  return <Running code={code} token={secret.token} joinUrl={secret.joinUrl} />;
}

function Refused({ text, onNew }: { text: string; onNew: () => void }) {
  return (
    <Stage mood="alert" figure={plain} back={{ label: 'Home' }} actions={[{ label: 'Host a new show', onPress: onNew }]}>
      <T kind="title">You can’t run this show here</T>
      <T kind="lead">{text}</T>
    </Stage>
  );
}

function Running({ code, token, joinUrl }: { code: string; token: string; joinUrl: string }) {
  useKeepAwake();
  const router = useRouter();
  const [link, setLink] = useState<ShowLink | null>(null);
  useEffect(() => {
    const l = new ShowLink({ role: 'host', code, token });
    setLink(l);
    return () => l.close();
  }, [code, token]);
  const { status, refusal, show, count } = useLinkState(link);
  const { phase, index } = usePhase(link);
  useResyncOnReturn(link);
  const deck = useSong(code, link);
  const ear = useEar(link);
  const hearing = !!ear && ear.state !== 'off';
  const songDeck = useRef(deck);
  songDeck.current = deck;
  const [tab, setTab] = useState<Tab>('invite');

  // A cue being edited loops on the sky, but never over a running show.
  const flushEdits = useRef<(() => void) | null>(null);
  const preview = useRef<{ look: Look; bpm: number; from: number } | null>(null);
  const setPreview = (p: { look: Look; bpm: number } | null) => {
    preview.current = p && { ...p, from: performance.now() };
  };
  const toMusic = hearing || !!show?.music;
  const feed = ear?.feed;
  const handPlayed = !!show?.live;
  const figure = useMemo(() => {
    if (!link) return plain;
    // One object that moves to the sound, unless the host is playing the crowd by hand.
    if (toMusic && feed && !handPlayed) return musicFigure(feed);
    const venue = venueFigure(() => link.spots, () => null);
    const crowd = crowdFigure(() => {
      const p = link.playing();
      if (p) return p;
      const { current: d } = songDeck;
      const at = d?.previewing && d.song ? d.position() : null;
      const program = link.state.show?.program;
      if (at !== null && program) {
        const c = cueAt(program, (at - d!.song!.beat.firstBeat) * 1000);
        return c && { look: c.cue, ms: c.ms, bpm: program.bpm };
      }
      const v = preview.current;
      return v && { look: v.look, bpm: v.bpm, ms: performance.now() - v.from };
    }, venue);
    return countdownFigure(link.msLeft, crowd);
  }, [link, toMusic, feed, handPlayed]);

  const over = refusal === 'not_found' || refusal === 'ended';
  useEffect(() => { if (over) { void forgetShow(code); void forgetSong(code); } }, [over, code]);
  if (refusal) {
    return <Refused text={over ? 'This show has ended. Host a new one to get a fresh code.' : PROBLEMS[refusal]} onNew={() => router.replace('/host')} />;
  }
  const running = phase === 'countdown' || (show?.startAt != null && phase === 'live');
  const lit = show?.live != null;
  const people = count === 0 ? 'No phones yet. Share the code below.' : count === 1 ? '1 phone is in' : `${count} phones are in`;
  const saveProgram = (program: Program) => link?.command({ t: 'program', program });

  return (
    <Stage
      mood="host"
      figure={figure}
      skyShare={toMusic && tab !== 'live' ? 0.42 : tab === 'invite' && !running ? 0.13 : 0.3}
      topOn={hearing}
      skyLabel="The crowd seen from above"
      back={{ label: 'Home', onPress: () => router.replace('/') }}
      actions={!show ? [] : running
        ? [
          ...(deck?.needsTap ? [{ label: 'Play the song', onPress: deck.arm, quiet: true }] : []),
          { label: 'Stop the show', onPress: () => link?.command({ t: 'stop' }) },
        ]
        : [
          ...(lit ? [{ label: 'Lights off', onPress: () => link?.command({ t: 'release' }), quiet: true }] : []),
          hearing ? {
            label: ear.state === 'found' ? 'Start with the music' : 'Listening for the beat', busy: ear.state !== 'found',
            onPress: () => { flushEdits.current?.(); ear.start(); },
          } : { label: phase === 'done' ? 'Start the show again' : 'Start the show', onPress: () => { deck?.arm(); flushEdits.current?.(); link?.command({ t: 'start' }); } },
        ]}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
        <T kind="title" numberOfLines={2}>{show?.name ?? 'Opening your show'}</T>
        <T kind="lead" soft accessibilityLiveRegion="polite">
          {status === 'lost' ? 'Connection dropped. Phones carry on by themselves while you reconnect.' : show ? people : ' '}
        </T>
      </View>
      {show && (
        <>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginHorizontal: 16, marginVertical: 14, padding: 4, borderRadius: 26, backgroundColor: '#13152B' }}>
            {(Object.keys(TABS) as Tab[]).map((k) => (
              <TabButton key={k} label={TABS[k]} on={k === tab} onPress={() => { setPreview(null); deck?.pause(); setTab(k); }} />
            ))}
          </View>
          {tab === 'invite' && <Invite code={code} joinUrl={joinUrl} />}
          {tab === 'program' && (
            <ProgramEditor program={show.program} locked={running} current={index} onChange={saveProgram} onPreview={setPreview} flushRef={flushEdits} deck={deck} ear={ear} toMusic={toMusic} />
          )}
          {tab === 'program' && !running && !toMusic && <DeleteShow code={code} name={show.name} token={token} onDone={() => router.replace('/host')} />}
          {tab === 'live' && (
            <LivePads
              live={show.live}
              running={running}
              onFire={(look) => link?.command({ t: 'live', look })}
              onRelease={() => link?.command({ t: 'release' })}
            />
          )}
        </>
      )}
    </Stage>
  );
}

/** Asks once more, by name, because the guests' code stops working too. */
function DeleteShow({ code, name, token, onDone }: { code: string; name: string; token: string; onDone: () => void }) {
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    try { await removeShow(code, token); await forgetSong(code); onDone(); } catch (e) { setError(PROBLEMS[problemOf(e)]); setBusy(false); }
  };
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 24, gap: 4 }}>
      {!asked ? <TextLink label="Delete this show" onPress={() => setAsked(true)} /> : (
        <>
          <T kind="strong" style={{ paddingHorizontal: 8 }}>{`Delete “${name}”? Its code and QR will stop working.`}</T>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <TextLink label={busy ? 'Deleting' : 'Delete the show'} color="#FF9DB8" onPress={() => { if (!busy) void remove(); }} />
            <TextLink label="Keep it" onPress={() => setAsked(false)} />
          </View>
        </>
      )}
      {error && <T kind="strong" color="#FF9DB8" role="alert" style={{ paddingHorizontal: 8 }}>{error}</T>}
    </View>
  );
}

function TabButton({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const mood = useMood();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      aria-selected={on}
      onPress={onPress}
      style={{ flex: 1, minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? mood.slab : 'transparent' }}
    >
      <T kind="strong" color={on ? mood.ink : mood.text}>{label}</T>
    </Pressable>
  );
}

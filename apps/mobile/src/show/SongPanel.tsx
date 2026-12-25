import { LIGHTS, MAX_BPM, MIN_BPM, beatMs, composeShow, type Program } from '@taara/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, type HostInstance } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { TextLink } from '../ui/Actions';
import { Press } from '../ui/Press';
import { T, useMood } from '../ui/type';
import type { Song, SongDeck } from './songTypes';

const BARS = 96;
const NUDGE_S = 0.02;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

interface Props { deck: SongDeck; program: Program; onProgram: (p: Program) => boolean }

/** The host's song: its shape in the colours of the show, and one tap to write a show for it. */
export function SongPanel({ deck, program, onProgram }: Props) {
  const mood = useMood();
  const { song, busy, error } = deck;
  const [before, setBefore] = useState<Program | null>(null);
  const latest = useRef(program);
  latest.current = program;

  const choose = async () => {
    const chosen = await deck.choose(latest.current.bpm);
    if (chosen) { setBefore(null); onProgram({ ...latest.current, bpm: chosen.beat.bpm }); }
  };
  if (busy || !song) {
    return (
      <View style={{ gap: 8 }}>
        <Press
          disabled={busy}
          accessibilityState={{ busy, disabled: busy }}
          onPress={() => void choose()}
          style={{ backgroundColor: '#2A2D57', borderRadius: 26, padding: 18, minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: 16 }}
        >
          {busy ? <ActivityIndicator color={mood.text} /> : <Idle color={mood.text} />}
          <View style={{ flex: 1 }}>
            <T kind="heading">{busy ? 'Listening to your song' : 'Use a song file'}</T>
            <T soft>{busy ? 'Finding the beat' : 'Taara writes a show just for it. The song stays on this device.'}</T>
          </View>
        </Press>
        {error && <T kind="strong" color="#FF9DB8" role="alert">{error}</T>}
      </View>
    );
  }

  const speed = (by: number) => {
    const bpm = Math.round(song.beat.bpm * by * 100) / 100;
    if (onProgram({ ...program, bpm })) deck.setBeat({ ...song.beat, bpm });
  };
  const nudge = (by: number) => deck.setBeat({ ...song.beat, firstBeat: Math.max(-1, song.beat.firstBeat + by) });
  const compose = () => { if (onProgram(composeShow(song.onsets, song.beat, program.cues))) setBefore(program); };

  return (
    <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 14, gap: 12 }}>
      <View style={{ paddingHorizontal: 4 }}>
        <T kind="heading" numberOfLines={1}>{song.name}</T>
        <T soft>{`${clock(song.seconds)} minutes, ${Math.round(song.beat.bpm)} beats a minute`}</T>
      </View>
      {!song.sure && <T kind="strong" color="#FF9DB8">Taara couldn’t hear a steady beat. Play the song and tap along to it below.</T>}
      <Wave song={song} program={program} deck={deck} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Press onPress={() => (deck.previewing ? deck.pause() : deck.preview())} style={{ flex: 1, minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: '#2A2D57' }}>
          <T kind="strong">{deck.previewing ? 'Pause' : 'Play with the lights'}</T>
        </Press>
      </View>
      <Press onPress={compose} style={{ minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: mood.slab }}>
        <T kind="strong" color={mood.ink}>Make a show from this song</T>
      </Press>
      {before && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 4 }}>
          <T soft style={{ flex: 1 }}>Your new show is ready.</T>
          <TextLink label="Undo" onPress={() => { if (onProgram(before)) { deck.setBeat({ ...song.beat, bpm: before.bpm }); setBefore(null); } }} />
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
        <TextLink label="Lights are late" onPress={() => nudge(-NUDGE_S)} />
        <TextLink label="Lights are early" onPress={() => nudge(NUDGE_S)} />
        {song.beat.bpm / 2 >= MIN_BPM && <TextLink label="Half speed" onPress={() => speed(0.5)} />}
        {song.beat.bpm * 2 <= MAX_BPM && <TextLink label="Double speed" onPress={() => speed(2)} />}
        <TextLink label="Change song" onPress={() => void choose()} />
        <TextLink label="Remove song" onPress={() => { setBefore(null); deck.remove(); }} />
      </View>
    </View>
  );
}

const Idle = ({ color }: { color: string }) => (
  <Svg width={44} height={40} viewBox="0 0 44 40">
    {[12, 26, 38, 20, 32, 14].map((h, i) => <Rect key={i} x={i * 7.5} y={(40 - h) / 2} width={4.5} height={h} rx={2.25} fill={color} />)}
  </Svg>
);

function Wave({ song, program, deck }: { song: Song; program: Program; deck: SongDeck }) {
  const width = useRef(1);
  const head = useRef<HostInstance>(null);
  const bars = useMemo(() => {
    const { level, rate } = song.onsets;
    const size = level.length / BARS;
    const heights = Array.from({ length: BARS }, (_, i) => {
      let top = 0;
      for (let j = Math.floor(i * size); j < (i + 1) * size && j < level.length; j++) top = Math.max(top, level[j]!);
      return top;
    });
    const loudest = Math.max(...heights, 1e-6);
    const beat = beatMs(program.bpm) / 1000;
    return heights.map((h, i) => {
      let left = ((i + 0.5) * size) / rate - song.beat.firstBeat;
      const cue = left < 0 ? undefined : program.cues.find((c) => (left -= c.beats * beat) < 0);
      return { h: 6 + 66 * (h / loudest), fill: cue ? LIGHTS[cue.a === 'raat' ? cue.b : cue.a].hex : '#4A4D78' };
    });
  }, [song, program]);

  // Moved by hand, sixty times a second, without drawing the panel again.
  useEffect(() => {
    let frame = 0;
    const move = () => {
      const at = deck.position();
      const el = head.current as unknown as HTMLElement | null;
      if (el?.style) {
        el.style.opacity = at === null ? '0' : '1';
        el.style.transform = `translateX(${((at ?? 0) / song.seconds) * width.current}px)`;
      }
      frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [song.seconds, deck.position]);

  return (
    <View
      onLayout={(e) => { width.current = e.nativeEvent.layout.width; }}
      accessibilityLabel="The shape of the song. Tap a place to play from there."
      style={{ height: 80, justifyContent: 'center', cursor: 'pointer' } as object}
      onStartShouldSetResponder={() => true}
      onResponderRelease={(e) => {
        const box = (e.currentTarget as unknown as HTMLElement).getBoundingClientRect();
        deck.preview(Math.min(1, Math.max(0, (e.nativeEvent.pageX - box.left - window.scrollX) / box.width)) * song.seconds);
      }}
    >
      <Svg width="100%" height={80} viewBox={`0 0 ${BARS * 4} 80`} preserveAspectRatio="none">
        {bars.map((b, i) => <Rect key={i} x={i * 4 + 0.6} y={(80 - b.h) / 2} width={2.8} height={b.h} rx={1.4} fill={b.fill} />)}
      </Svg>
      <View ref={head} pointerEvents="none" style={{ position: 'absolute', left: -1.5, top: 0, width: 3, height: 80, borderRadius: 2, backgroundColor: '#FFFFFF', opacity: 0 }} />
    </View>
  );
}

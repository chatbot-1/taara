import {
  EFFECTS, LIGHTS, lockBeat, MAX_BPM, MAX_CUES, MAX_PROGRAM_MS, MIN_BPM, programMs, type Cue, type Look, type Program,
} from '@taara/core';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { TextLink } from '../ui/Actions';
import { Press } from '../ui/Press';
import { Swatch } from '../ui/Swatch';
import { T, useMood } from '../ui/type';
import { EarPanel } from './EarPanel';
import type { Ear } from './earTypes';
import { SongPanel } from './SongPanel';
import type { SongDeck } from './songTypes';
import { Choices, EffectPicker, LightPicker } from './pickers';

interface Props {
  program: Program;
  locked: boolean;
  current: number | null;
  onChange: (p: Program) => void;
  /** Filled with a function that sends any unsent edit straight away. */
  flushRef: { current: (() => void) | null };
  onPreview: (p: { look: Look; bpm: number } | null) => void;
  /** The host's song, where songs are possible. */
  deck: SongDeck | null;
  /** Follows music from other apps. */
  ear: Ear | null;
  /** The lights follow music now, so the parts below don't apply. */
  toMusic: boolean;
}
const LENGTHS = [4, 8, 16, 32, 64];
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;

/** The show as a list of parts, in the order they play. */
export function ProgramEditor({ program, locked, current, onChange, onPreview, flushRef, deck, ear, toMusic }: Props) {
  const mood = useMood();
  const [draft, setDraft] = useState(program);
  const [open, setOpen] = useState<number | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const taps = useRef<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Program | null>(null);
  const save = useRef(onChange);
  save.current = onChange;

  // Edits show at once and are sent when the hand pauses.
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    if (pending.current) save.current(pending.current);
    pending.current = null;
  };
  useEffect(() => { flushRef.current = flush; return () => { flushRef.current = null; flush(); }; }, []);
  useEffect(() => { if (!pending.current) setDraft(program); }, [program]);
  useEffect(() => { if (locked) { setOpen(null); onPreview(null); } }, [locked]);

  const commit = (next: Program, show: number | null = open): boolean => {
    if (programMs(next) > MAX_PROGRAM_MS) { setWarning('A show can last ten minutes at most. Shorten a part first.'); return false; }
    setWarning(null);
    setDraft(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 350);
    const cue = show === null ? null : next.cues[show];
    onPreview(cue ? { look: { effect: cue.effect, a: cue.a, b: cue.b }, bpm: next.bpm } : null);
    return true;
  };
  const edit = (i: number, part: Partial<Cue>) => commit({ ...draft, cues: draft.cues.map((c, j) => (j === i ? { ...c, ...part } : c)) });
  const toggle = (i: number) => {
    const next = open === i ? null : i;
    setOpen(next);
    const c = next === null ? null : draft.cues[next]!;
    onPreview(c && { look: { effect: c.effect, a: c.a, b: c.b }, bpm: draft.bpm });
  };
  const move = (i: number, by: -1 | 1) => {
    const cues = [...draft.cues];
    [cues[i], cues[i + by]] = [cues[i + by]!, cues[i]!];
    if (commit({ ...draft, cues }, i + by)) setOpen(i + by);
  };
  const remove = (i: number) => { if (commit({ ...draft, cues: draft.cues.filter((_, j) => j !== i) }, null)) setOpen(null); };
  const add = () => {
    const at = draft.cues.length;
    const last = draft.cues[at - 1]!;
    if (commit({ ...draft, cues: [...draft.cues, { effect: 'glow', a: last.b, b: last.a, beats: 16 }] }, at)) setOpen(at);
  };
  const song = deck?.song ?? null;
  const tempo = (raw: number) => {
    const near = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(raw)));
    // With a song at hand, a rough tap is enough: the song itself gives the exact tempo.
    const beat = song && lockBeat(song.onsets, near, 0.05);
    if (commit({ ...draft, bpm: beat ? beat.bpm : near }) && beat) deck!.setBeat(beat);
  };
  const tap = () => {
    const now = performance.now();
    const t = taps.current;
    if (t.length && now - t[t.length - 1]! > 2000) t.length = 0;
    t.push(now);
    if (t.length > 8) t.shift();
    if (t.length >= 4) tempo(60_000 / ((t[t.length - 1]! - t[0]!) / (t.length - 1)));
  };

  if (ear && toMusic) return <View style={{ paddingHorizontal: 16, paddingBottom: 24 }}><EarPanel ear={ear} running={locked} /></View>;

  let start = 0;
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
      <T soft style={{ paddingHorizontal: 4 }}>{locked ? 'Stop the show to change it.' : `${clock(programMs(draft))} minutes long. Tap a part to change it.`}</T>
      {warning && <T kind="strong" color="#FF9DB8" role="alert">{warning}</T>}
      {ear && !song && !deck?.busy && !locked && <EarPanel ear={ear} running={false} />}
      {!locked && deck && <SongPanel deck={deck} program={draft} onProgram={(p) => { const ok = commit(p, null); if (ok) setOpen(null); return ok; }} />}
      {!locked && (
        <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {!song && <Round label="−" name="Slower" onPress={() => tempo(draft.bpm - 1)} />}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <T kind="title">{Math.round(draft.bpm)}</T>
              <T soft>beats a minute</T>
            </View>
            {!song && <Round label="+" name="Faster" onPress={() => tempo(draft.bpm + 1)} />}
          </View>
          <Press onPress={tap} style={{ minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: '#2A2D57' }}>
            <T kind="strong">{song ? 'Wrong tempo? Tap here to the beat' : 'Or tap here to the beat of the song'}</T>
          </Press>
        </View>
      )}
      {draft.cues.map((c, i) => {
        const at = start;
        start += (c.beats * 60_000) / draft.bpm;
        const on = open === i;
        const playing = current === i;
        return (
          <View key={i} style={{ backgroundColor: on ? '#1B1D3A' : '#13152B', borderRadius: 26, borderWidth: 3, borderColor: on || playing ? mood.text : '#13152B' }}>
            <Press
              accessibilityLabel={`${EFFECTS[c.effect].name}, ${LIGHTS[c.a].name} and ${LIGHTS[c.b].name}, ${c.beats} beats, from ${clock(at)}`}
              accessibilityState={{ expanded: on, disabled: locked }}
              aria-expanded={on}
              disabled={locked}
              onPress={() => toggle(i)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12 }}
            >
              <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: '#05060F', padding: 5 }}>
                <Swatch look={c} cols={12} rows={6} step={8} />
              </View>
              <View style={{ flex: 1 }}>
                <T kind="heading">{EFFECTS[c.effect].name}</T>
                <T soft>{playing ? 'Playing now' : `Starts at ${clock(at)}`}</T>
              </View>
            </Press>
            {on && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 16 }}>
                <EffectPicker value={c.effect} onPick={(effect) => edit(i, { effect })} />
                <LightPicker label="Main colour" value={c.a} onPick={(a) => edit(i, { a })} />
                <LightPicker label="Second colour" value={c.b} onPick={(b) => edit(i, { b })} />
                <Choices label="Length in beats" options={LENGTHS.map((n) => ({ key: n, name: String(n) }))} value={c.beats} perRow={5} onPick={(beats) => edit(i, { beats })} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {i > 0 && <TextLink label="Move up" onPress={() => move(i, -1)} />}
                  {i < draft.cues.length - 1 && <TextLink label="Move down" onPress={() => move(i, 1)} />}
                  {draft.cues.length > 1 && <TextLink label="Remove" onPress={() => remove(i)} />}
                </View>
              </View>
            )}
          </View>
        );
      })}
      {!locked && draft.cues.length < MAX_CUES && (
        <Press onPress={add} style={{ minHeight: 60, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: mood.deep }}>
          <T kind="heading">Add a part</T>
        </Press>
      )}
    </View>
  );
}

function Round({ label, name, onPress }: { label: string; name: string; onPress: () => void }) {
  const mood = useMood();
  return (
    <Press accessibilityLabel={name} onPress={onPress} style={{ width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2A2D57' }}>
      <T kind="strong" color={mood.text} style={{ fontSize: 28, lineHeight: 34 }}>{label}</T>
    </Press>
  );
}

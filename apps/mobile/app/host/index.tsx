import { PRESETS, beatMs, cueAt, programMs, showNameSchema } from '@taara/core';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MOODS } from '../../src/sky/moods';
import { crowdFigure, plain } from '../../src/sky/figures';
import { PROBLEMS, createShow, problemOf } from '../../src/net/api';
import { liveShows, myShows, rememberShow, type MyShow } from '../../src/net/myShows';
import { useWaking } from '../../src/net/wake';
import { TextLink } from '../../src/ui/Actions';
import { Press } from '../../src/ui/Press';
import { Field } from '../../src/ui/Field';
import { Stage } from '../../src/ui/Stage';
import { Swatch } from '../../src/ui/Swatch';
import { T } from '../../src/ui/type';

const minutes = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}`;

export default function NewShow() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState(PRESETS[0]!);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<MyShow[]>([]);
  const waking = useWaking();
  const [all, setAll] = useState(false);
  useEffect(() => {
    let here = true;
    const put = (list: MyShow[]) => { if (here) setMine(list); };
    void myShows().then(put).then(liveShows).then(put);
    return () => { here = false; };
  }, []);

  const figure = useMemo(() => {
    const began = performance.now();
    const { program } = picked;
    // Open the preview on the cover, and loop it.
    const from = program.cues.slice(0, picked.cover).reduce((n, c) => n + c.beats, 0) * beatMs(program.bpm);
    const total = programMs(program);
    return crowdFigure(() => {
      const c = cueAt(program, (performance.now() - began + from) % total);
      return c && { look: c.cue, ms: c.ms, bpm: program.bpm };
    }, plain);
  }, [picked]);

  const create = async () => {
    const parsed = showNameSchema.safeParse(name.trim() || picked.name);
    if (!parsed.success) return setError('Use a name of up to 40 letters, numbers or symbols.');
    setBusy(true);
    setError(null);
    try {
      const made = await createShow(parsed.data, picked.program);
      await rememberShow(made.show, { token: made.token, joinUrl: made.joinUrl });
      router.replace(`/host/${made.show.code}`);
    } catch (e) {
      setError(PROBLEMS[problemOf(e)]);
      setBusy(false);
    }
  };

  return (
    <Stage
      mood="host"
      figure={figure}
      skyShare={0.26}
      back={{ label: 'Back' }}
      actions={[{ label: busy ? (waking ? 'Getting Taara ready, up to a minute' : 'Creating the show') : 'Create the show', onPress: () => void create(), busy }]}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, gap: 18 }}>
        {mine.length > 0 && (
          <View style={{ gap: 10, paddingBottom: 10 }}>
            <T kind="title">Your shows</T>
            {(all ? mine : mine.slice(0, 3)).map((s) => (
              <Press
                key={s.code}
                accessibilityLabel={`Open ${s.name}, code ${[...s.code].join(' ')}`}
                onPress={() => router.replace(`/host/${s.code}`)}
                style={{ backgroundColor: '#2A2D57', borderRadius: 22, minHeight: 60, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <T kind="heading" numberOfLines={1} style={{ flex: 1 }}>{s.name}</T>
                <T kind="strong" style={{ letterSpacing: 2 }}>{s.code}</T>
              </Press>
            ))}
            {!all && mine.length > 3 && <TextLink label={`See all ${mine.length}`} onPress={() => setAll(true)} />}
          </View>
        )}
        <T kind="title">{mine.length ? 'Host a new show' : 'Host a show'}</T>
        <Field
          label="Name of your event" placeholder={picked.name} value={name} maxLength={40} error={error}
          onChangeText={(v) => { setName(v); setError(null); }} returnKeyType="done"
        />
        <T kind="strong">Choose a show. You can change it later.</T>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Choose a show" style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 16 }}>
        {PRESETS.map((p) => {
          const on = p.id === picked.id;
          const look = p.program.cues[p.cover]!;
          return (
            <Press
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() => setPicked(p)}
              style={{
                backgroundColor: on ? '#2A2D57' : '#13152B', borderRadius: 26, borderWidth: 3, borderColor: on ? MOODS.host.text : '#13152B',
                paddingLeft: 18, paddingRight: 14, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 16,
              }}
            >
              <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: '#05060F', padding: 6 }}>
                <Swatch look={look} cols={9} rows={8} step={8} />
              </View>
              <View style={{ flex: 1 }}>
                <T kind="heading">{p.name}</T>
                <T soft>{p.hint}</T>
                <T soft>{`${minutes(programMs(p.program))} minutes`}</T>
              </View>
              <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: on ? MOODS.host.text : '#6C6F99', backgroundColor: on ? MOODS.host.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {on && <Svg width={16} height={16} viewBox="0 0 16 16"><Path d="M3 8.5l3.4 3.4L13 4.8" stroke={MOODS.host.ink} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>}
              </View>
            </Press>
          );
        })}
      </View>
    </Stage>
  );
}

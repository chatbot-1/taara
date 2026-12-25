import { EFFECTS, EFFECT_KEYS, LIVE_MIN_GAP_MS, type LightKey, type LiveCue, type Look } from '@taara/core';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Press } from '../ui/Press';
import { Swatch } from '../ui/Swatch';
import { T, useMood } from '../ui/type';
import { LightPicker } from './pickers';

interface Props { live: LiveCue | null; running: boolean; onFire: (look: Look) => void; onRelease: () => void }

/** Play the crowd by hand. A pad changes every phone at once. */
export function LivePads({ live, running, onFire, onRelease: release }: Props) {
  const mood = useMood();
  // The server ignores taps that come too fast. Hold the newest one and send it as soon as it will count.
  const sent = useRef(-Infinity);
  const queued = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unqueue = () => { if (queued.current) clearTimeout(queued.current); queued.current = null; };
  useEffect(() => unqueue, []);
  const [asked, setAsked] = useState<Look | null>(null);
  useEffect(() => { if (!queued.current) setAsked(null); }, [live]);
  const fire = (look: Look) => {
    unqueue();
    setAsked(look);
    const go = () => { queued.current = null; sent.current = performance.now(); onFire(look); };
    const wait = sent.current + LIVE_MIN_GAP_MS + 60 - performance.now();
    if (wait <= 0) go(); else queued.current = setTimeout(go, wait);
  };
  const onRelease = () => { unqueue(); setAsked(null); release(); };
  const current = asked ?? live;
  const [a, setA] = useState<LightKey>('firozi');
  const [b, setB] = useState<LightKey>('rani');
  const recolor = (next: { a?: LightKey; b?: LightKey }) => {
    if (next.a) setA(next.a);
    if (next.b) setB(next.b);
    if (current) fire({ effect: current.effect, a: next.a ?? a, b: next.b ?? b });
  };
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 14 }}>
      <T soft style={{ paddingHorizontal: 4 }}>Tap an effect. Every phone changes at once.</T>
      {running && live && (
        <Press onPress={onRelease} style={{ minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: mood.deep }}>
          <T kind="strong">Go back to the planned show</T>
        </Press>
      )}
      {[0, 2, 4, 6].map((r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 12 }}>
          {EFFECT_KEYS.slice(r, r + 2).map((effect) => {
            const on = current?.effect === effect;
            return (
              <Press
                key={effect}
                accessibilityHint={EFFECTS[effect].hint}
                accessibilityState={{ selected: on }}
                aria-pressed={on}
                onPress={() => fire({ effect, a, b })}
                style={{
                  flex: 1, borderRadius: 26, paddingTop: 14, paddingBottom: 12, alignItems: 'center', gap: 8, overflow: 'hidden',
                  backgroundColor: on ? '#2A2D57' : '#13152B', borderWidth: 3, borderColor: on ? mood.text : '#13152B',
                }}
              >
                <Swatch look={{ effect, a, b }} cols={14} rows={8} step={10} />
                <T kind="heading">{EFFECTS[effect].name}</T>
              </Press>
            );
          })}
        </View>
      ))}
      <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 16, gap: 8 }}>
        <LightPicker label="Main colour" value={a} onPick={(k) => recolor({ a: k })} />
        <LightPicker label="Second colour" value={b} onPick={(k) => recolor({ b: k })} />
      </View>
    </View>
  );
}

import { EFFECTS, EFFECT_KEYS, LIGHTS, LIGHT_KEYS, type EffectKey, type LightKey } from '@taara/core';
import { View } from 'react-native';
import { Press } from '../ui/Press';
import { T, useMood } from '../ui/type';

export function LightPicker({ label, value, onPick }: { label: string; value: LightKey; onPick: (k: LightKey) => void }) {
  const mood = useMood();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <T kind="strong">{`${label}: ${LIGHTS[value].name}`}</T>
      <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
        {LIGHT_KEYS.map((k) => {
          const on = k === value;
          return (
            <Press
              key={k}
              accessibilityRole="radio"
              accessibilityLabel={LIGHTS[k].name}
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() => onPick(k)}
              style={{ flex: 1, height: 54, alignItems: 'center', justifyContent: 'center' }}
            >
              <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: on ? mood.text : 'transparent' }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: LIGHTS[k].hex, borderWidth: k === 'raat' ? 1.5 : 0, borderColor: mood.soft }} />
              </View>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

/** Equal-width choices in rows, for effects and lengths. */
export function Choices<K extends string | number>({ label, options, value, perRow, onPick }: {
  label: string; options: { key: K; name: string }[]; value: K; perRow: number; onPick: (k: K) => void;
}) {
  const mood = useMood();
  const rows = Array.from({ length: Math.ceil(options.length / perRow) }, (_, r) => options.slice(r * perRow, (r + 1) * perRow));
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 8 }}>
      <T kind="strong">{label}</T>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
          {row.map(({ key, name }) => {
            const on = key === value;
            return (
              <Press
                key={key}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                onPress={() => onPick(key)}
                style={{ flex: 1, minHeight: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? mood.slab : '#2A2D57' }}
              >
                <T kind="strong" color={on ? mood.ink : mood.text}>{name}</T>
              </Press>
            );
          })}
        </View>
      ))}
    </View>
  );
}
export const EffectPicker = ({ value, onPick }: { value: EffectKey; onPick: (k: EffectKey) => void }) => (
  <Choices label="Effect" options={EFFECT_KEYS.map((key) => ({ key, name: EFFECTS[key].name }))} value={value} perRow={4} onPick={onPick} />
);

import { DESIGNS, DESIGN_KEYS, LIGHTS, type LightKey } from '@taara/core';
import { View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { designPath } from '../sky/figures';
import { Press } from '../ui/Press';
import { T, useMood } from '../ui/type';
import type { Style } from './earTypes';

const PATHS = Object.fromEntries(DESIGN_KEYS.map((k) => [k, designPath(k, 56)])) as Record<Style['design'], string>;
const COLOURS: { name: string; a: LightKey; b: LightKey }[] = [
  { name: 'Marigold', a: 'haldi', b: 'rani' },
  { name: 'Rose', a: 'rani', b: 'jamun' },
  { name: 'Ocean', a: 'firozi', b: 'neel' },
  { name: 'Fire', a: 'kesari', b: 'haldi' },
  { name: 'Parrot', a: 'mehndi', b: 'firozi' },
  { name: 'Moonlight', a: 'kora', b: 'neel' },
];

/** Chooses the one object that moves to the music, and its colours. Works while the show runs. */
export function LookPicker({ value, onPick }: { value: Style; onPick: (s: Partial<Style>) => void }) {
  const mood = useMood();
  const tile = (on: boolean) => ({
    flex: 1, borderRadius: 20, paddingVertical: 10, alignItems: 'center', gap: 4, borderWidth: 3,
    backgroundColor: on ? '#2A2D57' : '#13152B', borderColor: on ? mood.text : '#13152B',
  } as const);
  const rows = <X,>(all: readonly X[]) => [all.slice(0, 3), all.slice(3)];
  return (
    <View style={{ gap: 18 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Design" style={{ gap: 8 }}>
        <T kind="heading" style={{ paddingHorizontal: 4 }}>Design</T>
        {rows(DESIGN_KEYS).map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map((k) => {
              const on = value.design === k;
              return (
                <Press key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => onPick({ design: k })} style={tile(on)}>
                  <Svg width={56} height={56} viewBox="0 0 56 56">
                    <Defs>
                      <RadialGradient id={`d-${k}`} gradientUnits="userSpaceOnUse" cx={28} cy={28} r={26}>
                        <Stop offset="0.1" stopColor={LIGHTS[value.a].hex} />
                        <Stop offset="1" stopColor={LIGHTS[value.b].hex} />
                      </RadialGradient>
                    </Defs>
                    <Path d={PATHS[k]} fill={`url(#d-${k})`} />
                  </Svg>
                  <T kind="strong">{DESIGNS[k]}</T>
                </Press>
              );
            })}
          </View>
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Colours" style={{ gap: 8 }}>
        <T kind="heading" style={{ paddingHorizontal: 4 }}>Colours</T>
        {rows(COLOURS).map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map(({ name, a, b }) => {
              const on = value.a === a && value.b === b;
              return (
                <Press key={name} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => onPick({ a, b })} style={tile(on)}>
                  <View style={{ flexDirection: 'row', height: 30, alignItems: 'center' }}>
                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: LIGHTS[a].hex }} />
                    <View style={{ width: 28, height: 28, borderRadius: 14, marginLeft: -8, backgroundColor: LIGHTS[b].hex }} />
                  </View>
                  <T kind="strong">{name}</T>
                </Press>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

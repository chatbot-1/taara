import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { LIGHT_RGB, beatMs, mixAt, type EffectKey, type Look } from '@taara/core';

/** Where in its cycle each effect looks most like itself, in beats. */
const POSE: Record<EffectKey, number> = { glow: 0.6, beat: 0.12, wave: 2.6, ripple: 1.1, twinkle: 1.2, swap: 1, heart: 0, star: 0 };

/** A still of an effect as lit phones, drawn by the same code that lights the real ones. */
export const Swatch = memo(function Swatch({ look, cols = 14, rows = 5, step = 10 }: { look: Look; cols?: number; rows?: number; step?: number }) {
  const picture = look.effect === 'heart' || look.effect === 'star';
  const beat = beatMs(100);
  const A = LIGHT_RGB[look.a], B = LIGHT_RGB[look.b];
  const dots = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let x = (c + 0.5) / cols;
    const y = (r + 0.5) / rows;
    if (picture) x = 0.5 + (x - 0.5) * (cols / rows);
    const m = x < 0 || x > 1 ? 0 : mixAt(look.effect, POSE[look.effect] * beat, beat, { x, y });
    const rgb = [0, 1, 2].map((i) => Math.round((B[i]! + (A[i]! - B[i]!) * m) * 255)).join(',');
    const at = { cx: (c + 0.5) * step, cy: (r + 0.5) * step, fill: `rgb(${rgb})` };
    if (m > 0.4) dots.push(<Circle key={`h${r}-${c}`} {...at} r={step * 0.62} opacity={0.22} />);
    dots.push(<Circle key={`${r}-${c}`} {...at} r={step * (0.2 + 0.12 * m)} opacity={0.65 + 0.35 * m} />);
  }
  return (
    <View accessible={false} pointerEvents="none">
      <Svg width={cols * step} height={rows * step}>{dots}</Svg>
    </View>
  );
});

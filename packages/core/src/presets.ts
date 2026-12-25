import type { Cue, EffectKey, Program } from './effects';
import type { LightKey } from './color';

const c = (effect: EffectKey, a: LightKey, b: LightKey, beats: number): Cue => ({ effect, a, b, beats });

export interface Preset { id: string; name: string; hint: string; /** The cue that stands for the show in lists. */ cover: number; program: Program }

export const PRESETS: Preset[] = [
  {
    id: 'sangeet', name: 'Sangeet', hint: 'Fast and bright, made for a dhol', cover: 2,
    program: { bpm: 128, cues: [
      c('twinkle', 'firozi', 'rani', 16), c('beat', 'rani', 'raat', 16), c('wave', 'firozi', 'rani', 32),
      c('swap', 'kesari', 'jamun', 16), c('ripple', 'kora', 'rani', 32), c('beat', 'firozi', 'jamun', 16),
      c('star', 'firozi', 'jamun', 32), c('wave', 'jamun', 'rani', 32), c('twinkle', 'kora', 'rani', 32),
      c('heart', 'rani', 'neel', 32),
    ] },
  },
  {
    id: 'first-dance', name: 'First dance', hint: 'Slow, warm and close', cover: 2,
    program: { bpm: 72, cues: [
      c('glow', 'rani', 'jamun', 16), c('twinkle', 'kora', 'jamun', 32), c('wave', 'kora', 'neel', 24),
      c('heart', 'rani', 'kora', 32), c('ripple', 'jamun', 'rani', 24), c('twinkle', 'kora', 'raat', 24),
    ] },
  },
  {
    id: 'fest-night', name: 'Fest night', hint: 'Big colour for a big ground', cover: 3,
    program: { bpm: 140, cues: [
      c('beat', 'kora', 'neel', 16), c('swap', 'firozi', 'rani', 32), c('wave', 'firozi', 'neel', 32),
      c('ripple', 'mehndi', 'jamun', 32), c('beat', 'firozi', 'rani', 16), c('star', 'kora', 'neel', 32),
      c('wave', 'rani', 'firozi', 32), c('twinkle', 'kora', 'jamun', 32), c('beat', 'rani', 'neel', 32),
    ] },
  },
];

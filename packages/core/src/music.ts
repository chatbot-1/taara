import { beatMs, type Cue } from './effects';
import type { MusicState } from './protocol';

/** Shapes the lights can take while they follow music. */
export const DESIGNS = {
  star: 'Star', heart: 'Heart', planet: 'Planet', flower: 'Flower', diamond: 'Diamond', sun: 'Sun',
} as const;
export type Design = keyof typeof DESIGNS;
export const DESIGN_KEYS = Object.keys(DESIGNS) as [Design, ...Design[]];

/**
 * What a guest's phone shows while the show follows music: a hit on every beat that fades to dark, in one colour for
 * four beats and then the other. When the music is calm it hits every second beat.
 */
export function musicCue(m: MusicState, ms: number): { look: Pick<Cue, 'effect' | 'a' | 'b'>; bpm: number } {
  const bar = Math.floor(ms / (beatMs(m.bpm) * 4));
  return { look: { effect: 'beat', a: bar % 2 ? m.b : m.a, b: 'raat' }, bpm: m.calm ? m.bpm / 2 : m.bpm };
}

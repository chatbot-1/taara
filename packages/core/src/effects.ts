import { LIGHT_RGB, type LightKey, type RGB } from './color';

export const EFFECTS = {
  glow: { name: 'Glow', hint: 'Everyone breathes between two colours' },
  beat: { name: 'Beat', hint: 'The crowd hits on the beat' },
  wave: { name: 'Wave', hint: 'Sweeps from left to right' },
  ripple: { name: 'Ripple', hint: 'Rings spread from the middle' },
  twinkle: { name: 'Twinkle', hint: 'Phones light up at random' },
  swap: { name: 'Swap', hint: 'Two halves trade colours' },
  heart: { name: 'Heart', hint: 'A heart drawn by the crowd' },
  star: { name: 'Star', hint: 'A star drawn by the crowd' },
} as const;
export type EffectKey = keyof typeof EFFECTS;
export const EFFECT_KEYS = Object.keys(EFFECTS) as [EffectKey, ...EffectKey[]];

export interface Cue { effect: EffectKey; a: LightKey; b: LightKey; beats: number }
export interface Program { bpm: number; cues: Cue[] }
/** Where a phone stands. x: 0 left to 1 right. y: 0 at the stage to 1 at the back. */
export interface Spot { x: number; y: number }

/**
 * WCAG 2.3.1 allows at most three flashes in any one second. Every repeating
 * light change goes through safePeriod, so no tempo can exceed that.
 */
export const MIN_FLASH_MS = 350;
export const MIN_BPM = 50;
export const MAX_BPM = 200;

export const beatMs = (bpm: number) => 60_000 / bpm;

/** Stretches a period by whole doublings, so it stays musical and stays safe. */
export function safePeriod(ms: number): number {
  let p = ms;
  while (p < MIN_FLASH_MS) p *= 2;
  return p;
}

export const programBeats = (p: Program) => p.cues.reduce((n, c) => n + c.beats, 0);
export const programMs = (p: Program) => programBeats(p) * beatMs(p.bpm);

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fract = (v: number) => v - Math.floor(v);
/** Stable per-phone randomness from its position, identical on every device. */
export const spotSeed = (s: Spot) => fract(Math.sin(s.x * 127.1 + s.y * 311.7) * 43758.5453);

function inHeart(x: number, y: number, k: number): number {
  const px = (x - 0.5) * 2.7 / k;
  const py = (0.46 - y) * 2.7 / k;
  const q = px * px + py * py - 1;
  return smooth(0.06, -0.06, q * q * q - px * px * py * py * py);
}

function inStar(x: number, y: number, k: number): number {
  const px = x - 0.5;
  const py = 0.5 - y;
  const r = Math.hypot(px, py) / k;
  const seg = TAU / 5;
  let a = Math.atan2(px, py);
  a = Math.abs(a - seg * Math.round(a / seg));
  // Straight edge between an outer point (R at angle 0) and an inner one (r at 36 degrees).
  const R = 0.48;
  const inner = 0.2;
  const ex = inner * Math.cos(seg / 2) - R;
  const ey = inner * Math.sin(seg / 2);
  const cross = ex * (r * Math.sin(a)) - ey * (r * Math.cos(a) - R);
  return smooth(-0.004, 0.004, cross);
}

/** How much of colour A (over colour B) a phone shows, 0 to 1. */
export function mixAt(effect: EffectKey, ms: number, beat: number, spot: Spot): number {
  switch (effect) {
    case 'glow': {
      return 0.5 + 0.5 * Math.cos((ms / safePeriod(beat * 4)) * TAU);
    }
    case 'beat': {
      const p = fract(ms / safePeriod(beat));
      return Math.pow(1 - p, 2.2);
    }
    case 'wave': {
      const d = fract(ms / safePeriod(beat * 4) - spot.x * 0.9);
      return smooth(0, 0.05, d) * (1 - smooth(0.12, 0.5, d));
    }
    case 'ripple': {
      const r = Math.hypot(spot.x - 0.5, spot.y - 0.5) * 1.3;
      const d = fract(ms / safePeriod(beat * 2) - r * 1.4);
      return smooth(0, 0.07, d) * (1 - smooth(0.15, 0.55, d));
    }
    case 'twinkle': {
      const seed = spotSeed(spot);
      // Other phones light up on every beat, all at the same instant.
      const p = ms / safePeriod(beat);
      const lit = fract(Math.sin((Math.floor(p) + seed * 91) * 78.233) * 43758.5453) > 0.6;
      return lit ? Math.pow(1 - fract(p), 1.6) : 0;
    }
    case 'swap': {
      const side = spot.x < 0.5 ? 0 : 1;
      const p = ms / safePeriod(beat * 4);
      const s = 0.5 + 0.5 * Math.sin(p * TAU + side * Math.PI);
      return smooth(0.35, 0.65, s);
    }
    case 'heart':
    case 'star': {
      const p = fract(ms / safePeriod(beat * 2));
      const k = 0.88 + 0.14 * Math.pow(1 - p, 2);
      return effect === 'heart' ? inHeart(spot.x, spot.y, k) : inStar(spot.x, spot.y, k);
    }
  }
}

/** Calm mode: the same colours, but one slow drift with nothing that flashes. */
const CALM_PERIOD = 8000;

export function cueColor(
  cue: Pick<Cue, 'effect' | 'a' | 'b'>, ms: number, bpm: number, spot: Spot, calm = false, out: RGB = [0, 0, 0],
): RGB {
  const m = calm
    ? 0.5 + 0.5 * Math.cos((ms / CALM_PERIOD) * TAU)
    : mixAt(cue.effect, ms, beatMs(bpm), spot);
  const A = LIGHT_RGB[cue.a];
  const B = LIGHT_RGB[cue.b];
  out[0] = B[0] + (A[0] - B[0]) * m;
  out[1] = B[1] + (A[1] - B[1]) * m;
  out[2] = B[2] + (A[2] - B[2]) * m;
  return out;
}

export interface CueAt { cue: Cue; index: number; ms: number }

/** The cue playing at a time in the program, or null outside it. */
export function cueAt(program: Program, ms: number): CueAt | null {
  if (ms < 0) return null;
  const beat = beatMs(program.bpm);
  let start = 0;
  for (let i = 0; i < program.cues.length; i++) {
    const cue = program.cues[i]!;
    const len = cue.beats * beat;
    if (ms < start + len) return { cue, index: i, ms: ms - start };
    start += len;
  }
  return null;
}

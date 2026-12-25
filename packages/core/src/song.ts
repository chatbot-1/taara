import type { LightKey } from './color';
import { MAX_BPM, MIN_BPM, beatMs, programBeats, type Cue, type EffectKey, type Program } from './effects';
import { MAX_CUES, MAX_PROGRAM_MS } from './protocol';

/** What Taara hears in a song. Times are in seconds from the start of the file. */
export interface SongBeat { bpm: number; firstBeat: number }
/** How hard each short slice of a song hits, `rate` times a second. */
export interface Onsets { env: Float32Array; /** The same for the bass alone, where the drum that people dance to is. */ bass: Float32Array; level: Float32Array; rate: number }

const HOP_S = 0.01;

const FFT = 512;
const HANN = Float32Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));
const COS = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const SIN = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / FFT));

/** Splits a slice of sound into its pitches, in place. */
function fft(re: Float32Array, im: Float32Array): void {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]!; re[i] = re[j]!; re[j] = t; }
  }
  for (let len = 2; len <= FFT; len <<= 1) {
    const half = len >> 1, step = FFT / len;
    for (let i = 0; i < FFT; i += len) for (let k = 0; k < half; k++) {
      const c = COS[k * step]!, d = -SIN[k * step]!, a = i + k, b = a + half;
      const x = re[b]! * c - im[b]! * d, y = re[b]! * d + im[b]! * c;
      re[b] = re[a]! - x; im[b] = im[a]! - y;
      re[a] = re[a]! + x; im[a] = im[a]! + y;
    }
  }
}

const BANDS = 24;
const BASS_BANDS = 6;
/** An attack shows this long after it sounds: it has to enter the slice first. Measured on songs with known beats. */
const LAG_S = 0.012;

/** Measures sound as it arrives, one slice at a time, so listening live stays cheap on a phone. */
export class SoundMeter {
  /** Loudness of each slice. */
  readonly all: number[] = [];
  /** Slices a second. */
  readonly rate: number;
  private readonly bands: Float32Array[] = [];
  private readonly edges: number[];
  private readonly thin: number;
  private readonly hop: number;
  private readonly ring = new Float32Array(FFT);
  private readonly re = new Float32Array(FFT);
  private readonly im = new Float32Array(FFT);
  private at = 0; private n = 0; private sum = 0; private held = 0; private part = 0;

  /** `keepS` forgets everything older than that many seconds. */
  constructor(sampleRate: number, private readonly keepS = Infinity) {
    // A beat lives well below 8 kHz, so finer sound is thinned out first.
    this.thin = Math.max(1, Math.round(sampleRate / 16_000));
    const fine = sampleRate / this.thin;
    this.hop = Math.round(fine * HOP_S);
    this.rate = fine / this.hop;
    this.edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((40 * (7000 / 40) ** (i / BANDS)) / (fine / FFT)));
    for (let i = 1; i <= BANDS; i++) this.edges[i] = Math.min(FFT / 2, Math.max(this.edges[i]!, this.edges[i - 1]! + 1));
  }
  /** The newest slice, from bass to cymbals. */
  get latest(): Float32Array | undefined { return this.bands[this.bands.length - 1]; }
  /** Samples fed since the last whole slice. */
  get loose(): number { return this.n * this.thin + this.part; }

  feed(samples: Float32Array): void {
    for (let i = 0; i < samples.length; i++) {
      this.held += samples[i]!;
      if (++this.part < this.thin) continue;
      const v = this.held / this.thin;
      this.held = this.part = 0;
      this.ring[this.at] = v;
      this.at = (this.at + 1) % FFT;
      this.sum += v * v;
      if (++this.n === this.hop) this.slice();
    }
    const extra = this.all.length - Math.round(this.keepS * this.rate);
    if (extra > 0) { this.bands.splice(0, extra); this.all.splice(0, extra); }
  }

  private slice(): void {
    const { re, im, edges } = this;
    for (let i = 0; i < FFT; i++) { re[i] = this.ring[(this.at + i) % FFT]! * HANN[i]!; im[i] = 0; }
    fft(re, im);
    const out = new Float32Array(BANDS);
    for (let b = 0; b < BANDS; b++) {
      let p = 0;
      for (let k = edges[b]!; k < edges[b + 1]!; k++) p += re[k]! ** 2 + im[k]! ** 2;
      out[b] = p;
    }
    this.bands.push(out);
    this.all.push(this.sum / this.hop);
    this.n = this.sum = 0;
  }

  /** Onsets: moments where any part of the sound, from bass to cymbals, suddenly gets louder. */
  onsets(): Onsets {
    const n = this.all.length;
    let peak = 0;
    for (const f of this.bands) for (const v of f) if (v > peak) peak = v;
    const floor = peak * 1e-4 || 1;
    const logs = this.bands.map((f) => f.map((v) => Math.log(floor + v)));
    const rises = (bands: number) => {
      const flux = new Float32Array(n);
      for (let i = 2; i < n; i++) {
        let up = 0;
        for (let b = 0; b < bands; b++) up += Math.max(0, logs[i]![b]! - logs[i - 2]![b]!);
        flux[i] = up / bands;
      }
      // Only what stands out from its half second counts.
      const env = new Float32Array(n);
      const half = Math.round(this.rate / 4);
      let sum = 0;
      for (let i = 0; i < n + half; i++) {
        if (i < n) sum += flux[i]!;
        if (i > 2 * half) sum -= flux[i - 2 * half - 1]!;
        if (i >= half) env[i - half] = Math.max(0, flux[i - half]! - sum / (2 * half + 1));
      }
      return env;
    };
    return { env: rises(BANDS), bass: rises(BASS_BANDS), level: Float32Array.from(this.all, Math.sqrt), rate: this.rate };
  }
}

export function onsetsOf(samples: Float32Array, sampleRate: number): Onsets {
  const meter = new SoundMeter(sampleRate);
  meter.feed(samples);
  return meter.onsets();
}

/** Strength of a steady pulse at `hz`, counting its first two overtones, so a sharp beat beats a smooth swell. */
function pulse(env: Float32Array, rate: number, hz: number): number {
  let total = 0;
  for (let h = 1; h <= 3; h++) {
    const w = (2 * Math.PI * hz * h) / rate;
    const c = Math.cos(w); const s = Math.sin(w);
    let x = 1; let y = 0; let re = 0; let im = 0;
    for (let i = 0; i < env.length; i++) {
      re += env[i]! * x; im += env[i]! * y;
      const nx = x * c - y * s; y = x * s + y * c; x = nx;
    }
    total += Math.hypot(re, im) / h;
  }
  return total;
}

/** Finds the exact tempo near a guess, and where the first beat falls. */
export function lockBeat(o: Onsets, guess: number, spread = 0.03): SongBeat {
  const mean = o.env.reduce((a, b) => a + b, 0) / Math.max(1, o.env.length);
  const env = o.env.map((v) => v - mean);
  const best = (from: number, to: number, step: number) => {
    let bpm = from; let top = -1;
    for (let b = from; b <= to + 1e-9; b += step) { const p = pulse(env, o.rate, b / 60); if (p > top) { top = p; bpm = b; } }
    return bpm;
  };
  const clamp = (b: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, b));
  // The longer the music, the finer its tempo can be told apart.
  const step = Math.max(0.1, (6 * o.rate) / Math.max(1, o.env.length));
  const rough = best(clamp(guess * (1 - spread)), clamp(guess * (1 + spread)), step);
  const bpm = Math.round(best(clamp(rough - step * 1.2), clamp(rough + step * 1.2), step / 10) * 100) / 100;

  // Fold the song onto one beat; the hits pile up where the beat falls.
  const period = (60 / bpm) * o.rate;
  const bins = Math.max(1, Math.round(period));
  const fold = new Float32Array(bins);
  for (let i = 0; i < o.env.length; i++) { const at = Math.floor(((i % period) / period) * bins) % bins; fold[at] = fold[at]! + o.env[i]!; }
  let peak = 0; let high = -1;
  for (let i = 0; i < bins; i++) {
    const v = fold[i]! + 0.5 * (fold[(i + 1) % bins]! + fold[(i + bins - 1) % bins]!);
    if (v > high) { high = v; peak = i; }
  }
  const phase = Math.max(0, ((peak + 0.5) / bins) * period / o.rate - LAG_S);
  // Skip silence, but keep a quiet opening.
  const loud = o.level.reduce((a, b) => Math.max(a, b), 0);
  const heard = Math.max(0, o.level.findIndex((v) => v > loud * 0.05)) / o.rate;
  const beat = 60 / bpm;
  const firstBeat = phase + Math.max(0, Math.ceil((heard - 0.05 - phase) / beat)) * beat;
  return { bpm, firstBeat };
}

/** Finds the tempo and first beat of a whole song, or null when there is no steady beat to follow. */
export function findBeat(o: Onsets): SongBeat | null {
  const { env, rate } = o;
  const mean = env.reduce((a, b) => a + b, 0) / Math.max(1, env.length);
  let power = 0;
  for (const v of env) power += (v - mean) ** 2;
  if (env.length < rate * 5 || power <= 0) return null;
  // How well the music repeats after a wait. A true beat repeats after one, two and up to eight of them, which is what
  // tells it from the three-against-four patterns inside it.
  const waits = Math.min(env.length - Math.round(rate * 2), Math.ceil((60 / 55) * 8 * rate));
  const corr = new Float32Array(waits + 2);
  // A minute is plenty for the rough tempo; the whole song then sets it exactly.
  const from = Math.max(0, Math.floor(env.length / 2 - rate * 30));
  const to = Math.min(env.length, from + Math.ceil(rate * 60));
  for (const [e, share] of [[env, 0.65], [o.bass, 0.35]] as const) {
    let m = 0;
    for (let i = from; i < to; i++) m += e[i]! / (to - from);
    let first = 0;
    for (let lag = 0; lag <= waits; lag++) {
      let s = 0;
      for (let i = from + lag; i < to; i++) s += (e[i]! - m) * (e[i - lag]! - m);
      s /= Math.max(1, to - from - lag);
      if (!lag) first = s || 1;
      corr[lag] = corr[lag]! + (share * s) / first;
    }
  }
  const at = (lag: number) => { const i = Math.floor(lag); return corr[i]! + (corr[i + 1]! - corr[i]!) * (lag - i); };
  let guess = 0; let top = 0;
  for (let bpm = 55; bpm <= MAX_BPM; bpm *= 1.004) {
    const lag = (60 / bpm) * rate;
    let s = 0; let n = 0;
    for (let k = 1; k <= 8 && lag * k + 1 < waits; k++) { s += Math.max(at(lag * k - 1), at(lag * k), at(lag * k + 1)); n++; }
    // People hear the pulse nearest to a brisk walk, so prefer it over half or double time.
    const v = (s / Math.max(1, n)) * Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.8) ** 2);
    if (v > top) { top = v; guess = bpm; }
  }
  return top < 0.05 ? null : lockBeat(o, guess, 0.015);
}

const MOODS: EffectKey[][] = [
  ['glow', 'twinkle', 'heart'],
  ['wave', 'ripple', 'star', 'twinkle'],
  ['beat', 'swap', 'ripple', 'beat', 'wave'],
];

/** Writes a show for a song: calm lights where it is quiet, hard ones where it hits, in the colours already chosen. */
export function composeShow(o: Onsets, song: SongBeat, colours: readonly Pick<Cue, 'a' | 'b'>[]): Program {
  const beat = beatMs(song.bpm) / 1000;
  const length = Math.min(o.level.length / o.rate - song.firstBeat, MAX_PROGRAM_MS / 1000);
  const total = Math.max(8, Math.floor(length / beat / 2) * 2);
  const block = Math.ceil(total / 16) <= MAX_CUES ? 16 : Math.ceil(total / 32) <= MAX_CUES ? 32 : 64;
  const loud: number[] = [];
  for (let at = 0; at < total; at += block) {
    const from = Math.floor((song.firstBeat + at * beat) * o.rate);
    const to = Math.min(o.level.length, Math.floor((song.firstBeat + Math.min(total, at + block) * beat) * o.rate));
    let sum = 0;
    for (let i = from; i < to; i++) sum += o.level[i]! ** 2;
    loud.push(Math.sqrt(sum / Math.max(1, to - from)));
  }
  const sorted = [...loud].sort((a, b) => a - b);
  const low = sorted[0]!; const high = sorted[sorted.length - 1]!;
  const flat = high - low < high * 0.12;
  const used = [0, 0, 0];
  const cues: Cue[] = [];
  let pair = -1; let last = -1;
  loud.forEach((v, i) => {
    const mood = flat ? (i % 4 === 3 ? 1 : 2) : v < low + (high - low) * 0.35 ? 0 : v < low + (high - low) * 0.7 ? 1 : 2;
    const beats = Math.min(block, total - i * block);
    // Colours change when the song does, and every other part while it does not.
    if (mood !== last || i % 2 === 0) pair++;
    last = mood;
    const { a, b } = colours[pair % colours.length] ?? { a: 'firozi' as LightKey, b: 'rani' as LightKey };
    cues.push({ effect: MOODS[mood]![used[mood]!++ % MOODS[mood]!.length]!, a, b, beats });
  });
  const program = { bpm: song.bpm, cues };
  while (programBeats(program) * beatMs(song.bpm) > MAX_PROGRAM_MS) cues[cues.length - 1]!.beats -= 2;
  return program;
}

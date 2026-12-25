import { describe, expect, it } from 'vitest';
import { PRESETS, composeShow, findBeat, lockBeat, onsetsOf, programMs, programSchema } from '.';

const RATE = 22_050;
/** A made-up song: kick on every beat, hats between, a held chord, and noise. Quiet for its first third. */
function song(bpm: number, first: number, seconds: number): Float32Array {
  const out = new Float32Array(seconds * RATE);
  let seed = 1;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    if (t < first) continue;
    const loud = t < seconds / 3 ? 0.25 : 1;
    const beat = (t - first) / (60 / bpm);
    const since = (beat % 1) * (60 / bpm);
    const half = ((beat + 0.5) % 1) * (60 / bpm);
    out[i] = loud * (0.6 * Math.exp(-since * 25) * Math.sin(2 * Math.PI * 60 * since)
      + 0.12 * Math.exp(-half * 60) * noise() + 0.08 * Math.sin(2 * Math.PI * 440 * t) + 0.02 * noise());
  }
  return out;
}

describe('song', () => {
  it.each([[72, 0.4], [97.3, 1.25], [128, 0], [140.5, 2.1], [174, 0.7]])('hears %d bpm starting at %d s', (bpm, first) => {
    const got = findBeat(onsetsOf(song(bpm, first, 150), RATE))!;
    const times = [0.5, 1, 2].map((k) => bpm * k);
    const near = times.find((b) => Math.abs(b - got.bpm) < 0.06);
    expect(near, `heard ${got.bpm}`).toBeDefined();
    // Judge it where it matters: the lights must still be on the beat at the end of the song.
    const beat = 60 / bpm;
    for (const at of [0, 140]) {
      const n = Math.round(at / (60 / got.bpm));
      const off = (((got.firstBeat + n * (60 / got.bpm) - first) % beat) + beat) % beat;
      expect(Math.min(off, beat - off)).toBeLessThan(0.06);
    }
    expect(Math.abs(got.firstBeat - first)).toBeLessThan(beat + 0.05);
  });
  it('locks on to a tempo tapped by hand', () => {
    expect(lockBeat(onsetsOf(song(110, 0.2, 90), RATE), 112).bpm).toBeCloseTo(110, 1);
  });
  it('does not invent a beat', () => {
    expect(findBeat(onsetsOf(new Float32Array(RATE * 30), RATE))).toBeNull();
    expect(findBeat(onsetsOf(new Float32Array(RATE), RATE))).toBeNull();
  });
  it('writes a valid show as long as the song, calmer where it is quiet', () => {
    const o = onsetsOf(song(128, 0.5, 180), RATE);
    const p = composeShow(o, { bpm: 128, firstBeat: 0.5 }, PRESETS[0]!.program.cues);
    expect(programSchema.safeParse(p).success).toBe(true);
    expect(programMs(p) / 1000).toBeGreaterThan(177);
    expect(programMs(p) / 1000).toBeLessThanOrEqual(180);
    expect(['glow', 'twinkle', 'heart']).toContain(p.cues[0]!.effect);
    expect(['beat', 'swap', 'ripple', 'wave']).toContain(p.cues.at(-2)!.effect);
  });
  it('keeps a very long song inside the limits', () => {
    const o = { env: new Float32Array(90_000), bass: new Float32Array(90_000), level: new Float32Array(90_000).fill(0.5), rate: 100 };
    expect(programSchema.safeParse(composeShow(o, { bpm: 199.99, firstBeat: 0 }, PRESETS[0]!.program.cues)).success).toBe(true);
  });
});

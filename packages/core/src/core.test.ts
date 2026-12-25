import { describe, expect, it } from 'vitest';
import {
  ClockSync, EFFECT_KEYS, FlashGuard, LIGHT_KEYS, cueColor, luminance, MAX_BPM, MIN_BPM, PRESETS, TorchGate, beatMs, cleanCode, cueAt, mixAt, programMs, programSchema, safePeriod,
} from './index';

describe('flash safety', () => {
  // A flash is a pair of opposing changes, so count rises in any one-second window.
  it('never exceeds three flashes a second, for any effect at any tempo', () => {
    for (const effect of EFFECT_KEYS) for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 5) {
      for (const spot of [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.83, y: 0.61 }]) {
        const rises: number[] = [];
        let low = 1, armed = true;
        for (let ms = 0; ms < 12_000; ms += 4) {
          const m = mixAt(effect, ms, beatMs(bpm), spot);
          low = Math.min(low, m);
          if (armed && m - low > 0.1) { rises.push(ms); armed = false; }
          if (!armed && m < 0.1) { armed = true; low = m; }
        }
        for (const r of rises) expect(rises.filter((x) => x >= r && x < r + 1000).length).toBeLessThanOrEqual(3);
      }
    }
  });
  it('holds the limit when parts and live taps collide', () => {
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
    for (let run = 0; run < 300; run++) {
      const guard = new FlashGuard();
      const bpm = 50 + Math.floor(rnd() * 151);
      const spot = { x: rnd(), y: rnd() };
      const rises: number[] = [];
      let edge = 1, up = false, look = { effect: pick(EFFECT_KEYS), a: pick(LIGHT_KEYS), b: pick(LIGHT_KEYS) }, from = 0;
      for (let ms = 0; ms < 8000; ms += 8) {
        if (ms - from >= 400 && rnd() < 0.05) { from = ms; look = { effect: pick(EFFECT_KEYS), a: pick(LIGHT_KEYS), b: pick(LIGHT_KEYS) }; }
        const l = luminance(guard.apply(cueColor(look, ms - from, bpm, spot), ms));
        if (up) { edge = Math.max(edge, l); if (edge - l >= 0.1) { up = false; edge = l; } }
        else { edge = Math.min(edge, l); if (l - edge >= 0.1) { up = true; edge = l; rises.push(ms); } }
      }
      for (const r of rises) expect(rises.filter((x) => x >= r && x < r + 1000).length).toBeLessThanOrEqual(3);
    }
  });
  it('keeps the slowest tempos untouched', () => expect(safePeriod(1000)).toBe(1000));
});

describe('program', () => {
  it('finds the cue at a time', () => {
    const p = PRESETS[0]!.program;
    const b = beatMs(p.bpm);
    expect(cueAt(p, -1)).toBeNull();
    expect(cueAt(p, 0)?.index).toBe(0);
    expect(cueAt(p, 16 * b + 1)?.index).toBe(1);
    expect(cueAt(p, programMs(p) + 1)).toBeNull();
  });
  it('ships valid presets', () => { for (const p of PRESETS) expect(programSchema.safeParse(p.program).success).toBe(true); });
  it('rejects shows over ten minutes', () => {
    const cues = Array.from({ length: 20 }, () => ({ effect: 'glow', a: 'rani', b: 'neel', beats: 128 }));
    expect(programSchema.safeParse({ bpm: 60, cues }).success).toBe(false);
  });
});

describe('clock', () => {
  it('recovers the offset through a jittery network', () => {
    const c = new ClockSync();
    for (let i = 0; i < 30; i++) {
      const up = 5 + (i % 5 === 0 ? 0 : (i * 37) % 120), down = 5 + (i % 5 === 0 ? 1 : (i * 53) % 90);
      const t0 = i * 100;
      c.add(t0, t0 + up + 5000, t0 + up + down);
    }
    expect(Math.abs(c.offset - 5000)).toBeLessThan(3);
    expect(c.errorMs).toBeLessThan(8);
  });
  it('keeps its time while it resyncs', () => {
    const c = new ClockSync();
    expect(c.ready).toBe(false);
    c.add(0, 5005, 10);
    c.reset();
    expect(c.offset).toBe(5000);
    expect(c.ready).toBe(true);
  });
});

it('cleans typed codes', () => expect(cleanCode('ab-c 0o2x')).toBe('ABC2X'));

describe('flashlight', () => {
  const spot = { x: 0.3, y: 0.4 };
  it('flashes once a beat', () => {
    const g = new TorchGate();
    let on = 0, was = false;
    for (let ms = 0; ms < 5000; ms += 10) { const v = g.next({ effect: 'beat' }, ms, 120, spot, ms); if (v && !was) on++; was = v; }
    expect(on).toBe(10);
  });
  it('stays under three flashes a second even when cues change constantly', () => {
    const g = new TorchGate();
    const rises: number[] = [];
    let was = false;
    for (let ms = 0; ms < 20_000; ms += 10) {
      const effect = EFFECT_KEYS[Math.floor(ms / 170) % EFFECT_KEYS.length]!;
      const v = g.next({ effect }, ms % 170, 200, spot, ms);
      if (v && !was) rises.push(ms);
      was = v;
    }
    for (const r of rises) expect(rises.filter((x) => x >= r && x < r + 1000).length).toBeLessThanOrEqual(3);
  });
  it('goes dark when nothing is playing', () => {
    const g = new TorchGate();
    g.next({ effect: 'beat' }, 0, 120, spot, 0);
    expect(g.next(null, 0, 120, spot, 10)).toBe(false);
  });
});

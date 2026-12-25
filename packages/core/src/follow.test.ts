import { describe, expect, it } from 'vitest';
import { SoundMeter, beatMs, disagreement, followBeat, hearBeat, nextBeat } from '.';

const RATE = 16_000;
/** Music in a room as a microphone hears it: quiet, with chatter over it. */
function room(bpm: number, first: number, seconds: number, level = 0.05): Float32Array {
  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
  return Float32Array.from({ length: seconds * RATE }, (_, i) => {
    const t = i / RATE;
    const since = ((((t - first) / (60 / bpm)) % 1) + 1) % 1 * (60 / bpm);
    return level * (0.6 * Math.exp(-since * 25) * Math.sin(377 * since) + 0.1 * Math.sin(2764 * t) + 0.08 * noise());
  });
}
const meterOf = (s: Float32Array) => { const m = new SoundMeter(RATE, 12); for (let i = 0; i < s.length; i += 1600) m.feed(s.subarray(i, i + 1600)); return m; };
const gap = (a: number, b: number, beat: number) => { const d = (((a - b) % beat) + beat) % beat; return Math.min(d, beat - d); };

describe('following music in the room', () => {
  it.each([90, 118, 128])('hears %d bpm in twelve seconds, on the beat', (bpm) => {
    const h = hearBeat(meterOf(room(bpm, 0.31, 12)), 112_000)!;
    expect(Math.abs(h.bpm - bpm)).toBeLessThan(0.6);
    // The recording began at 100 s, so its beats fall on 100.31 s and every beat after.
    expect(gap(nextBeat(h, 112_000), 100_310, beatMs(bpm))).toBeLessThan(45);
  });
  it('hears nothing in silence', () => {
    expect(hearBeat(meterOf(new Float32Array(RATE * 12)), 0)).toBeNull();
  });
  it('keeps its place when it corrects the time', () => {
    const now = 1_000_000;
    const show = { bpm: 120, startAt: now - 60_000 };
    const fixed = followBeat(show, { bpm: 121, beatAt: now - 3000 + 40 }, now);
    const before = (now - show.startAt) / beatMs(120);
    const after = (now - fixed.startAt) / beatMs(121);
    expect(Math.abs(after - before)).toBeLessThan(0.5);
    expect(gap(fixed.startAt, now - 2960, beatMs(121))).toBeLessThan(0.01);
  });
  it('counts a new song afresh', () => {
    expect(followBeat({ bpm: 135, startAt: 0 }, { bpm: 93, beatAt: 50_000 }, 51_000).bpm).toBe(93);
  });
  it('does not change speed when the music is counted double', () => {
    const f = followBeat({ bpm: 70, startAt: 0 }, { bpm: 140, beatAt: 60_000 / 70 * 9 }, 8000);
    expect(f.bpm).toBe(70);
    expect(Math.abs(f.offMs)).toBeLessThan(0.01);
    expect(disagreement({ bpm: 70, beatAt: 0 }, { bpm: 140, beatAt: 60_000 / 70 * 9 }, 8000)).toBeLessThan(0.001);
  });
});

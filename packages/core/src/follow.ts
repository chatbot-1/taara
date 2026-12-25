import { MAX_BPM, MIN_BPM, beatMs } from './effects';
import { findBeat, type SoundMeter } from './song';

/** A beat heard in the room: its tempo, and the moment one of its beats fell. */
export interface Heard { bpm: number; beatAt: number }
export interface Timeline { bpm: number; startAt: number }

/** Finds the beat in what was heard lately. `endAt` is when the last whole slice was heard. */
export function hearBeat(meter: SoundMeter, endAt: number): Heard | null {
  let peak = 0;
  for (const v of meter.all) if (v > peak) peak = v;
  if (peak < 1e-6) return null;
  const beat = findBeat(meter.onsets());
  return beat && { bpm: beat.bpm, beatAt: endAt - (meter.all.length / meter.rate - beat.firstBeat) * 1000 };
}

/** The same music can be counted at half or double speed. Picks the count nearest to `bpm`. */
function countLike(heard: Heard, bpm: number): Heard {
  const near = [heard.bpm / 2, heard.bpm, heard.bpm * 2].filter((b) => b >= MIN_BPM && b <= MAX_BPM)
    .reduce((a, b) => (Math.abs(Math.log(b / bpm)) < Math.abs(Math.log(a / bpm)) ? b : a), heard.bpm);
  return { ...heard, bpm: near };
}

/** How far two heard beats disagree at a moment, as a share of a beat (0 to 0.5), or 1 for a different tempo. */
export function disagreement(a: Heard, raw: Heard, at: number): number {
  const b = countLike(raw, a.bpm);
  if (Math.abs(b.bpm / a.bpm - 1) > 0.02) return 1;
  const beat = beatMs(a.bpm);
  const next = b.beatAt + Math.round((at - b.beatAt) / beatMs(b.bpm)) * beatMs(b.bpm);
  const off = (((next - a.beatAt) / beat) % 1 + 1) % 1;
  return Math.min(off, 1 - off);
}

/** Moves a running show onto the beat that was heard, without losing its place. `offMs` is how far off it was. */
export function followBeat(show: Timeline, raw: Heard, now: number): Timeline & { offMs: number } {
  // The same song keeps its count. A new one is counted afresh, or a slow song after a fast one would run double.
  const same = countLike(raw, show.bpm);
  const heard = Math.abs(same.bpm / show.bpm - 1) < 0.04 ? same : raw;
  const beat = beatMs(heard.bpm);
  const place = (now - show.startAt) / beatMs(show.bpm);
  // The heard beat nearest to now, and the beat of the show it must become.
  const at = heard.beatAt + Math.round((now - heard.beatAt) / beat) * beat;
  const n = Math.round(place + (at - now) / beatMs(show.bpm));
  const startAt = at - n * beat;
  return { bpm: heard.bpm, startAt, offMs: (place - (now - startAt) / beat) * beat };
}

/** The first heard beat at or after a moment. */
export const nextBeat = (h: Heard, after: number) => h.beatAt + Math.ceil((after - h.beatAt) / beatMs(h.bpm)) * beatMs(h.bpm);

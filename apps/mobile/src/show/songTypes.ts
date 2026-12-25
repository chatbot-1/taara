import type { Onsets, SongBeat } from '@taara/core';

export interface Song {
  name: string;
  seconds: number;
  onsets: Onsets;
  beat: SongBeat;
  /** False when no steady beat was heard, so the tempo is only a guess. */
  sure: boolean;
}

/** The host's own song. The file never leaves the host's computer. */
export interface SongDeck {
  song: Song | null;
  busy: boolean;
  error: string | null;
  previewing: boolean;
  /** The show is running but the browser wants a tap before it makes a sound. */
  needsTap: boolean;
  choose: (guessBpm: number) => Promise<Song | null>;
  remove: () => void;
  setBeat: (beat: SongBeat) => void;
  preview: (from?: number) => void;
  pause: () => void;
  /** Seconds into the song that people hear right now, or null when it is silent. */
  position: () => number | null;
  /** Call from a tap, so the browser lets the song play. */
  arm: () => void;
}

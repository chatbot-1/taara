import type { MusicStyle } from '@taara/core';
import type { MusicFeed } from '../sky/figures';
import type { Source } from './micTypes';

export type Style = Omit<MusicStyle, 'calm'>;

/** Follows music from any speaker in the room, or from another tab of this browser. */
export interface Ear {
  state: 'off' | 'asking' | 'listening' | 'found';
  /** Beats a minute, once found. */
  bpm: number | null;
  /** False when the room is too quiet to follow. */
  loud: boolean;
  error: string | null;
  style: Style;
  setStyle: (s: Partial<Style>) => void;
  /** What the lights on this screen move to. */
  feed: MusicFeed;
  source: Source;
  listen: (source: Source) => void;
  stop: () => void;
  /** Shifts the lights against the music, in ms. */
  nudge: (ms: number) => void;
  /** Starts the show on a beat. Does nothing until one is found. */
  start: () => void;
}

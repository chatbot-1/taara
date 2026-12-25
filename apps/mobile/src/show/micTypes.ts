/** Where the music comes from: the room, or another tab of this browser. */
export type Source = 'mic' | 'tab';
export interface Mic {
  sampleRate: number;
  /** Known delay between a sound and its sample, in seconds. */
  latency: number;
  close: () => void;
}
export interface MicEvents { onSound: (samples: Float32Array) => void; onLost: () => void }
export class MicError extends Error {
  constructor(readonly why: 'refused' | 'missing' | 'silent' | 'unsupported') { super(why); }
}

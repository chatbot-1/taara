import { z } from 'zod';
import { LIGHT_KEYS } from './color';
import { EFFECT_KEYS, MAX_BPM, MIN_BPM, programMs } from './effects';
import { DESIGN_KEYS } from './music';

// Zod otherwise tries to build code from text, which the web app's security policy forbids.
z.config({ jitless: true });

/** No 0/O, 1/I/L, so a code survives being shouted across a dance floor. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const MAX_CUES = 48;
export const MAX_PROGRAM_MS = 10 * 60_000;
/** Time between pressing start and the first light, for the countdown. */
export const START_LEAD_MS = 6000;
/** Live cues land slightly in the future so every phone can change together. */
export const LIVE_LEAD_MS = 300;
/** Live cues cannot be fired faster than this: it keeps taps under three flashes a second. */
export const LIVE_MIN_GAP_MS = 400;

export const cleanCode = (raw: string) =>
  [...raw.toUpperCase()].filter((c) => CODE_ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH);

export const codeSchema = z.string().length(CODE_LENGTH).refine(
  (s) => [...s].every((c) => CODE_ALPHABET.includes(c)), 'Invalid code');

const unit = z.number().min(0).max(1);
export const spotSchema = z.strictObject({ x: unit, y: unit });
export const lookSchema = z.strictObject({
  effect: z.enum(EFFECT_KEYS), a: z.enum(LIGHT_KEYS), b: z.enum(LIGHT_KEYS),
});
export const cueSchema = lookSchema.extend({ beats: z.int().min(2).max(128) });
const bpmSchema = z.number().min(MIN_BPM).max(MAX_BPM);
export const programSchema = z.strictObject({
  bpm: bpmSchema,
  cues: z.array(cueSchema).min(1).max(MAX_CUES),
}).refine(
  (p) => (p.cues.reduce((n, c) => n + c.beats, 0) * 60_000) / p.bpm <= MAX_PROGRAM_MS,
  'A show can last ten minutes at most');

/** `calm` is true while the music is quiet. */
const styleSchema = z.strictObject({ design: z.enum(DESIGN_KEYS), a: z.enum(LIGHT_KEYS), b: z.enum(LIGHT_KEYS), calm: z.boolean() });
const musicSchema = styleSchema.extend({ bpm: bpmSchema });
export type MusicStyle = z.infer<typeof styleSchema>;
export type MusicState = z.infer<typeof musicSchema>;

export const showNameSchema = z.string().trim().min(1).max(40)
  .refine((s) => !/[\p{Cc}\p{Bidi_Control}]/u.test(s), 'Invalid name');
export const createShowSchema = z.strictObject({ name: showNameSchema, program: programSchema });

export type Look = z.infer<typeof lookSchema>;
export type LiveCue = Look & { at: number };

export const clientMessageSchema = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('join'), code: codeSchema, spot: spotSchema.optional() }),
  z.strictObject({ t: z.literal('host'), code: codeSchema, token: z.string().min(20).max(100) }),
  z.strictObject({ t: z.literal('ping'), t0: z.number() }),
  z.strictObject({ t: z.literal('place'), spot: spotSchema }),
  z.strictObject({ t: z.literal('program'), program: programSchema }),
  /** With `music`, the lights follow music that is already playing, from a beat at `at`, until the host stops them. */
  z.strictObject({ t: z.literal('start'), at: z.number().optional(), music: musicSchema.optional() }),
  z.strictObject({ t: z.literal('music'), style: styleSchema }),
  /** Moves the lights onto the beat that was just heard. */
  z.strictObject({ t: z.literal('tune'), bpm: bpmSchema, startAt: z.number() }),
  z.strictObject({ t: z.literal('stop') }),
  z.strictObject({ t: z.literal('live'), look: lookSchema }),
  z.strictObject({ t: z.literal('release') }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export interface ShowState {
  code: string;
  name: string;
  program: Program;
  /** Server time of the first beat; null while waiting. */
  startAt: number | null;
  live: LiveCue | null;
  /** Set while the lights follow music instead of the program. */
  music: MusicState | null;
}
type Program = z.infer<typeof programSchema>;
/** Following music still ends one day, in case the host never comes back. */
const MAX_MUSIC_MS = 6 * 60 * 60_000;
export const showMs = (s: Pick<ShowState, 'program' | 'music'>) => (s.music ? MAX_MUSIC_MS : programMs(s.program));

export type ErrorCode = 'not_found' | 'forbidden' | 'full' | 'bad_message' | 'slow_down' | 'ended';
export type ServerMessage =
  | { t: 'state'; show: ShowState }
  | { t: 'pong'; t0: number; ts: number }
  /** Phones in the show, and where a sample of them stand, as 0-99 pairs. */
  | { t: 'crowd'; count: number; spots: number[] }
  | { t: 'error'; code: ErrorCode };

export interface CreatedShow { show: ShowState; token: string; joinUrl: string }
export interface ShowLookup { code: string; name: string }

import type { ShowLink } from '../net/link';
import type { SongDeck } from './songTypes';

/** Songs are web only for now: the phone app has no way to read the sound inside a file. */
export const useSong = (_code: string, _link: ShowLink | null): SongDeck | null => null;
export const forgetSong = async (_code: string): Promise<void> => {};

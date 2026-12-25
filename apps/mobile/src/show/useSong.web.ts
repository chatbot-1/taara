import { findBeat, onsetsOf, programMs, type SongBeat } from '@taara/core';
import { useEffect, useMemo, useState } from 'react';
import type { ShowLink } from '../net/link';
import type { Song, SongDeck } from './songTypes';

const MAX_BYTES = 80 * 1024 * 1024;
const MAX_SECONDS = 12 * 60;
/** Further apart than this and people would notice, so the song jumps back into step. */
const DRIFT_S = 0.06;

interface Saved { file: Blob; name: string; beat: SongBeat; sure: boolean }

function withStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const open = indexedDB.open('taara', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('songs'); };
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('songs', mode);
      const req = run(tx.objectStore('songs'));
      tx.oncomplete = () => { open.result.close(); done(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); fail(tx.error); };
    };
  });
}
export const forgetSong = (code: string): Promise<void> => withStore('readwrite', (s) => s.delete(code)).catch(() => undefined);

const pickFile = () => new Promise<File | null>((done) => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*,.mp3,.m4a,.wav,.ogg,.flac';
  input.onchange = () => done(input.files?.[0] ?? null);
  input.oncancel = () => done(null);
  input.click();
});

function mono(b: AudioBuffer): Float32Array {
  const out = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] = out[i]! + d[i]! / b.numberOfChannels;
  }
  return out;
}

interface Voice { source: AudioBufferSourceNode; gain: GainNode; /** Song position minus the audio clock. */ shift: number; startAt: number | null }
type Shown = Pick<SongDeck, 'song' | 'busy' | 'error' | 'previewing' | 'needsTap'>;

class Deck {
  shown: Shown = { song: null, busy: true, error: null, previewing: false, needsTap: false };
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private saved: Saved | null = null;
  private voice: Voice | null = null;
  private closed = false;

  constructor(private readonly code: string, private readonly changed: (s: Shown) => void) { void this.load(); }

  private set(part: Partial<Shown>) {
    if (this.closed) return;
    this.shown = { ...this.shown, ...part };
    this.changed(this.shown);
  }
  private audio(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      // Without this, an iPhone on silent plays nothing.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
    }
    return this.ctx;
  }

  private async load() {
    try {
      const saved = await withStore<Saved | undefined>('readonly', (s) => s.get(this.code) as IDBRequest<Saved | undefined>);
      if (saved && !this.closed) { await this.read(saved.file, saved.name, saved); return; }
    } catch { /* Private browsing can refuse storage. The song just has to be chosen again. */ }
    this.set({ busy: false });
  }

  private async read(file: Blob, name: string, known: Saved | null, guess = 120): Promise<Song> {
    const buffer = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(await file.arrayBuffer());
    if (buffer.duration > MAX_SECONDS) throw new Error('long');
    const onsets = onsetsOf(mono(buffer), buffer.sampleRate);
    const heard = known ? known.beat : findBeat(onsets);
    const song: Song = {
      name, seconds: buffer.duration, onsets, beat: heard ?? { bpm: guess, firstBeat: 0 }, sure: known ? known.sure : !!heard,
    };
    this.buffer = buffer;
    this.saved = { file, name, beat: song.beat, sure: song.sure };
    this.set({ song, busy: false, error: null });
    return song;
  }

  private keep() {
    const { saved } = this;
    if (saved) withStore('readwrite', (s) => s.put(saved, this.code)).catch(() => undefined);
  }

  choose = async (guess: number): Promise<Song | null> => {
    const file = await pickFile();
    if (!file) return null;
    this.halt();
    this.set({ busy: true, error: null, previewing: false });
    // Let "Listening" appear before the work starts.
    await new Promise((r) => setTimeout(r, 50));
    try {
      if (file.size > MAX_BYTES) throw new Error('long');
      const song = await this.read(file, file.name.replace(/\.[^.]+$/, '').slice(0, 80), null, guess);
      this.keep();
      return song;
    } catch (e) {
      this.set({
        busy: false,
        error: (e as Error).message === 'long'
          ? 'That file is too long. Choose a song of up to 12 minutes.'
          : 'This browser can’t play that file. Try an MP3 or M4A copy of the song.',
      });
      return null;
    }
  };

  remove = () => {
    this.halt();
    this.buffer = null;
    this.saved = null;
    this.set({ song: null, error: null, previewing: false, needsTap: false });
    void forgetSong(this.code);
  };

  setBeat = (beat: SongBeat) => {
    const { song } = this.shown;
    if (!song || !this.saved) return;
    this.saved = { ...this.saved, beat };
    this.set({ song: { ...song, beat } });
    this.keep();
  };

  /** Plays so that `at` seconds into the song is what people hear right now. Negative means it is still to come. */
  private play(at: number, startAt: number | null) {
    this.halt();
    if (!this.buffer) return;
    const ctx = this.audio();
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = this.buffer;
    source.connect(gain).connect(ctx.destination);
    // Start a little ahead of what is heard, to make up for the time sound takes to reach the speaker.
    const now = ctx.currentTime;
    const from = at + (ctx.outputLatency || ctx.baseLatency || 0);
    if (from < 0) source.start(now - from, 0);
    else {
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + 0.05);
      source.start(now, Math.min(from, this.buffer.duration));
    }
    const voice: Voice = { source, gain, shift: from - now, startAt };
    source.onended = () => { if (this.voice === voice) { this.voice = null; this.set({ previewing: false }); } };
    this.voice = voice;
  }

  private halt(fade = 0.08) {
    const { voice, ctx } = this;
    if (!voice || !ctx) return;
    this.voice = null;
    voice.source.onended = null;
    voice.gain.gain.cancelScheduledValues(ctx.currentTime);
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    voice.source.stop(ctx.currentTime + fade * 2);
  }

  preview = (from = 0) => {
    void this.audio().resume().then(() => {
      if (this.voice?.startAt != null || this.closed) return;
      this.play(Math.max(0, from), null);
      this.set({ previewing: true });
    });
  };
  pause = () => { if (this.voice?.startAt == null) { this.halt(); this.set({ previewing: false }); } };
  arm = () => { if (this.buffer) void this.audio().resume(); };

  position = (): number | null => {
    const { voice, ctx } = this;
    if (!voice || !ctx) return null;
    const at = ctx.currentTime + voice.shift - (ctx.outputLatency || ctx.baseLatency || 0);
    return at < 0 ? null : at;
  };

  /** Keeps the song in step with the show. Runs a few times a second and whenever the show changes. */
  follow(link: ShowLink) {
    const { show } = link.state;
    const { song } = this.shown;
    if (!show || !song) return;
    const inShow = this.voice?.startAt != null;
    const { startAt } = show;
    const left = startAt === null ? 0 : startAt - link.now();
    if (startAt === null || show.music || left < -programMs(show.program) || !link.synced()) {
      if (inShow && link.synced()) this.halt(startAt === null ? 0.3 : 1.5);
      if (this.shown.needsTap) this.set({ needsTap: false });
      return;
    }
    const at = song.beat.firstBeat - left / 1000;
    if (at >= song.seconds) return;
    if (this.ctx?.state !== 'running') {
      if (!this.shown.needsTap) this.set({ needsTap: true });
      return;
    }
    if (this.shown.needsTap || this.shown.previewing) this.set({ needsTap: false, previewing: false });
    const { voice, ctx } = this;
    const heard = voice ? ctx.currentTime + voice.shift - (ctx.outputLatency || ctx.baseLatency || 0) : 0;
    if (!voice || voice.startAt !== startAt || Math.abs(heard - at) > DRIFT_S) this.play(at, startAt);
  }

  close() {
    this.closed = true;
    this.halt();
    const { ctx } = this;
    if (ctx) setTimeout(() => void ctx.close(), 200);
  }
}

export function useSong(code: string, link: ShowLink | null): SongDeck | null {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    const d = new Deck(code, setShown);
    setDeck(d);
    setShown(d.shown);
    return () => d.close();
  }, [code]);
  useEffect(() => {
    if (!deck || !link) return;
    const follow = () => deck.follow(link);
    const off = link.subscribe(follow);
    const timer = setInterval(follow, 250);
    return () => { off(); clearInterval(timer); };
  }, [deck, link]);
  return useMemo(() => (deck && shown ? {
    ...shown, choose: deck.choose, remove: deck.remove, setBeat: deck.setBeat, preview: deck.preview,
    pause: deck.pause, position: deck.position, arm: deck.arm,
  } : null), [deck, shown]);
}

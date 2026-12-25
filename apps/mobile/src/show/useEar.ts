import { SoundMeter, disagreement, followBeat, hearBeat, nextBeat, type Heard } from '@taara/core';
import { useEffect, useState } from 'react';
import type { ShowLink } from '../net/link';
import type { MusicFeed } from '../sky/figures';
import type { Ear, Style } from './earTypes';
import { openMic } from './mic';
import { MicError, type Mic, type Source } from './micTypes';

/** Long enough to be sure of a beat, short enough to notice a new song. */
const WINDOW_S = 10;
const LEAST_S = 6;
const EVERY_MS = 1000;
/** Smaller slips than this can't be seen, so the show is left alone. */
const SLIP_MS = 18;
const LEAD_MS = 3000;
const GROUPS = 8;

type Shown = Pick<Ear, 'state' | 'bpm' | 'loud' | 'error' | 'source'>;
const FIRST: Style = { design: 'star', a: 'firozi', b: 'rani' };
const OFF: Shown = { state: 'off', bpm: null, loud: true, error: null, source: 'mic' };

class Listener {
  shown = OFF;
  private mic: Mic | null = null;
  private meter: SoundMeter | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private count = 0;
  /** When each recent block says the first sample was heard, in local time. The earliest was held up least. */
  private zeros: number[] = [];
  private soundAt = 0;
  private thoughtAt = 0;
  private session = 0;
  private last: Heard | null = null;
  private agreed = 0;
  private beat: Heard | null = null;
  private shift = 0;
  private calm = false;
  private style: Style | null = null;
  private readonly levels = new Float32Array(GROUPS);
  private readonly tops = new Float32Array(GROUPS).fill(-20);
  private loudest = 0;

  constructor(private readonly link: ShowLink, private readonly changed: (s: Shown) => void) {}

  /** After a reload the show still knows what was chosen. */
  look = (): Style => this.style ?? this.link.state.show?.music ?? FIRST;
  setStyle = (part: Partial<Style>) => {
    const { design, a, b } = { ...this.look(), ...part };
    this.style = { design, a, b };
    this.sendStyle();
    this.set({});
  };
  private sendStyle() {
    if (this.link.state.show?.music) this.link.command({ t: 'music', style: { ...this.plainLook(), calm: this.calm } });
  }
  private plainLook(): Style { const { design, a, b } = this.look(); return { design, a, b }; }

  feed: MusicFeed = {
    look: this.look,
    sound: () => (this.mic && performance.now() - this.soundAt < 400 ? this.levels : null),
    beat: () => {
      const { show } = this.link.state;
      const now = this.link.now();
      if (show?.music && show.startAt !== null) return { ms: now - show.startAt, bpm: show.music.bpm };
      return this.beat && { ms: now - this.beat.beatAt - this.shift, bpm: this.beat.bpm };
    },
  };

  /** Turns the newest slice into eight levels, each measured against its own recent best. */
  private gauge(meter: SoundMeter) {
    const bands = meter.latest;
    if (!bands) return;
    const each = bands.length / GROUPS;
    for (let g = 0; g < GROUPS; g++) {
      let p = 1e-9;
      for (let i = g * each; i < (g + 1) * each; i++) p += bands[i]!;
      const v = Math.log(p);
      this.tops[g] = Math.max(v, this.tops[g]! - 0.004, -9);
      this.levels[g] = Math.min(1, Math.max(0, 1 + (v - this.tops[g]!) / 4)) ** 1.5;
    }
  }

  private set(part: Partial<Shown>) { this.shown = { ...this.shown, ...part }; this.changed(this.shown); }

  listen = async (source: Source) => {
    if (this.shown.state !== 'off') return;
    const session = ++this.session;
    this.set({ ...OFF, state: 'asking', source });
    this.meter = null;
    this.count = 0;
    this.zeros = [];
    this.last = this.beat = null;
    this.agreed = this.shift = 0;
    // Sound can arrive before the microphone reports its rate.
    const early: Float32Array[] = [];
    const onSound = (samples: Float32Array) => {
      if (session !== this.session) return;
      this.soundAt = performance.now();
      const { mic, meter } = this;
      if (!mic || !meter) { early.push(samples); return; }
      meter.feed(samples);
      this.gauge(meter);
      this.count += samples.length;
      this.zeros.push(this.soundAt - (this.count / mic.sampleRate + mic.latency) * 1000);
      if (this.zeros.length > 1000) this.zeros.shift();
      // Browsers slow the timers of a tab in the background, but sound keeps arriving.
      if (this.soundAt - this.thoughtAt >= EVERY_MS) this.think();
    };
    const lost = () => { if (session === this.session) { this.stop(); this.set({ source, error: source === 'tab' ? 'That tab stopped sharing its sound. Choose it again to carry on.' : 'The microphone was turned off. Listen again to carry on.' }); } };
    try {
      const mic = await openMic({ onSound, onLost: lost }, source);
      if (session !== this.session) { mic.close(); return; }
      this.mic = mic;
      this.meter = new SoundMeter(mic.sampleRate, WINDOW_S);
      for (const b of early) { this.meter.feed(b); this.count += b.length; }
      this.soundAt = performance.now();
      this.timer = setInterval(() => { if (performance.now() - this.thoughtAt >= EVERY_MS) this.think(); }, EVERY_MS);
      this.set({ state: 'listening' });
    } catch (e) {
      if (session !== this.session) return;
      this.stop();
      const why = e instanceof MicError ? e.why : 'unsupported';
      this.set({
        source,
        error: why === 'silent' ? 'That came without sound. Choose a tab, and turn on “Also share tab audio” before you share.'
          : source === 'tab' ? 'No tab was shared. Choose the tab that plays your music.'
          : why === 'refused' ? 'Taara needs the microphone to hear the music. Allow it in the settings, then listen again.'
          : why === 'missing' ? 'This device has no microphone. Host from a phone instead.'
          : 'The microphone can’t be used here. In a browser, Taara must be opened over https or on this computer.',
      });
    }
  };

  stop = () => {
    this.session++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.mic?.close();
    this.mic = this.meter = null;
    this.set(OFF);
  };

  private think = () => {
    const { mic, meter, link } = this;
    this.thoughtAt = performance.now();
    if (!mic || !meter || !link.synced()) return;
    // The phone may take the microphone away while another app is open, without saying so.
    if (performance.now() - this.soundAt > 2500) { this.last = null; this.agreed = 0; this.set({ loud: false }); return; }
    if (meter.all.length < LEAST_S * meter.rate || !this.zeros.length) return;
    // From here on everything is in the server's time, like the show.
    const toServer = link.now() - performance.now();
    const end = Math.min(...this.zeros) + ((this.count - meter.loose) / mic.sampleRate) * 1000;
    const heard = hearBeat(meter, end + toServer);
    const now = link.now();
    if (!heard) { this.agreed = 0; this.last = null; this.set({ loud: false }); return; }
    // One guess can be wrong. Several in a row that fall on the same beats are not.
    this.agreed = this.last && disagreement(this.last, heard, now) < 0.12 ? this.agreed + 1 : 0;
    this.last = heard;
    if (!this.shown.loud) this.set({ loud: true });
    this.feelLevel(meter);
    const { show } = link.state;
    const music = show?.startAt != null && now >= show.startAt ? show.music : null;
    // A break or a solo can sound like another tempo for a while, so leaving the beat takes more proof than keeping it.
    const away = music ? disagreement({ bpm: music.bpm, beatAt: show!.startAt! }, { ...heard, beatAt: heard.beatAt + this.shift }, now) : 0;
    if (this.agreed < (away === 1 ? 6 : away > 0.25 ? 4 : 2)) return;
    this.beat = heard;
    if (music) {
      const to = followBeat({ bpm: music.bpm, startAt: show!.startAt! }, { ...heard, beatAt: heard.beatAt + this.shift }, now);
      if (Math.abs(to.offMs) > SLIP_MS) link.command({ t: 'tune', bpm: to.bpm, startAt: to.startAt });
      this.set({ state: 'found', bpm: Math.round(to.bpm) });
    } else this.set({ state: 'found', bpm: Math.round(heard.bpm) });
  };

  /** Notices when the music drops or builds, so every phone can follow. */
  private feelLevel(meter: SoundMeter) {
    const recent = meter.all.slice(-Math.round(meter.rate * 2));
    const level = Math.sqrt(recent.reduce((a, b) => a + b, 0) / recent.length);
    this.loudest = Math.max(level, this.loudest * 0.985);
    const calm = level < this.loudest * (this.calm ? 0.55 : 0.35);
    if (calm !== this.calm) { this.calm = calm; this.sendStyle(); }
  }

  nudge = (ms: number) => {
    this.shift += ms;
    const { show } = this.link.state;
    if (show?.startAt != null && show.music) this.link.command({ t: 'tune', bpm: show.music.bpm, startAt: show.startAt + ms });
  };

  start = () => {
    const { beat, link } = this;
    const { show } = link.state;
    if (!beat || !show) return;
    link.command({ t: 'start', at: nextBeat({ ...beat, beatAt: beat.beatAt + this.shift }, link.now() + LEAD_MS), music: { ...this.plainLook(), calm: this.calm, bpm: beat.bpm } });
  };
}

export function useEar(link: ShowLink | null): Ear | null {
  const [ear, setEar] = useState<Listener | null>(null);
  const [shown, setShown] = useState<Shown>(OFF);
  useEffect(() => {
    if (!link) return;
    const e = new Listener(link, setShown);
    setEar(e);
    return () => e.stop();
  }, [link]);
  // Not remembered between renders: the look can also come from the show itself, after a reload.
  return ear && {
    ...shown, style: ear.look(), setStyle: ear.setStyle, feed: ear.feed, listen: (source) => void ear.listen(source), stop: ear.stop, nudge: ear.nudge, start: ear.start,
  };
}

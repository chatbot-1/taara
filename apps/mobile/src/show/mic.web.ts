import { MicError, type Mic, type MicEvents, type Source } from './micTypes';

/** True where turning on the microphone pauses the phone's own music. */
export const PAUSES_MUSIC = false;

const { userAgentData } = navigator as { userAgentData?: { mobile: boolean; brands: { brand: string }[] } };
/** Only Chrome and its relatives, on a computer, can share the sound of a tab. */
export const HEARS_TABS = !!userAgentData && !userAgentData.mobile && userAgentData.brands.some((b) => b.brand === 'Chromium')
  && !!navigator.mediaDevices?.getDisplayMedia;

const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/** The host picks a tab in the browser's own window. Only its sound is kept. */
async function shareTab(): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Asking for sound alone isn't allowed. The picture is dropped as soon as it arrives.
    video: { displaySurface: 'browser' }, audio: { ...RAW, suppressLocalAudioPlayback: false },
    selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude', systemAudio: 'exclude',
  } as DisplayMediaStreamOptions);
  for (const t of stream.getVideoTracks()) { t.stop(); stream.removeTrack(t); }
  if (!stream.getAudioTracks().length) throw new MicError('silent');
  return stream;
}

export async function openMic({ onSound, onLost }: MicEvents, source: Source = 'mic'): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') throw new MicError('unsupported');
  // Made before anything is awaited, while the browser still counts this as the host's tap.
  const ctx = new AudioContext();
  let stream: MediaStream | null = null;
  const close = () => {
    for (const t of stream?.getTracks() ?? []) { t.onended = null; t.stop(); }
    if (ctx.state !== 'closed') void ctx.close();
  };
  try {
    void ctx.resume();
    // Call features would treat the music as noise and remove it.
    stream = source === 'tab' ? await shareTab() : await navigator.mediaDevices.getUserMedia({ audio: RAW });
    const track = stream.getAudioTracks()[0]!;
    track.onended = onLost;
    await ctx.audioWorklet.addModule('/listen.js');
    const node = new AudioWorkletNode(ctx, 'listen', { numberOfOutputs: 0 });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => onSound(e.data);
    ctx.createMediaStreamSource(stream).connect(node);
    return { sampleRate: ctx.sampleRate, latency: (track.getSettings() as { latency?: number }).latency ?? 0, close };
  } catch (e) {
    close();
    if (e instanceof MicError) throw e;
    const { name } = e as Error;
    throw new MicError(name === 'NotAllowedError' ? 'refused' : name === 'NotFoundError' ? 'missing' : 'unsupported');
  }
}

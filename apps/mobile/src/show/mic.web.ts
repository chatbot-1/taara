import { MicError, type Mic, type MicEvents } from './micTypes';

/** True where turning on the microphone pauses the phone's own music. */
export const PAUSES_MUSIC = false;

export async function openMic({ onSound, onLost }: MicEvents): Promise<Mic> {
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
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const track = stream.getAudioTracks()[0]!;
    track.onended = onLost;
    await ctx.audioWorklet.addModule('/listen.js');
    const node = new AudioWorkletNode(ctx, 'listen', { numberOfOutputs: 0 });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => onSound(e.data);
    ctx.createMediaStreamSource(stream).connect(node);
    return { sampleRate: ctx.sampleRate, latency: (track.getSettings() as { latency?: number }).latency ?? 0, close };
  } catch (e) {
    close();
    const { name } = e as Error;
    throw new MicError(name === 'NotAllowedError' ? 'refused' : name === 'NotFoundError' ? 'missing' : 'unsupported');
  }
}

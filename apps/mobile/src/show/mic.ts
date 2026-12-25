import { AudioModule, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { MicError, type Mic, type MicEvents, type Source } from './micTypes';

/** iPhones stop other apps when the microphone starts. After that both can run, once the music is played again. */
export const PAUSES_MUSIC = Platform.OS === 'ios';

/** Phones don't let one app hear another. */
export const HEARS_TABS = false;

export async function openMic({ onSound }: MicEvents, _source: Source = 'mic'): Promise<Mic> {
  if (!(await requestRecordingPermissionsAsync()).granted) throw new MicError('refused');
  const stream = new AudioModule.AudioStream({ sampleRate: 16_000, channels: 1, encoding: 'float32' });
  const sub = stream.addListener('audioStreamBuffer', (b) => onSound(new Float32Array(b.data)));
  const close = () => {
    sub.remove();
    stream.stop();
    stream.release();
    void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
  };
  try {
    await stream.start();
    // Lets the host's own music play while Taara listens.
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
  } catch {
    close();
    throw new MicError('unsupported');
  }
  return { sampleRate: stream.sampleRate, latency: 0, close };
}

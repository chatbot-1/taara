import { useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { TextLink } from '../ui/Actions';
import { Press } from '../ui/Press';
import { T, useMood } from '../ui/type';
import type { Ear } from './earTypes';
import { LookPicker } from './LookPicker';
import { HEARS_TABS, PAUSES_MUSIC } from './mic';

const NUDGE_MS = 20;
// These links open the app itself where it is installed.
const APPS = [
  { name: 'Spotify', url: 'https://open.spotify.com' },
  { name: 'YouTube Music', url: 'https://music.youtube.com' },
  { name: 'Apple Music', url: 'https://music.apple.com' },
  { name: 'YouTube', url: 'https://www.youtube.com' },
];

/** Music from another app: open it, play it, and let Taara listen. */
export function EarPanel({ ear, running }: { ear: Ear; running: boolean }) {
  const mood = useMood();
  const [open, setOpen] = useState(false);
  const { state, error } = ear;
  if (state === 'off' && running) {
    return (
      <View style={{ gap: 18 }}>
        <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 14, gap: 12 }}>
          <View style={{ paddingHorizontal: 4 }}>
            <T kind="heading">Keeping the last beat</T>
            <T soft>Listen again so the lights can follow the music.</T>
          </View>
          <Sources ear={ear} />
          {error && <T kind="strong" color="#FF9DB8" role="alert" style={{ paddingHorizontal: 4 }}>{error}</T>}
        </View>
        <LookPicker value={ear.style} onPick={ear.setStyle} />
      </View>
    );
  }
  if (state === 'off' && !open) {
    return (
      <Press onPress={() => setOpen(true)} style={{ backgroundColor: '#2A2D57', borderRadius: 26, padding: 18, minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Svg width={44} height={40} viewBox="0 0 44 40">
          <Rect x={16} y={2} width={12} height={22} rx={6} fill={mood.text} />
          <Path d="M9 18a13 13 0 0 0 26 0M22 31v7M15 38h14" stroke={mood.text} strokeWidth={4} fill="none" strokeLinecap="round" />
        </Svg>
        <View style={{ flex: 1 }}>
          <T kind="heading">Play from your music app</T>
          <T soft>Spotify, YouTube, Apple Music or any other. The lights move to the sound.</T>
        </View>
      </Press>
    );
  }
  if (state === 'off') {
    return (
      <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 14, gap: 12 }}>
        <View style={{ paddingHorizontal: 4 }}>
          <T kind="heading">Let Taara hear your music</T>
          <T soft>{HEARS_TABS ? 'Start your music, then choose where it’s playing.' : 'Start your music on any speaker, then listen. Headphones won’t work, because Taara has to hear it too.'}</T>
        </View>
        <Sources ear={ear} />
        {error && <T kind="strong" color="#FF9DB8" role="alert" style={{ paddingHorizontal: 4 }}>{error}</T>}
        <T soft style={{ paddingHorizontal: 4 }}>Taara only finds the beat. Nothing is recorded or sent.</T>
        <T kind="heading" style={{ paddingHorizontal: 4, paddingTop: 10 }}>Open a music app (optional)</T>
        {[APPS.slice(0, 2), APPS.slice(2)].map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
            {row.map((a) => <Open key={a.name} label={a.name} url={a.url} />)}
          </View>
        ))}
        <TextLink label="Not now" onPress={() => { ear.stop(); setOpen(false); }} />
      </View>
    );
  }
  const found = state === 'found';
  const tab = ear.source === 'tab';
  return (
    <View style={{ gap: 18 }}>
    <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4, minHeight: 56 }}>
        {!found && <ActivityIndicator color={mood.text} />}
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <T kind="heading">{state === 'asking' ? (tab ? 'Choose the tab with your music' : 'Allow the microphone') : !found ? 'Listening for the beat' : running ? 'Following your music' : 'Found the beat'}</T>
          <T soft>
            {state === 'asking' ? (tab ? 'Turn on “Also share tab audio” before you share.' : 'It’s only used to find the beat.')
              : !ear.loud && tab ? 'No beat yet. Press play in the tab you shared.'
              : !ear.loud ? (PAUSES_MUSIC ? 'No beat yet. If your music stopped, swipe down for Control Centre and press play again.' : 'No beat yet. Turn the music up or bring it closer.')
              : !found ? 'This takes about ten seconds.'
              : running ? `${ear.bpm} beats a minute. Change songs whenever you like.`
              : `${ear.bpm} beats a minute. Press “Start with the music” below.`}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
        {found && running && <TextLink label="Lights are late" onPress={() => ear.nudge(-NUDGE_MS)} />}
        {found && running && <TextLink label="Lights are early" onPress={() => ear.nudge(NUDGE_MS)} />}
        <TextLink label="Stop listening" onPress={ear.stop} />
      </View>
    </View>
    <LookPicker value={ear.style} onPick={ear.setStyle} />
    </View>
  );
}

/** The ways Taara can hear music on this device. */
function Sources({ ear }: { ear: Ear }) {
  return (
    <>
      {HEARS_TABS && <Way label="Hear a browser tab" hint="Best on this computer. Room noise can’t get in, and headphones work." onPress={() => ear.listen('tab')} />}
      <Way label="Listen with the microphone" hint="Works with any speaker, band or DJ. Keep this device close to the music." onPress={() => ear.listen('mic')} />
    </>
  );
}
function Way({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  const mood = useMood();
  return (
    <Press onPress={onPress} style={{ borderRadius: 20, paddingVertical: 14, paddingHorizontal: 18, backgroundColor: mood.slab }}>
      <T kind="heading" color={mood.ink}>{label}</T>
      <T color={mood.ink}>{hint}</T>
    </Press>
  );
}

function Open({ label, url }: { label: string; url: string }) {
  return (
    <Press accessibilityRole="link" accessibilityLabel={`Open ${label}`} onPress={() => void Linking.openURL(url)} style={{ flex: 1, minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: '#2A2D57' }}>
      <T kind="strong">{label}</T>
    </Press>
  );
}

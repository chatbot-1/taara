import { useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { TextLink } from '../ui/Actions';
import { Press } from '../ui/Press';
import { T, useMood } from '../ui/type';
import type { Ear } from './earTypes';
import { LookPicker } from './LookPicker';
import { PAUSES_MUSIC } from './mic';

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
          <Press onPress={ear.listen} style={{ minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: mood.slab }}>
            <T kind="strong" color={mood.ink}>Listen to the music</T>
          </Press>
          {error && <T kind="strong" color="#FFB38A" role="alert" style={{ paddingHorizontal: 4 }}>{error}</T>}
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
          <T kind="heading">Play your music out loud</T>
          <T soft>Open your app, play a song, then come back here. Headphones won’t work, because Taara has to hear it too.</T>
        </View>
        {[APPS.slice(0, 2), APPS.slice(2)].map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
            {row.map((a) => <Open key={a.name} label={a.name} url={a.url} />)}
          </View>
        ))}
        <Press onPress={ear.listen} style={{ minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: mood.slab }}>
          <T kind="strong" color={mood.ink}>Listen to the music</T>
        </Press>
        <T soft style={{ paddingHorizontal: 4 }}>Taara uses the microphone only to find the beat. Nothing is recorded or sent.</T>
        {error && <T kind="strong" color="#FFB38A" role="alert" style={{ paddingHorizontal: 4 }}>{error}</T>}
        <TextLink label="Not now" onPress={() => { ear.stop(); setOpen(false); }} />
      </View>
    );
  }
  const found = state === 'found';
  return (
    <View style={{ gap: 18 }}>
    <View style={{ backgroundColor: '#13152B', borderRadius: 26, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4, minHeight: 56 }}>
        {!found && <ActivityIndicator color={mood.text} />}
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <T kind="heading">{state === 'asking' ? 'Allow the microphone' : !found ? 'Listening for the beat' : running ? 'Following your music' : 'Found the beat'}</T>
          <T soft>
            {state === 'asking' ? 'It’s only used to find the beat.'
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

function Open({ label, url }: { label: string; url: string }) {
  return (
    <Press accessibilityRole="link" accessibilityLabel={`Open ${label}`} onPress={() => void Linking.openURL(url)} style={{ flex: 1, minHeight: 56, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: '#2A2D57' }}>
      <T kind="strong">{label}</T>
    </Press>
  );
}

import { useState } from 'react';
import { Platform, Share, View, useWindowDimensions } from 'react-native';
import { TextLink } from '../ui/Actions';
import { QrCard } from '../ui/QrCard';
import { T } from '../ui/type';

const INK = '#0A0B1C';

export function Invite({ code, joinUrl }: { code: string; joinUrl: string }) {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 72, 280);
  const [note, setNote] = useState('Send the link instead');
  const share = async () => {
    try {
      if (Platform.OS !== 'web') await Share.share({ message: joinUrl });
      else if (navigator.share) await navigator.share({ url: joinUrl });
      else { await navigator.clipboard.writeText(joinUrl); setNote('Link copied'); }
    } catch (e) {
      // Closing the share sheet also lands here, and needs no message.
      if ((e as Error).name !== 'AbortError') setNote(joinUrl);
    }
  };
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 32, backgroundColor: '#FFFFFF', alignItems: 'center', paddingTop: 4, paddingBottom: 12, overflow: 'hidden' }}>
      <QrCard url={joinUrl} size={size} ink={INK} />
      <T color={INK}>Guests scan this, or type</T>
      <T kind="title" color={INK} selectable style={{ letterSpacing: 5, fontSize: 38, lineHeight: 44 }}>{code}</T>
      <TextLink label={note} onPress={() => void share()} color={INK} />
    </View>
  );
}

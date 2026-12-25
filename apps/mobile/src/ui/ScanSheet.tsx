import { CODE_LENGTH, cleanCode } from '@taara/core';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { plain } from '../sky/figures';
import { Actions } from './Actions';
import { readyToScan } from './qrReader';
import { Stage } from './Stage';
import { MoodContext, T } from './type';

/** Pulls a show code out of a Taara join link. Anything else in a QR code is ignored. */
export function codeFromLink(text: string): string | null {
  const m = /\/j\/([A-Za-z0-9]{6})\/?(?:[?#].*)?$/.exec(text);
  const code = m ? cleanCode(m[1]!) : '';
  return code.length === CODE_LENGTH ? code : null;
}

export function ScanSheet({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const [permission, ask] = useCameraPermissions();
  const done = useRef(false);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  useEffect(() => { void readyToScan().then(() => setReady(true), () => setBroken(true)); }, []);
  const web = Platform.OS === 'web';
  if (!permission?.granted || !ready || broken) {
    const blocked = permission && !permission.granted && (web ? permission.status === 'denied' : !permission.canAskAgain);
    const camera = blocked
      ? (web ? [] : [{ label: 'Open settings', onPress: () => void Linking.openSettings() }])
      : broken ? [] : [{ label: 'Turn on the camera', onPress: () => void ask(), busy: !!permission?.granted }];
    return (
      <Stage
        mood="join"
        figure={plain}
        actions={[
          ...camera,
          { label: 'Type the code instead', onPress: onClose, quiet: camera.length > 0 },
        ]}
      >
        <T kind="title">Scan the host’s code</T>
        <T kind="lead">
          {broken ? 'The camera can’t be used here. Scan with your phone’s own camera app, or type the code.'
            : blocked && web ? 'The camera is blocked for this site. Allow it in your browser’s site settings, or scan with your phone’s own camera app.'
            : 'Taara needs the camera to read it. Nothing is recorded.'}
        </T>
      </Stage>
    );
  }
  return (
    <MoodContext.Provider value="join">
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0A0B1C' }}>
        <CameraView
          style={StyleSheet.absoluteFill}
          onMountError={() => setBroken(true)}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            const code = codeFromLink(data);
            if (code && !done.current) { done.current = true; onCode(code); }
          }}
        />
        <View style={{ backgroundColor: '#0A0B1C', padding: 24 }}><T kind="lead">Point at the QR code on the host’s screen.</T></View>
        <Actions actions={[{ label: 'Type the code instead', onPress: onClose }]} />
      </View>
    </MoodContext.Provider>
  );
}

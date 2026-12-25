import { CODE_LENGTH, cleanCode } from '@taara/core';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { plain } from '../sky/figures';
import { Actions } from './Actions';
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
  if (!permission?.granted) {
    const blocked = permission && !permission.canAskAgain;
    return (
      <Stage
        mood="join"
        figure={plain}
        actions={[
          { label: blocked ? 'Open settings' : 'Turn on the camera', onPress: () => void (blocked ? Linking.openSettings() : ask()) },
          { label: 'Type the code instead', onPress: onClose, quiet: true },
        ]}
      >
        <T kind="title">Scan the host’s code</T>
        <T kind="lead">Taara needs the camera to read it. Nothing is recorded.</T>
      </Stage>
    );
  }
  return (
    <MoodContext.Provider value="join">
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0A0B1C' }}>
        <CameraView
          style={StyleSheet.absoluteFill}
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

import { CODE_LENGTH, cleanCode } from '@taara/core';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { textFigure } from '../src/sky/figures';
import { PROBLEMS, findShow, problemOf } from '../src/net/api';
import { useWaking } from '../src/net/wake';
import { Field } from '../src/ui/Field';
import { ScanSheet } from '../src/ui/ScanSheet';
import { Stage } from '../src/ui/Stage';

export default function Join() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const waking = useWaking();
  const asked = useRef('');
  const figure = useMemo(() => {
    const full = code.padEnd(CODE_LENGTH, '_');
    return textFigure([full.slice(0, 3), full.slice(3)]);
  }, [code]);

  const find = async (value: string) => {
    if (value.length < CODE_LENGTH) return setError(`A show code has ${CODE_LENGTH} letters and numbers.`);
    asked.current = value;
    setBusy(true);
    setError(null);
    try {
      await findShow(value);
      if (asked.current === value) router.push(`/j/${value}`);
    } catch (e) {
      if (asked.current === value) setError(PROBLEMS[problemOf(e)]);
    } finally {
      setBusy(false);
    }
  };
  const type = (raw: string) => {
    const next = cleanCode(raw);
    asked.current = '';
    setError(null);
    setCode(next);
    if (next.length === CODE_LENGTH && next !== code) void find(next);
  };

  if (scanning) {
    return <ScanSheet onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); type(c); }} />;
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stage
        mood="join"
        figure={figure}
        back={{ label: 'Back' }}
        actions={[
          { label: busy ? (waking ? 'Getting Taara ready, up to a minute' : 'Finding the show') : 'Find the show', onPress: () => void find(code), busy },
          ...(Platform.OS === 'web' ? [] : [{ label: 'Scan a QR code', onPress: () => setScanning(true), quiet: true }]),
        ]}
      >
        <Field
          large
          label="Type the code on the host’s screen"
          placeholder="ABC234"
          value={code}
          onChangeText={type}
          onSubmitEditing={() => void find(code)}
          error={error}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          autoFocus={Platform.OS === 'web'}
          returnKeyType="go"
        />
      </Stage>
    </KeyboardAvoidingView>
  );
}

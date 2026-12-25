import { TextInput, View, type TextInputProps } from 'react-native';
import { FONT, T, useMood } from './type';

export function Field({ label, error, large, ...input }: TextInputProps & { label: string; error?: string | null; large?: boolean }) {
  const mood = useMood();
  return (
    <View style={{ gap: 8 }}>
      <T kind="strong">{label}</T>
      <TextInput
        accessibilityLabel={label}
        selectionColor={mood.glow}
        placeholderTextColor="#9597B8"
        maxFontSizeMultiplier={1.3}
        {...input}
        style={{
          color: mood.text, backgroundColor: mood.deep, minHeight: 60, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 10,
          fontFamily: large ? FONT.display : FONT.body, fontSize: large ? 27 : 17, letterSpacing: large ? 8 : 0, textAlign: large ? 'center' : 'auto',
        }}
      />
      {error ? <T kind="strong" color="#FF9DB8" accessibilityLiveRegion="polite" role="alert">{error}</T> : null}
    </View>
  );
}

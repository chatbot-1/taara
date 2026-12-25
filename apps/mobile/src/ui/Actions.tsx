import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Press } from './Press';
import { T, useMood } from './type';

export interface Action { label: string; onPress: () => void; busy?: boolean; quiet?: boolean }

/** The one or two things to do next, always in the same place under the thumb. */
export function Actions({ actions }: { actions: Action[] }) {
  const mood = useMood();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: Math.max(bottom, 16) + 4, gap: 10 }}>
      {actions.map((a) => (
        <Press
          key={a.label}
          accessibilityState={{ busy: !!a.busy, disabled: !!a.busy }}
          disabled={a.busy}
          onPress={a.onPress}
          style={{
            minHeight: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
            backgroundColor: a.quiet ? mood.deep : mood.go, opacity: a.busy ? 0.7 : 1,
          }}
        >
          <T kind="heading" color={a.quiet ? mood.text : mood.ink} style={{ textAlign: 'center' }}>{a.label}</T>
        </Press>
      ))}
    </View>
  );
}

/** A small, secondary thing to do. */
export function TextLink({ label, onPress, color }: { label: string; onPress: () => void; color?: string }) {
  return (
    <Press onPress={onPress} style={{ minHeight: 48, paddingHorizontal: 8, justifyContent: 'center' }}>
      <T kind="strong" color={color} style={{ textDecorationLine: 'underline', textDecorationColor: color ?? '#FFFFFF80' }}>{label}</T>
    </Press>
  );
}

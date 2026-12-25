import { View } from 'react-native';
import { Press } from './Press';
import { T, useMood } from './type';

/** An on/off row with its state spelled out by the switch, not only by colour. */
export function Toggle({ label, hint, on, busy, onPress }: { label: string; hint: string; on: boolean; busy?: boolean; onPress: () => void }) {
  const mood = useMood();
  return (
    <Press
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: on, busy: !!busy }}
      aria-checked={on}
      disabled={busy}
      onPress={onPress}
      style={{ backgroundColor: mood.deep, borderRadius: 26, paddingVertical: 14, paddingLeft: 22, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 16, opacity: busy ? 0.7 : 1 }}
    >
      <View style={{ flex: 1 }}>
        <T kind="heading" style={{ textAlign: 'left' }}>{label}</T>
        <T soft style={{ textAlign: 'left' }}>{hint}</T>
      </View>
      <View style={{ width: 64, height: 38, borderRadius: 19, padding: 4, backgroundColor: on ? '#FFC23D' : '#3A3D63', alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: on ? mood.ink : mood.soft }} />
      </View>
    </Press>
  );
}

import * as Haptics from 'expo-haptics';
import { useRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { sky } from '../sky/store';

/** Anything you can press. It gives a little under the finger. */
export function Press({ children, style, onPress, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => {
    if (!sky.still) Animated.spring(scale, { toValue: v, speed: 40, bounciness: v === 1 ? 8 : 0, useNativeDriver: Platform.OS !== 'web' }).start();
  };
  return (
    <Animated.View style={[{ transform: [{ scale }] }, flexOf(style)]}>
      <Pressable
        accessibilityRole="button"
        {...rest}
        onPressIn={() => to(0.965)}
        onPressOut={() => to(1)}
        onPress={(e) => {
          if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress?.(e);
        }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
/** The wrapper has to take part in the row's layout for the button inside it. */
const flexOf = (style: StyleProp<ViewStyle>): ViewStyle => {
  const s = (Array.isArray(style) ? Object.assign({}, ...style) : style ?? {}) as ViewStyle;
  return s.flex ? { flex: s.flex } : {};
};

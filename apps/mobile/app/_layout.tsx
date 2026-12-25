import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import { Slot } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AccessibilityInfo, AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Sky } from '../src/sky/Sky';
import { sky } from '../src/sky/store';
import { serverAwake } from '../src/net/wake';

void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  const [ready, failed] = useFonts({ PoppinsBold: Poppins_700Bold, Poppins: Poppins_400Regular, PoppinsStrong: Poppins_600SemiBold });
  const go = ready || !!failed;
  useEffect(() => { if (go) void SplashScreen.hideAsync(); }, [go]);
  // The server may be asleep. Waking it now means it is ready by the time someone presses a button.
  useEffect(() => {
    void serverAwake();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void serverAwake(); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { sky.still = v; });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { sky.still = v; });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider style={{ backgroundColor: '#0A0B1C' }}>
      <StatusBar style="light" />
      <Sky />
      <View
        style={{ flex: 1 }}
        // Watches every touch without taking it, so the lights ripple out from wherever a finger lands.
        onStartShouldSetResponderCapture={(e) => { sky.touch(e.nativeEvent.pageX, e.nativeEvent.pageY); return false; }}
      >
        {go && <Slot />}
      </View>
    </SafeAreaProvider>
  );
}

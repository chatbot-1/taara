import Constants from 'expo-constants';
import { Platform } from 'react-native';

const PORT = 4000;

/** The built web app lives on the server itself. In development the server runs on the same computer as Expo, so reuse whatever host reached us. */
function serverUrl(): string {
  const set = process.env.EXPO_PUBLIC_SERVER_URL;
  if (set) return set.replace(/\/+$/, '');
  if (Platform.OS === 'web' && !__DEV__) return window.location.origin;
  const host = Platform.OS === 'web'
    ? window.location.hostname
    : Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host || 'localhost'}:${PORT}`;
}

export const SERVER_URL = serverUrl();
export const LIVE_URL = `${SERVER_URL.replace(/^http/, 'ws')}/live`;

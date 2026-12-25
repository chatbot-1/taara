import * as SecureStore from 'expo-secure-store';

export const saveSecret = (key: string, value: string): Promise<void> => SecureStore.setItemAsync(key, value);
export const readSecret = (key: string): Promise<string | null> => SecureStore.getItemAsync(key);
export const dropSecret = (key: string): Promise<void> => SecureStore.deleteItemAsync(key);

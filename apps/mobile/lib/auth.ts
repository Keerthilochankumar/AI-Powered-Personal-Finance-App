import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export interface ClerkTokenCache {
  getToken: (key: string) => Promise<string | null>;
  saveToken: (key: string, value: string) => Promise<void>;
  clearToken?: (key: string) => Promise<void>;
}

const isNativeSecureStoreSupported = Platform.OS === 'ios' || Platform.OS === 'android';

export const tokenCache: ClerkTokenCache = {
  async getToken(key: string): Promise<string | null> {
    if (!isNativeSecureStoreSupported) return null;
    try {
      const value = await SecureStore.getItemAsync(key);
      return value ?? null;
    } catch {
      try {
        await SecureStore.deleteItemAsync(key);
      } catch {
        // Ignore cleanup failures
      }
      return null;
    }
  },

  async saveToken(key: string, value: string): Promise<void> {
    if (!isNativeSecureStoreSupported) return;
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // Fail gracefully on locked keychain / unsupported simulator
    }
  },

  async clearToken(key: string): Promise<void> {
    if (!isNativeSecureStoreSupported) return;
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Ignore cleanup failures
    }
  },
};

export function getClerkPublishableKey(): string {
  return (process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '').trim();
}

export function isClerkConfigured(): boolean {
  const key = getClerkPublishableKey();
  return key.length > 0 && (key.startsWith('pk_test_') || key.startsWith('pk_live_'));
}

import { useEffect } from 'react';
import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';

/**
 * Warms up Android Chrome Custom Tabs so Clerk Google OAuth opens quickly
 * and hands the redirect back reliably. Safe no-op on web.
 */
export function useWarmUpBrowser(): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    void WebBrowser.warmUpAsync().catch(() => undefined);
    return () => {
      void WebBrowser.coolDownAsync().catch(() => undefined);
    };
  }, []);
}

function extractHostPort(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withoutProtocol = trimmed.replace(/^[a-zA-Z0-9+.-]+:\/\//, '');
  return withoutProtocol.split('/')[0] ?? '';
}

/**
 * Returns the OAuth callback URL for the current runtime:
 * - Web: <origin>/oauth-native-callback
 * - __DEV__ (Expo Go): exp://<metro-host:port>/--/oauth-native-callback
 * - Preview / Production APK: nemo://oauth-native-callback
 */
export function getOAuthRedirectUrl(): string {
  if (Platform.OS === 'web') {
    return AuthSession.makeRedirectUri({
      path: 'oauth-native-callback',
    });
  }

  if (__DEV__) {
    const expoGoConfig = Constants.expoGoConfig as
      | { debuggerHost?: string }
      | null
      | undefined;
    const scriptURL = (
      NativeModules.SourceCode as { scriptURL?: string } | undefined
    )?.scriptURL;

    const host =
      extractHostPort(Constants.expoConfig?.hostUri) ||
      extractHostPort(expoGoConfig?.debuggerHost) ||
      extractHostPort(scriptURL);

    if (host) {
      return `exp://${host}/--/oauth-native-callback`;
    }

    console.warn('[Clerk OAuth] Could not detect dev host URI', {
      hostUri: Constants.expoConfig?.hostUri,
      debuggerHost: expoGoConfig?.debuggerHost,
      scriptURL,
      executionEnvironment: Constants.executionEnvironment,
    });
  }

  return AuthSession.makeRedirectUri({
    scheme: 'nemo',
    path: 'oauth-native-callback',
  });
}

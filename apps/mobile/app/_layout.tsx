import '../global.css';
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, useAuth } from '@clerk/clerk-expo';
import {
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/nunito';
import {
  getClerkPublishableKey,
  isClerkConfigured,
  tokenCache,
} from '@/lib/auth';
import { useNotificationDeepLinkListener } from '@/lib/notifications';
import { useAppStore } from '@/store/useAppStore';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

function ClerkTokenBridge() {
  const { getToken, isSignedIn, isLoaded, userId } = useAuth();
  const qc = useQueryClient();
  const setClerkTokenGetter = useAppStore((s) => s.setClerkTokenGetter);
  const setDemoMode = useAppStore((s) => s.setDemoMode);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const prevUserIdRef = useRef<string | null>(null);
  const latestGetTokenRef = useRef(getToken);

  latestGetTokenRef.current = getToken;

  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn && userId) {
      setClerkTokenGetter(() => latestGetTokenRef.current());
      if (useAppStore.getState().isDemoMode) {
        setDemoMode(false);
      }
      if (prevUserIdRef.current !== null && prevUserIdRef.current !== userId) {
        // Switching from User A -> User B: wipe previous user's cache and refetch
        prevUserIdRef.current = userId;
        void qc.cancelQueries().then(() => {
          qc.clear();
          void qc.invalidateQueries();
        });
      } else if (prevUserIdRef.current === null) {
        // Initial session hydration: keep mounted queries alive and ensure they fetch with the live token
        prevUserIdRef.current = userId;
        void qc.invalidateQueries();
      }
    } else {
      setClerkTokenGetter(null);
      if (!useAppStore.getState().isDemoMode && prevUserIdRef.current !== null) {
        prevUserIdRef.current = null;
        setOnboardingComplete(false);
        void qc.cancelQueries().then(() => qc.clear());
      }
    }
  }, [
    isLoaded,
    isSignedIn,
    userId,
    qc,
    setClerkTokenGetter,
    setDemoMode,
    setOnboardingComplete,
  ]);

  return null;
}

function RootNavigator() {
  useNotificationDeepLinkListener();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#FFFCF8' },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="oauth-native-callback" />
      <Stack.Screen name="(auth)" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen
        name="(onboarding)"
        options={{ animation: 'slide_from_right' }}
      />
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError]);

  const publishableKey = getClerkPublishableKey();
  const clerkEnabled = isClerkConfigured();

  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: '#FFFCF8' }} />;
  }

  const content = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#FFFCF8' }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          {clerkEnabled ? <ClerkTokenBridge /> : null}
          <RootNavigator />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );

  if (clerkEnabled && publishableKey) {
    return (
      <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
        {content}
      </ClerkProvider>
    );
  }

  return content;
}

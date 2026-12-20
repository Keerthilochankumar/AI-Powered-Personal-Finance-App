import React, { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '@clerk/clerk-expo';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { isClerkConfigured } from '@/lib/auth';
import { useAppStore } from '@/store/useAppStore';

WebBrowser.maybeCompleteAuthSession();

function ClerkOAuthCallback() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const setDemoMode = useAppStore((s) => s.setDemoMode);

  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn) {
      setDemoMode(false);
      router.replace('/(tabs)');
      return;
    }

    const timer = setTimeout(() => {
      router.replace('/(auth)/sign-in');
    }, 1500);

    return () => clearTimeout(timer);
  }, [isLoaded, isSignedIn, router, setDemoMode]);

  return null;
}

export default function OAuthNativeCallbackScreen() {
  const router = useRouter();
  const clerkEnabled = isClerkConfigured();

  useEffect(() => {
    if (clerkEnabled) return;
    const timer = setTimeout(() => {
      router.replace('/(auth)/sign-in');
    }, 800);
    return () => clearTimeout(timer);
  }, [clerkEnabled, router]);

  return (
    <View className="flex-1 items-center justify-center bg-paper px-8">
      {clerkEnabled ? <ClerkOAuthCallback /> : null}
      <NemoAvatar mood="thinking" size={120} />
      <ActivityIndicator color="#00C9B7" size="small" style={{ marginTop: 24 }} />
      <Text
        style={{ fontFamily: 'Nunito_800ExtraBold' }}
        className="mt-4 text-lg text-ink"
      >
        Completing sign-in...
      </Text>
      <Text
        style={{ fontFamily: 'Nunito_600SemiBold' }}
        className="mt-1.5 text-center text-sm leading-5 text-muted"
      >
        Bringing you back to your Nemo workspace.
      </Text>
    </View>
  );
}

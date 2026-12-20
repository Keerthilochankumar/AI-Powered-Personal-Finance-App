import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { useAuth, useSSO, useSignIn } from '@clerk/clerk-expo';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  Sparkles,
} from 'lucide-react-native';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { isClerkConfigured } from '@/lib/auth';
import { getOAuthRedirectUrl, useWarmUpBrowser } from '@/lib/useWarmUpBrowser';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { completeClerkAuthNavigation } from '@/lib/authRedirect';
import { useAppStore } from '@/store/useAppStore';

WebBrowser.maybeCompleteAuthSession();

function ClerkSignInForm() {
  useWarmUpBrowser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isSignedIn, getToken } = useAuth();
  const { signIn, setActive, isLoaded } = useSignIn();
  const { startSSOFlow } = useSSO();
  const navigatedRef = useRef(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  const finishAuth = () => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    void completeClerkAuthNavigation({
      getToken,
      queryClient,
      router,
      defaultToOnboarding: false,
    });
  };

  useEffect(() => {
    if (isSignedIn) {
      finishAuth();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);

  const handleSignIn = async () => {
    if (!isLoaded || !signIn) return;
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setError(null);
    setLoading(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const attempt = await signIn.create({
        identifier: email.trim(),
        password,
      });

      if (attempt.status === 'complete' && attempt.createdSessionId) {
        await setActive({ session: attempt.createdSessionId });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        finishAuth();
      } else {
        setError('Sign in requires additional verification steps.');
      }
    } catch (err: unknown) {
      const e = err as { errors?: Array<{ longMessage?: string; message?: string }> };
      const msg =
        e?.errors?.[0]?.longMessage ||
        e?.errors?.[0]?.message ||
        'Unable to sign in. Please check your credentials.';
      setError(msg);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setOauthLoading(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      const redirectUrl = getOAuthRedirectUrl();
      console.log('[Clerk OAuth] Starting with redirectUrl:', redirectUrl);
      const {
        createdSessionId,
        setActive: setOAuthActive,
        authSessionResult,
        signIn: ssoSignIn,
        signUp: ssoSignUp,
      } = await startSSOFlow({
        strategy: 'oauth_google',
        redirectUrl,
      });

      console.log('[Clerk OAuth] Result:', {
        createdSessionId,
        authType: authSessionResult?.type,
        signInStatus: ssoSignIn?.status,
        signUpStatus: ssoSignUp?.status,
        missingFields: ssoSignUp?.missingFields,
      });

      if (createdSessionId && setOAuthActive) {
        await setOAuthActive({ session: createdSessionId });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        finishAuth();
      } else if (
        authSessionResult?.type === 'cancel' ||
        authSessionResult?.type === 'dismiss'
      ) {
        // User closed the browser — exit quietly without an error banner
        return;
      } else if (ssoSignUp?.missingFields?.length) {
        setError(
          `Clerk needs additional fields to complete sign-up: ${ssoSignUp.missingFields.join(', ')}.\nRedirect URL: ${redirectUrl}`,
        );
      } else {
        setError(
          `Google sign-in did not finish (result: ${authSessionResult?.type ?? 'unknown'}, signIn: ${ssoSignIn?.status ?? 'none'}, signUp: ${ssoSignUp?.status ?? 'none'}).\nRedirect URL: ${redirectUrl}`,
        );
      }
    } catch (err: unknown) {
      const redirectUrl = getOAuthRedirectUrl();
      const e = err as {
        errors?: Array<{ code?: string; longMessage?: string; message?: string }>;
      };
      const code = e?.errors?.[0]?.code;
      const rawMessage =
        e?.errors?.[0]?.longMessage || e?.errors?.[0]?.message || '';
      if (
        code === 'session_exists' ||
        rawMessage.toLowerCase().includes('already signed in')
      ) {
        finishAuth();
        return;
      }
      setError(
        `${rawMessage || 'Google sign-in was cancelled or unavailable.'}\nRedirect URL: ${redirectUrl}`,
      );
    } finally {
      setOauthLoading(false);
    }
  };

  return (
    <View className="gap-4">
      {error ? (
        <View className="rounded-[14px] border border-alert/40 bg-alert/10 px-4 py-3">
          <Text className="text-xs font-medium leading-5 text-alert">{error}</Text>
        </View>
      ) : null}

      <View className="gap-1.5">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
          Email Address
        </Text>
        <View className="flex-row items-center rounded-[14px] border border-border bg-elevated px-3.5 min-h-[52px]">
          <Mail size={18} color="#94A3B8" />
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            className="flex-1 ml-3 text-sm text-ink"
          />
        </View>
      </View>

      <View className="gap-1.5">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
          Password
        </Text>
        <View className="flex-row items-center rounded-[14px] border border-border bg-elevated px-3.5 min-h-[52px]">
          <Lock size={18} color="#94A3B8" />
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Enter your password"
            placeholderTextColor="#64748B"
            secureTextEntry={!showPassword}
            className="flex-1 ml-3 text-sm text-ink"
          />
          <Pressable
            onPress={() => setShowPassword((p) => !p)}
            hitSlop={10}
            className="p-1"
          >
            {showPassword ? (
              <EyeOff size={18} color="#64748B" />
            ) : (
              <Eye size={18} color="#64748B" />
            )}
          </Pressable>
        </View>
      </View>

      <Pressable
        onPress={handleSignIn}
        disabled={loading}
        style={{
          minHeight: 54,
          borderRadius: 999,
          backgroundColor: '#00C9B7',
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#00C9B7',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.38,
          shadowRadius: 14,
          elevation: 6,
          marginTop: 4,
        }}
        className="active:opacity-90"
      >
        {loading ? (
          <ActivityIndicator color="#253238" />
        ) : (
          <Text
            style={{ fontFamily: 'Nunito_800ExtraBold' }}
            className="text-base text-ink"
          >
            Sign in
          </Text>
        )}
      </Pressable>

      <View className="flex-row items-center gap-3 my-1">
        <View className="flex-1 h-px bg-border" />
        <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          or
        </Text>
        <View className="flex-1 h-px bg-border" />
      </View>

      <Pressable
        onPress={handleGoogleSignIn}
        disabled={oauthLoading}
        style={{ borderRadius: 999 }}
        className="min-h-[50px] flex-row items-center justify-center gap-2.5 border border-border bg-card active:opacity-80"
      >
        {oauthLoading ? (
          <ActivityIndicator color="#00786C" />
        ) : (
          <Text
            style={{ fontFamily: 'Nunito_700Bold' }}
            className="text-sm text-ink"
          >
            Continue with Google
          </Text>
        )}
      </Pressable>
    </View>
  );
}

export default function SignInScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setDemoMode = useAppStore((s) => s.setDemoMode);
  const clerkEnabled = isClerkConfigured();

  const handleEnterDemo = async () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await queryClient.cancelQueries();
    queryClient.clear();
    setDemoMode(true);
    void queryClient.prefetchQuery({
      queryKey: ['dashboard'],
      queryFn: () => api.getDashboard(),
      staleTime: 60_000,
    });
    router.replace('/(tabs)');
  };

  return (
    <View className="flex-1 bg-obsidian">
      <SafeAreaView className="flex-1">
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 32 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Header back button */}
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                router.back();
              }}
              hitSlop={10}
              className="mt-2 h-11 w-11 items-center justify-center rounded-full border border-border bg-card active:opacity-80"
            >
              <ArrowLeft size={20} color="#253238" />
            </Pressable>

            {/* Mascot + Title */}
            <Animated.View
              entering={FadeInDown.duration(400)}
              className="items-center mt-5 mb-6"
            >
              <NemoAvatar mood="waving" size={112} />
              <Text
                style={{ fontFamily: 'Nunito_800ExtraBold' }}
                className="text-[28px] tracking-tight text-ink mt-4"
              >
                Welcome back
              </Text>
              <Text
                style={{ fontFamily: 'Nunito_600SemiBold' }}
                className="text-sm text-muted text-center mt-1"
              >
                Pick up right where you left off with Nemo.
              </Text>
            </Animated.View>

            {/* Instant Demo Mode Card */}
            <Animated.View
              entering={FadeInDown.duration(450).delay(80)}
              className="mb-5 overflow-hidden rounded-[22px] border border-teal/35 bg-mintSoft p-4"
            >
              <View className="flex-row items-center gap-2 mb-1">
                <Sparkles size={15} color="#00786C" />
                <Text
                  style={{ fontFamily: 'Nunito_800ExtraBold' }}
                  className="text-[11px] uppercase tracking-wider text-tealDeep"
                >
                  No Account Needed
                </Text>
              </View>
              <Text
                style={{ fontFamily: 'Nunito_600SemiBold' }}
                className="text-xs leading-5 text-ink/75 mb-3"
              >
                Try a pre-seeded workspace instantly — no signup needed.
              </Text>
              <Pressable
                onPress={handleEnterDemo}
                style={{ borderRadius: 999 }}
                className="min-h-[46px] items-center justify-center bg-teal active:opacity-90"
              >
                <Text
                  style={{ fontFamily: 'Nunito_800ExtraBold' }}
                  className="text-sm text-ink"
                >
                  Try Instant Demo Mode
                </Text>
              </Pressable>
            </Animated.View>

            {/* Clerk Form or Missing Key Notice */}
            <Animated.View
              entering={FadeInDown.duration(450).delay(150)}
              className="rounded-[20px] border border-border bg-card p-5"
            >
              {clerkEnabled ? (
                <ClerkSignInForm />
              ) : (
                <View className="gap-3">
                  <View className="flex-row items-center gap-2">
                    <Info size={18} color="#FBBF24" />
                    <Text className="text-sm font-semibold text-gold">
                      Clerk Auth Not Configured
                    </Text>
                  </View>
                  <Text className="text-xs leading-5 text-muted">
                    Set{' '}
                    <Text className="font-semibold text-ink">
                      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
                    </Text>{' '}
                    in{' '}
                    <Text className="font-semibold text-ink">
                      apps/mobile/.env
                    </Text>{' '}
                    to enable email, password, and Google sign-in. Until then, tap{' '}
                    <Text className="font-semibold text-teal">
                      Try Instant Demo Mode
                    </Text>{' '}
                    above to use the full app immediately.
                  </Text>
                </View>
              )}
            </Animated.View>

            {/* Footer switch */}
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                router.replace('/(auth)/sign-up');
              }}
              className="mt-6 min-h-[44px] items-center justify-center"
            >
              <Text className="text-sm text-muted">
                New to Nemo?{' '}
                <Text className="font-bold text-tealDeep">Create an account</Text>
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

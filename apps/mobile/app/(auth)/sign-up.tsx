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
import { useAuth, useSSO, useSignUp } from '@clerk/clerk-expo';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Mail,
  Sparkles,
  User,
} from 'lucide-react-native';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { isClerkConfigured } from '@/lib/auth';
import { getOAuthRedirectUrl, useWarmUpBrowser } from '@/lib/useWarmUpBrowser';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { completeClerkAuthNavigation } from '@/lib/authRedirect';
import { useAppStore } from '@/store/useAppStore';

WebBrowser.maybeCompleteAuthSession();

function ClerkSignUpForm() {
  useWarmUpBrowser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isSignedIn, getToken } = useAuth();
  const { signUp, setActive, isLoaded } = useSignUp();
  const { startSSOFlow } = useSSO();
  const navigatedRef = useRef(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [code, setCode] = useState('');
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
      defaultToOnboarding: true,
    });
  };

  useEffect(() => {
    if (isSignedIn) {
      finishAuth();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);

  const handleSignUp = async () => {
    if (!isLoaded || !signUp) return;
    if (!email.trim() || password.length < 8) {
      setError('Enter a valid email and a password of at least 8 characters.');
      return;
    }

    setError(null);
    setLoading(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const [firstName, ...rest] = name.trim().split(' ');
      await signUp.create({
        emailAddress: email.trim(),
        password,
        firstName: firstName || undefined,
        lastName: rest.length > 0 ? rest.join(' ') : undefined,
      });

      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setPendingVerification(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: unknown) {
      const e = err as { errors?: Array<{ longMessage?: string; message?: string }> };
      setError(
        e?.errors?.[0]?.longMessage ||
          e?.errors?.[0]?.message ||
          'Could not create account. Please check your details.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!isLoaded || !signUp) return;
    if (!code.trim()) {
      setError('Enter the verification code sent to your email.');
      return;
    }

    setError(null);
    setLoading(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const result = await signUp.attemptEmailAddressVerification({
        code: code.trim(),
      });

      if (result.status === 'complete' && result.createdSessionId) {
        await setActive({ session: result.createdSessionId });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        finishAuth();
      } else {
        setError('Verification incomplete. Please try requesting a new code.');
      }
    } catch (err: unknown) {
      const e = err as { errors?: Array<{ longMessage?: string; message?: string }> };
      setError(
        e?.errors?.[0]?.longMessage ||
          e?.errors?.[0]?.message ||
          'Invalid verification code.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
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
          `Google sign-up did not finish (result: ${authSessionResult?.type ?? 'unknown'}, signIn: ${ssoSignIn?.status ?? 'none'}, signUp: ${ssoSignUp?.status ?? 'none'}).\nRedirect URL: ${redirectUrl}`,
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
        `${rawMessage || 'Google sign-up was cancelled or unavailable.'}\nRedirect URL: ${redirectUrl}`,
      );
    } finally {
      setOauthLoading(false);
    }
  };

  if (pendingVerification) {
    return (
      <View className="gap-4">
        <View className="flex-row items-center gap-2 rounded-[14px] border border-teal/35 bg-teal/10 px-4 py-3">
          <CheckCircle2 size={18} color="#2DD4BF" />
          <Text className="flex-1 text-xs leading-5 text-teal">
            We sent a 6-digit verification code to{' '}
            <Text className="font-bold">{email}</Text>.
          </Text>
        </View>

        {error ? (
          <View className="rounded-[14px] border border-alert/40 bg-alert/10 px-4 py-3">
            <Text className="text-xs font-medium text-alert">{error}</Text>
          </View>
        ) : null}

        <View className="gap-1.5">
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
            Verification Code
          </Text>
          <View className="flex-row items-center rounded-[14px] border border-border bg-elevated px-3.5 min-h-[52px]">
            <KeyRound size={18} color="#94A3B8" />
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder="123456"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              maxLength={8}
              className="flex-1 ml-3 text-base tracking-widest font-semibold text-ink"
            />
          </View>
        </View>

        <Pressable
          onPress={handleVerifyCode}
          disabled={loading}
          style={{
            minHeight: 54,
            borderRadius: 999,
            backgroundColor: '#00C9B7',
            alignItems: 'center',
            justifyContent: 'center',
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
              Verify & Continue
            </Text>
          )}
        </Pressable>

        <Pressable
          onPress={() => setPendingVerification(false)}
          className="min-h-[40px] items-center justify-center"
        >
          <Text className="text-xs font-semibold text-muted">
            Use a different email
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="gap-4">
      {error ? (
        <View className="rounded-[14px] border border-alert/40 bg-alert/10 px-4 py-3">
          <Text className="text-xs font-medium leading-5 text-alert">{error}</Text>
        </View>
      ) : null}

      <View className="gap-1.5">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
          Full Name
        </Text>
        <View className="flex-row items-center rounded-[14px] border border-border bg-elevated px-3.5 min-h-[52px]">
          <User size={18} color="#94A3B8" />
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Alex Rivera"
            placeholderTextColor="#64748B"
            autoCapitalize="words"
            className="flex-1 ml-3 text-sm text-ink"
          />
        </View>
      </View>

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
            placeholder="At least 8 characters"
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
        onPress={handleSignUp}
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
            Create my free account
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
        onPress={handleGoogleSignUp}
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
            Sign up with Google
          </Text>
        )}
      </Pressable>
    </View>
  );
}

export default function SignUpScreen() {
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

            <Animated.View
              entering={FadeInDown.duration(400)}
              className="items-center mt-5 mb-6"
            >
              <NemoAvatar mood="happy" size={112} />
              <Text
                style={{ fontFamily: 'Nunito_800ExtraBold' }}
                className="text-[28px] tracking-tight text-ink mt-4"
              >
                Create your account
              </Text>
              <Text
                style={{ fontFamily: 'Nunito_600SemiBold' }}
                className="text-sm text-muted text-center mt-1"
              >
                No card. The full financial picture, budget, and Nemo are free.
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
                  Instant Preview
                </Text>
              </View>
              <Text
                style={{ fontFamily: 'Nunito_600SemiBold' }}
                className="text-xs leading-5 text-ink/75 mb-3"
              >
                Explore the pre-seeded workspace instantly — no signup needed.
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
                <ClerkSignUpForm />
              ) : (
                <View className="gap-3">
                  <View className="flex-row items-center gap-2">
                    <Info size={18} color="#FBBF24" />
                    <Text className="text-sm font-semibold text-gold">
                      Clerk Auth Not Configured
                    </Text>
                  </View>
                  <Text className="text-xs leading-5 text-muted">
                    Add{' '}
                    <Text className="font-semibold text-ink">
                      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
                    </Text>{' '}
                    in{' '}
                    <Text className="font-semibold text-ink">
                      apps/mobile/.env
                    </Text>{' '}
                    to enable real user sign-up and verification. For now, use{' '}
                    <Text className="font-semibold text-teal">
                      Try Instant Demo Mode
                    </Text>{' '}
                    above to explore everything right away!
                  </Text>
                </View>
              )}
            </Animated.View>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                router.replace('/(auth)/sign-in');
              }}
              className="mt-6 min-h-[44px] items-center justify-center"
            >
              <Text className="text-sm text-muted">
                Already have an account?{' '}
                <Text className="font-bold text-tealDeep">Sign in</Text>
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

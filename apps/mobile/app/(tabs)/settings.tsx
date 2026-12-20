import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth, useUser } from '@clerk/clerk-expo';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  Bell,
  ChevronRight,
  Cpu,
  FileText,
  Lock,
  LogOut,
  PiggyBank,
  Shield,
  Sparkles,
  Target,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react-native';
import type { NotificationPreferencesInput } from '@nemo/shared';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { api } from '@/lib/api';
import { isClerkConfigured } from '@/lib/auth';
import { formatCurrency } from '@/lib/formatters';
import {
  sendTestNotification,
  syncScheduledNotifications,
} from '@/lib/notifications';
import { MASCOT_OPTIONS, useAppStore } from '@/store/useAppStore';

const PROFILE_LINKS = [
  { label: 'Personal Info', subtitle: 'Name, age, employment', step: 0, icon: User, color: '#38BDF8' },
  { label: 'Income Sources', subtitle: 'Paycheck & side income', step: 1, icon: Wallet, color: '#00C9B7' },
  { label: 'Monthly Expenses', subtitle: 'Baseline category estimates', step: 2, icon: PiggyBank, color: '#FF829E' },
  { label: 'Savings & Debt', subtitle: 'Emergency fund & repayments', step: 3, icon: Shield, color: '#6A5200' },
  { label: 'Goals & Challenges', subtitle: 'Priorities for Nemo AI', step: 4, icon: Target, color: '#C084FC' },
  { label: 'Upload Bank Statement', subtitle: 'Parse PDF into Actual data', step: 5, icon: FileText, color: '#00C9B7' },
];

const NOTIFICATION_TOGGLES: Array<{
  key: 'budgetAlerts' | 'goalMilestones' | 'safeToSpendAlerts' | 'weeklyDigest';
  title: string;
  description: string;
}> = [
  {
    key: 'budgetAlerts',
    title: 'Monthly Budget Check-in',
    description: 'Remind me on the 1st to review category limits.',
  },
  {
    key: 'goalMilestones',
    title: 'Savings Goal Nudge',
    description: 'Weekly encouragement toward your savings targets.',
  },
  {
    key: 'safeToSpendAlerts',
    title: 'Spending Limit Alert',
    description: 'Alert when Safe-to-Spend gets tight or hits a limit.',
  },
  {
    key: 'weeklyDigest',
    title: 'Monthly Financial Summary',
    description: 'End-of-month recap prepared with Nemo insights.',
  },
];

function ClerkSignOutButton({ onSignedOut }: { onSignedOut: () => void }) {
  const { signOut } = useAuth();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);

  const handlePress = async () => {
    setLoading(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const store = useAppStore.getState();
      store.setClerkTokenGetter(null);
      store.signOutDemo();
      await queryClient.cancelQueries();
      queryClient.clear();
      await signOut();
    } finally {
      setLoading(false);
      onSignedOut();
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={loading}
      className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-[14px] border border-alert/40 bg-alert/10 active:opacity-80"
    >
      {loading ? (
        <ActivityIndicator color="#E11D48" />
      ) : (
        <>
          <LogOut size={18} color="#E11D48" />
          <Text className="text-sm font-bold text-alert font-nunitoBold">Sign Out</Text>
        </>
      )}
    </Pressable>
  );
}

function ClerkAccountEmail({ fallback }: { fallback: string }) {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  return (
    <Text className="text-xs text-muted mt-0.5 font-sans">
      {email || fallback}
    </Text>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const demoUser = useAppStore((s) => s.demoUser);
  const currency = useAppStore((s) => s.currency);
  const mascotTheme = useAppStore((s) => s.mascotTheme);
  const setMascotTheme = useAppStore((s) => s.setMascotTheme);
  const signOutDemo = useAppStore((s) => s.signOutDemo);

  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [clearingChats, setClearingChats] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['profile'],
    queryFn: () => api.getProfile(),
  });

  const prefsQuery = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: () => api.getNotificationPreferences(),
  });

  const conversationsQuery = useQuery({
    queryKey: ['conversations'],
    queryFn: () => api.getConversations(),
  });

  const [localPrefs, setLocalPrefs] = useState<NotificationPreferencesInput>({
    budgetAlerts: true,
    goalMilestones: true,
    safeToSpendAlerts: true,
    weeklyDigest: true,
  });

  useEffect(() => {
    if (prefsQuery.data) {
      setLocalPrefs({
        budgetAlerts: prefsQuery.data.budgetAlerts,
        goalMilestones: prefsQuery.data.goalMilestones,
        safeToSpendAlerts: prefsQuery.data.safeToSpendAlerts,
        weeklyDigest: prefsQuery.data.weeklyDigest,
      });
    }
  }, [prefsQuery.data]);

  const updatePrefsMutation = useMutation({
    mutationFn: (next: NotificationPreferencesInput) =>
      api.updateNotificationPreferences(next),
    onSuccess: (updated) => {
      queryClient.setQueryData(['notification-preferences'], updated);
      void syncScheduledNotifications(updated);
    },
    onError: (err: unknown) => {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not save preference.',
      );
    },
  });

  const handleTogglePref = (
    key: 'budgetAlerts' | 'goalMilestones' | 'safeToSpendAlerts' | 'weeklyDigest',
    value: boolean,
  ) => {
    void Haptics.selectionAsync();
    const next = { ...localPrefs, [key]: value };
    setLocalPrefs(next);
    updatePrefsMutation.mutate(next);
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const ok = await sendTestNotification(
        'Nemo Check-in',
        'Your notifications are live! Tap to chat with Nemo about your budget.',
        '/(tabs)/nemo',
      );
      if (ok) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(
          'Test Notification Sent',
          'You should see a Nemo notification appear in about 1 second.',
        );
      } else {
        Alert.alert(
          'Notifications Unavailable',
          'Local notifications require a physical iOS/Android device or simulator with notification permissions granted.',
        );
      }
    } finally {
      setSendingTest(false);
    }
  };

  const handleClearConversations = () => {
    const convs = conversationsQuery.data?.conversations ?? [];
    if (convs.length === 0) {
      Alert.alert('Nothing to Clear', 'You have no saved Nemo conversations yet.');
      return;
    }

    Alert.alert(
      'Clear Conversation History',
      `Delete all ${convs.length} saved Nemo conversation${convs.length === 1 ? '' : 's'}? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            setClearingChats(true);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            try {
              await Promise.all(
                convs.map((c) => api.deleteConversation(c.id)),
              );
              await queryClient.invalidateQueries({ queryKey: ['conversations'] });
              void Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Success,
              );
              Alert.alert('Cleared', 'All conversation history has been removed.');
            } catch (err: unknown) {
              Alert.alert(
                'Error',
                err instanceof Error
                  ? err.message
                  : 'Failed to clear conversations.',
              );
            } finally {
              setClearingChats(false);
            }
          },
        },
      ],
    );
  };

  const handleClerkSignedOut = () => {
    router.replace('/(auth)/sign-in');
  };

  const handleExitDemo = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const store = useAppStore.getState();
    store.setClerkTokenGetter(null);
    signOutDemo();
    void queryClient.cancelQueries().then(() => queryClient.clear());
    router.replace('/(auth)/sign-in');
  };

  const profile = profileQuery.data;
  const displayName =
    profile?.displayName || (isDemoMode ? demoUser?.name : null) || 'Friend';
  const emailLabel = isDemoMode
    ? demoUser?.email || 'demo@nemo.finance'
    : 'Signed-in account';
  const clerkEnabled = isClerkConfigured();
  const conversationCount = conversationsQuery.data?.conversations?.length ?? 0;

  return (
    <View className="flex-1 bg-obsidian">
      <SafeAreaView className="flex-1" edges={['top']}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 18 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Screen Title */}
          <Text className="text-[26px] font-bold tracking-tight text-ink px-1 font-nunitoBold">
            Settings
          </Text>

          {/* Profile Summary Card */}
          <Animated.View
            entering={FadeInDown.duration(350)}
            className="rounded-[20px] border border-border bg-card p-4"
          >
            <View className="flex-row items-center gap-3.5">
              <NemoAvatar mood="happy" size={60} />
              <View className="flex-1">
                <View className="flex-row items-center gap-2">
                  <Text className="text-lg font-bold text-ink font-nunitoBold" numberOfLines={1}>
                    {displayName}
                  </Text>
                  <View
                    style={{
                      backgroundColor: isDemoMode ? '#FFF9E6' : '#D9FAF2',
                      borderColor: isDemoMode
                        ? 'rgba(217, 164, 0, 0.35)'
                        : 'rgba(0, 201, 183, 0.35)',
                    }}
                    className="rounded-full border px-2 py-0.5"
                  >
                    <Text
                      style={{ color: isDemoMode ? '#6A5200' : '#00786C' }}
                      className="text-[10px] font-bold uppercase tracking-wider font-nunitoBold"
                    >
                      {isDemoMode ? 'DEMO' : 'SIGNED IN'}
                    </Text>
                  </View>
                </View>
                {!isDemoMode && clerkEnabled ? (
                  <ClerkAccountEmail fallback={emailLabel} />
                ) : (
                  <Text className="text-xs text-muted mt-0.5 font-sans">{emailLabel}</Text>
                )}
                {profile ? (
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-xs font-semibold text-teal mt-1.5 font-sans"
                  >
                    Income: {formatCurrency(profile.monthlyIncome, currency)}/mo
                    {'  •  '}
                    Savings: {formatCurrency(profile.currentSavings, currency)}
                  </Text>
                ) : null}
              </View>
            </View>
          </Animated.View>

          {/* Choose Your 3D Companion */}
          <Animated.View entering={FadeInDown.duration(400).delay(35)} className="gap-2.5">
            <Text className="text-xs font-bold uppercase tracking-wider text-muted px-1 font-nunitoBold">
              Your Companion
            </Text>
            <View className="rounded-[22px] border border-border bg-card p-3 flex-row flex-wrap gap-2.5">
              {MASCOT_OPTIONS.map((opt) => {
                const selected = mascotTheme === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setMascotTheme(opt.id);
                    }}
                    style={{
                      width: '48%',
                      backgroundColor: selected ? opt.bg : '#FFFCF8',
                      borderColor: selected ? opt.primary : '#E5DFD5',
                      borderWidth: selected ? 2 : 1,
                    }}
                    className="rounded-[18px] p-3 items-center gap-1.5 active:opacity-85"
                  >
                    <NemoAvatar
                      mood={selected ? 'celebrating' : 'happy'}
                      theme={opt.id}
                      size={46}
                      enable3D={false}
                      interactive={false}
                    />
                    <Text
                      style={{ color: selected ? opt.accentText : '#253238' }}
                      className="text-xs font-nunitoExtra"
                    >
                      {opt.name}
                    </Text>
                    <Text className="text-[10px] text-muted font-sans text-center">
                      {opt.tagline}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>

          {/* Edit Financial Profile */}
          <Animated.View entering={FadeInDown.duration(400).delay(50)} className="gap-2.5">
            <Text className="text-xs font-bold uppercase tracking-wider text-muted px-1 font-nunitoBold">
              Edit Financial Profile
            </Text>
            <View className="overflow-hidden rounded-[20px] border border-border bg-card">
              {PROFILE_LINKS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <Pressable
                    key={item.label}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      router.push(
                        `/(onboarding)?step=${item.step}&from=settings` as const,
                      );
                    }}
                    style={{
                      borderBottomWidth:
                        idx < PROFILE_LINKS.length - 1 ? 1 : 0,
                      borderBottomColor: '#E5DFD5',
                    }}
                    className="flex-row items-center gap-3.5 px-4 py-3.5 active:bg-elevated"
                  >
                    <View
                      style={{ backgroundColor: `${item.color}1F` }}
                      className="h-9 w-9 items-center justify-center rounded-xl"
                    >
                      <Icon size={18} color={item.color} />
                    </View>
                    <View className="flex-1">
                      <Text className="text-sm font-semibold text-ink font-sans">
                        {item.label}
                      </Text>
                      <Text className="text-[11px] text-muted font-sans">
                        {item.subtitle}
                      </Text>
                    </View>
                    <ChevronRight size={18} color="#64748B" />
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>

          {/* Notification Preferences */}
          <Animated.View entering={FadeInDown.duration(400).delay(100)} className="gap-2.5">
            <View className="flex-row items-center justify-between px-1">
              <Text className="text-xs font-bold uppercase tracking-wider text-muted font-nunitoBold">
                Notification Preferences
              </Text>
              <Bell size={14} color="#64748B" />
            </View>
            <View className="overflow-hidden rounded-[20px] border border-border bg-card">
              {NOTIFICATION_TOGGLES.map((item, idx) => (
                <View
                  key={item.key}
                  style={{
                    borderBottomWidth: 1,
                    borderBottomColor: '#E5DFD5',
                  }}
                  className="flex-row items-center justify-between gap-3 px-4 py-3.5"
                >
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-ink font-sans">
                      {item.title}
                    </Text>
                    <Text className="text-[11px] text-muted mt-0.5 font-sans">
                      {item.description}
                    </Text>
                  </View>
                  <Switch
                    value={Boolean(localPrefs[item.key])}
                    onValueChange={(v) => handleTogglePref(item.key, v)}
                    trackColor={{ false: '#E5DFD5', true: 'rgba(0, 201, 183,0.5)' }}
                    thumbColor={localPrefs[item.key] ? '#00C9B7' : '#64748B'}
                  />
                </View>
              ))}

              <Pressable
                onPress={handleSendTest}
                disabled={sendingTest}
                className="flex-row items-center justify-center gap-2 px-4 py-3.5 active:bg-elevated"
              >
                {sendingTest ? (
                  <ActivityIndicator size="small" color="#FF829E" />
                ) : (
                  <>
                    <Sparkles size={15} color="#FF829E" />
                    <Text className="text-xs font-bold text-coral font-nunitoBold">
                      Send Test Notification
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </Animated.View>

          {/* Conversation History & Privacy */}
          <Animated.View entering={FadeInDown.duration(400).delay(150)} className="gap-2.5">
            <Text className="text-xs font-bold uppercase tracking-wider text-muted px-1 font-nunitoBold">
              Data & Privacy
            </Text>
            <View className="overflow-hidden rounded-[20px] border border-border bg-card">
              <Pressable
                onPress={handleClearConversations}
                disabled={clearingChats}
                style={{ borderBottomWidth: 1, borderBottomColor: '#E5DFD5' }}
                className="flex-row items-center gap-3.5 px-4 py-3.5 active:bg-elevated"
              >
                <View className="h-9 w-9 items-center justify-center rounded-xl bg-alert/15">
                  <Trash2 size={17} color="#E11D48" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-ink font-sans">
                    Clear Conversation History
                  </Text>
                  <Text className="text-[11px] text-muted font-sans">
                    {conversationCount} saved thread
                    {conversationCount === 1 ? '' : 's'} with Nemo
                  </Text>
                </View>
                {clearingChats ? (
                  <ActivityIndicator size="small" color="#E11D48" />
                ) : (
                  <ChevronRight size={18} color="#64748B" />
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setPrivacyVisible(true);
                }}
                className="flex-row items-center gap-3.5 px-4 py-3.5 active:bg-elevated"
              >
                <View className="h-9 w-9 items-center justify-center rounded-xl bg-teal/15">
                  <Lock size={17} color="#00C9B7" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-ink font-sans">
                    Privacy & Data Transparency
                  </Text>
                  <Text className="text-[11px] text-muted font-sans">
                    How your data stays safe & private
                  </Text>
                </View>
                <ChevronRight size={18} color="#64748B" />
              </Pressable>
            </View>
          </Animated.View>

          {/* Sign Out / Exit Demo */}
          <Animated.View entering={FadeInDown.duration(400).delay(200)} className="pt-1">
            {isDemoMode || !clerkEnabled ? (
              <Pressable
                onPress={handleExitDemo}
                className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-[14px] border border-alert/40 bg-alert/10 active:opacity-80"
              >
                <LogOut size={18} color="#E11D48" />
                <Text className="text-sm font-bold text-alert font-nunitoBold">
                  {isDemoMode ? 'Exit Demo Mode' : 'Sign In'}
                </Text>
              </Pressable>
            ) : (
              <ClerkSignOutButton onSignedOut={handleClerkSignedOut} />
            )}

            <Text className="text-center text-[11px] text-muted mt-4 font-sans">
              Nemo v1.0.0
            </Text>
          </Animated.View>
        </ScrollView>
      </SafeAreaView>

      {/* Privacy & Data Transparency Modal */}
      <Modal
        visible={privacyVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPrivacyVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/70">
          <View className="rounded-t-[28px] border-t border-border bg-card p-6 pb-9 gap-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-ink font-nunitoBold">
                Privacy & Transparency
              </Text>
              <Pressable
                onPress={() => setPrivacyVisible(false)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full bg-elevated"
              >
                <X size={18} color="#64748B" />
              </Pressable>
            </View>

            <View className="rounded-[16px] border border-teal/30 bg-teal/10 p-3.5 gap-1">
              <View className="flex-row items-center gap-2">
                <Sparkles size={15} color="#00C9B7" />
                <Text className="text-xs font-bold uppercase tracking-wider text-teal font-nunitoBold">
                  Actual vs Estimated Numbers
                </Text>
              </View>
              <Text className="text-xs leading-5 text-ink/85 font-sans">
                Every figure shows a teal{' '}
                <Text className="font-bold text-teal font-nunitoBold">ACTUAL</Text> pill when
                backed by confirmed transactions or bank statements, and a gold{' '}
                <Text className="font-bold text-goldInk font-nunitoBold">ESTIMATE</Text> pill when
                projected from your onboarding inputs.
              </Text>
            </View>

            <View className="rounded-[16px] border border-border bg-elevated p-3.5 gap-1">
              <View className="flex-row items-center gap-2">
                <Cpu size={15} color="#FF829E" />
                <Text className="text-xs font-bold uppercase tracking-wider text-coral font-nunitoBold">
                  Smart Document & Voice Parsing
                </Text>
              </View>
              <Text className="text-xs leading-5 text-ink/85 font-sans">
                Your uploaded statements, receipt photos, and voice clips are
                processed securely just to fill in your details. All balances,
                budgets, and scores are calculated directly from your numbers.
              </Text>
            </View>

            <View className="rounded-[16px] border border-border bg-elevated p-3.5 gap-1">
              <View className="flex-row items-center gap-2">
                <Shield size={15} color="#6A5200" />
                <Text className="text-xs font-bold uppercase tracking-wider text-goldInk font-nunitoBold">
                  Account Security
                </Text>
              </View>
              <Text className="text-xs leading-5 text-ink/85 font-sans">
                Your sign-in session is encrypted on your device. Demo Mode uses
                sample data so you can explore freely before creating an account.
              </Text>
            </View>

            <Pressable
              onPress={() => setPrivacyVisible(false)}
              className="mt-1 min-h-[48px] items-center justify-center rounded-full bg-teal active:opacity-90"
              style={{
                shadowColor: '#00C9B7',
                shadowOffset: { width: 0, height: 5 },
                shadowOpacity: 0.34,
                shadowRadius: 10,
                elevation: 4,
              }}
            >
              <Text className="text-sm font-extrabold text-ink font-nunitoExtra">Got It</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

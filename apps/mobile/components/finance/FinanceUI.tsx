import React, { useEffect } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AlertCircle, RefreshCw, Sparkles } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';

export function SkeletonBlock({
  height,
  width = '100%',
  radius = 16,
  style,
}: {
  height: number;
  width?: number | `${number}%`;
  radius?: number;
  style?: ViewStyle;
}) {
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.4, { duration: 750, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          height,
          width,
          borderRadius: radius,
          backgroundColor: '#F7F4EE',
          borderWidth: 1,
          borderColor: '#E5DFD5',
        },
        animatedStyle,
        style,
      ]}
    />
  );
}

export function DashboardSkeleton() {
  return (
    <View className="flex-1 bg-obsidian px-4 pt-4 gap-4">
      <SkeletonBlock height={78} radius={20} />
      <SkeletonBlock height={178} radius={20} />
      <View className="flex-row gap-3">
        <SkeletonBlock height={98} width="48%" radius={20} />
        <SkeletonBlock height={98} width="48%" radius={20} />
      </View>
      <View className="flex-row gap-3">
        <SkeletonBlock height={98} width="48%" radius={20} />
        <SkeletonBlock height={98} width="48%" radius={20} />
      </View>
      <SkeletonBlock height={156} radius={20} />
      <SkeletonBlock height={240} radius={20} />
    </View>
  );
}

export function ListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <View className="gap-3">
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonBlock key={index} height={74} radius={18} />
      ))}
    </View>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  title = 'Could not load data',
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <View
      className="rounded-[20px] p-4 border flex-row items-start gap-3"
      style={{
        backgroundColor: 'rgba(248,113,113,0.09)',
        borderColor: 'rgba(248,113,113,0.32)',
      }}
    >
      <View
        className="w-9 h-9 rounded-full items-center justify-center"
        style={{ backgroundColor: 'rgba(248,113,113,0.16)' }}
      >
        <AlertCircle size={18} color="#E11D48" />
      </View>
      <View className="flex-1 gap-1">
        <Text className="text-ink font-semibold text-[15px] font-sans">{title}</Text>
        <Text className="text-muted text-xs leading-4 font-sans">{message}</Text>
        {onRetry ? (
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onRetry();
            }}
            className="mt-2 self-start flex-row items-center gap-1.5 px-3.5 py-2 rounded-full border"
            style={{
              backgroundColor: 'rgba(248,113,113,0.14)',
              borderColor: 'rgba(248,113,113,0.4)',
              minHeight: 36,
            }}
          >
            <RefreshCw size={13} color="#E11D48" />
            <Text className="text-alert text-xs font-semibold font-sans">Retry</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function EmptyStateCard({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View className="bg-card border border-border rounded-[20px] p-6 items-center gap-3">
      <View
        className="w-14 h-14 rounded-full items-center justify-center border"
        style={{
          backgroundColor: 'rgba(255, 130, 158,0.10)',
          borderColor: 'rgba(255, 130, 158,0.28)',
        }}
      >
        {icon}
      </View>
      <Text className="text-ink text-base font-semibold text-center font-sans">{title}</Text>
      <Text className="text-muted text-sm text-center leading-5 font-sans">{description}</Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onAction();
          }}
          className="mt-1 bg-teal rounded-full px-5 py-3 items-center justify-center"
          style={{
            minHeight: 44,
            shadowColor: '#00C9B7',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.32,
            shadowRadius: 10,
            elevation: 4,
          }}
        >
          <Text className="text-ink font-bold text-sm font-nunitoBold">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function CelebrationToast({
  message,
  visible,
  onDismiss,
}: {
  message: string | null;
  visible: boolean;
  onDismiss: () => void;
}) {
  if (!visible || !message) return null;

  return (
    <Pressable
      onPress={onDismiss}
      className="absolute left-4 right-4 bottom-24 rounded-2xl px-4 py-3.5 border flex-row items-center gap-3 z-50"
      style={{
        backgroundColor: '#0F1E2E',
        borderColor: 'rgba(0, 201, 183,0.55)',
        shadowColor: '#00C9B7',
        shadowOpacity: 0.28,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 10,
      }}
    >
      <View
        className="w-9 h-9 rounded-full items-center justify-center"
        style={{ backgroundColor: 'rgba(0, 201, 183,0.18)' }}
      >
        <Sparkles size={18} color="#00C9B7" />
      </View>
      <Text className="flex-1 text-ink text-sm font-semibold leading-5 font-sans">
        {message}
      </Text>
    </Pressable>
  );
}

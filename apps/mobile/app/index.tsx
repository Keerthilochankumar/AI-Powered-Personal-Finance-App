import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import {
  ArrowRight,
  FileSpreadsheet,
  PieChart,
  Sparkles,
  Sprout,
} from 'lucide-react-native';
import type { NemoMood } from '@nemo/shared';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface SlideItem {
  id: string;
  title: string;
  subtitle: string;
  mood: NemoMood;
  greetingBadge: string;
  tags: Array<{ label: string; bg: string; text: string }>;
  icon: 'wallet' | 'statement' | 'sparkles';
}

const SLIDES: SlideItem[] = [
  {
    id: 'discover',
    title: 'Understand your money. Ask anything. Master every paycheck.',
    subtitle: 'Calm money tools with a friendly companion.',
    mood: 'waving',
    greetingBadge: "Hi, I'm Nemo",
    tags: [
      { label: 'Free money tools', bg: '#D9FAF2', text: '#00786C' },
      { label: 'Plain-language answers', bg: '#F3EFFF', text: '#37245B' },
      { label: 'Voice & PDF smart', bg: '#FFF9E6', text: '#6A5200' },
    ],
    icon: 'sparkles',
  },
  {
    id: 'paycheck',
    title: 'See what you can safely spend today.',
    subtitle: 'Track bills, split your paycheck, and stay on budget.',
    mood: 'happy',
    greetingBadge: 'Tap or drag me!',
    tags: [
      { label: 'Safe-to-Spend', bg: '#D9FAF2', text: '#00786C' },
      { label: '50/30/20 Split', bg: '#FFF9E6', text: '#6A5200' },
      { label: 'Health Score', bg: '#F3EFFF', text: '#37245B' },
    ],
    icon: 'wallet',
  },
  {
    id: 'statements',
    title: 'Drop a PDF or snap any receipt.',
    subtitle: 'Auto-fills your transactions in seconds.',
    mood: 'thinking',
    greetingBadge: 'Super fast!',
    tags: [
      { label: 'PDF Extraction', bg: '#FFF9E6', text: '#6A5200' },
      { label: 'Receipt Scanner', bg: '#FFF0F3', text: '#9F1239' },
      { label: 'Voice Onboarding', bg: '#D9FAF2', text: '#00786C' },
    ],
    icon: 'statement',
  },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setDemoMode = useAppStore((s) => s.setDemoMode);
  const flatListRef = useRef<FlatList<SlideItem>>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    if (idx !== activeIndex && idx >= 0 && idx < SLIDES.length) {
      setActiveIndex(idx);
      void Haptics.selectionAsync();
    }
  };

  const handleGetStarted = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/(auth)/sign-up');
  };

  const handleSignIn = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(auth)/sign-in');
  };

  const handleTryDemo = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setDemoMode(true);
    void queryClient.prefetchQuery({
      queryKey: ['dashboard'],
      queryFn: () => api.getDashboard(),
      staleTime: 60_000,
    });
    router.replace('/(tabs)');
  };

  const handleContinue = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (activeIndex < SLIDES.length - 1) {
      const next = activeIndex + 1;
      flatListRef.current?.scrollToIndex({ index: next, animated: true });
      setActiveIndex(next);
    } else {
      handleGetStarted();
    }
  };

  return (
    <View className="flex-1 bg-paper">
      {/* Subtle Kip mint-lavender warm atmospheric backdrop */}
      <LinearGradient
        colors={['#E6FAF7', '#FFFCF8', '#FFFCF8']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.8, y: 0.52 }}
        style={StyleSheet.absoluteFill}
      />

      <SafeAreaView className="flex-1">
        {/* Kip-style Brand Header */}
        <Animated.View
          entering={FadeInDown.duration(400)}
          className="flex-row items-center justify-between px-6 pt-3 pb-2"
        >
          <View className="flex-row items-center gap-2.5">
            <View style={styles.brandMark}>
              <Sprout size={20} color="#253238" strokeWidth={2.3} />
            </View>
            <Text style={styles.brandTitle}>Nemo</Text>
          </View>

          <Pressable
            onPress={handleTryDemo}
            hitSlop={10}
            style={styles.demoChip}
            className="active:opacity-75"
          >
            <Text style={styles.demoChipText}>Try Demo</Text>
          </Pressable>
        </Animated.View>

        {/* Swipeable Hero Slides */}
        <FlatList
          ref={flatListRef}
          data={SLIDES}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          onMomentumScrollEnd={handleScrollEnd}
          getItemLayout={(_, index) => ({
            length: SCREEN_WIDTH,
            offset: SCREEN_WIDTH * index,
            index,
          })}
          renderItem={({ item, index }) => (
            <View style={{ width: SCREEN_WIDTH }} className="flex-1 justify-center px-6">
              {/* Hero Real-Time 3D Nemo */}
              <View className="items-center mb-7">
                <View style={styles.heroWrap}>
                  <NemoAvatar
                    mood={item.mood}
                    size={196}
                    enable3D={index === activeIndex}
                    interactive
                  />
                  {/* Floating Kip-style speech badge */}
                  <View style={styles.speechBadge}>
                    <Text style={styles.speechBadgeText}>
                      {item.greetingBadge}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Bold Nunito Headline */}
              <Text style={styles.headline}>{item.title}</Text>

              <Text style={styles.subtitle}>{item.subtitle}</Text>

              {/* 3 Pastel Feature Pill Tags */}
              <View className="flex-row flex-wrap gap-2 mt-5">
                {item.tags.map((tag) => (
                  <View
                    key={tag.label}
                    style={[styles.tagPill, { backgroundColor: tag.bg }]}
                  >
                    <Text style={[styles.tagText, { color: tag.text }]}>
                      {tag.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        />

        {/* Sticky Bottom Dock */}
        <Animated.View
          entering={FadeInUp.duration(420).delay(80)}
          style={styles.dock}
        >
          {/* Minimal Pill Dots */}
          <View className="flex-row items-center justify-center gap-2 mb-5">
            {SLIDES.map((s, idx) => {
              const isActive = idx === activeIndex;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    flatListRef.current?.scrollToIndex({
                      index: idx,
                      animated: true,
                    });
                    setActiveIndex(idx);
                  }}
                  hitSlop={8}
                  style={{
                    width: isActive ? 26 : 8,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: isActive ? '#00C9B7' : '#E5DFD5',
                  }}
                />
              );
            })}
          </View>

          {/* Kip Signature Glowing Turquoise Pill Button */}
          <Pressable
            onPress={handleContinue}
            style={styles.primaryBtn}
            className="active:opacity-90"
          >
            <Text style={styles.primaryBtnText}>
              {activeIndex < SLIDES.length - 1 ? 'Continue' : 'Get started'}
            </Text>
            <ArrowRight size={20} color="#253238" strokeWidth={2.5} />
          </Pressable>

          <Pressable
            onPress={handleSignIn}
            className="min-h-[44px] items-center justify-center mt-2 active:opacity-70"
          >
            <Text style={styles.secondaryLink}>I already use Nemo</Text>
          </Pressable>
        </Animated.View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#00C9B7',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00C9B7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  brandTitle: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 20,
    color: '#253238',
    letterSpacing: -0.4,
  },
  demoChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#D9FAF2',
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.35)',
  },
  demoChipText: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 12,
    color: '#00786C',
  },
  heroWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechBadge: {
    position: 'absolute',
    bottom: 6,
    right: -6,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(0, 201, 183, 0.35)',
    shadowColor: '#253238',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  speechBadgeText: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 13,
    color: '#253238',
  },
  headline: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: -0.9,
    color: '#253238',
  },
  subtitle: {
    fontFamily: 'Nunito_600SemiBold',
    fontSize: 15,
    lineHeight: 22,
    color: 'rgba(37, 50, 56, 0.65)',
    marginTop: 10,
  },
  tagPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tagText: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 12,
  },
  dock: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 14,
  },
  primaryBtn: {
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: '#00C9B7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#00C9B7',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.42,
    shadowRadius: 16,
    elevation: 8,
  },
  primaryBtnText: {
    fontFamily: 'Nunito_800ExtraBold',
    fontSize: 17,
    color: '#253238',
  },
  secondaryLink: {
    fontFamily: 'Nunito_700Bold',
    fontSize: 14,
    color: 'rgba(37, 50, 56, 0.58)',
  },
});

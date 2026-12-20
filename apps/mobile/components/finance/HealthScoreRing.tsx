import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle as SvgCircle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
} from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  ChevronRight,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
  Scale,
} from 'lucide-react-native';
import type { HealthScoreBreakdown } from '@nemo/shared';
import { DataBadge } from './DataBadge';

const AnimatedCircle = Animated.createAnimatedComponent(SvgCircle);

interface HealthScoreRingProps {
  healthScore: HealthScoreBreakdown;
  onAskNemo?: (prompt: string) => void;
}

const STATUS_META = {
  excellent: { label: 'Excellent', color: '#00786C', bg: '#D9FAF2' },
  good: { label: 'Good', color: '#0369A1', bg: '#E0F2FE' },
  fair: { label: 'Fair', color: '#6A5200', bg: '#FFF9E6' },
  needs_attention: {
    label: 'Needs Focus',
    color: '#E11D48',
    bg: '#FFF0F3',
  },
} as const;

const SUB_SCORE_TIPS: Record<
  'savingsRate' | 'budgetAdherence' | 'debtRatio' | 'emergencyRunway',
  string
> = {
  savingsRate:
    'Aim to save at least 20% of monthly income. Automating transfers right after payday makes consistency effortless.',
  budgetAdherence:
    'Stay under limit across all categories. Rebalance tight limits using the Paycheck Splitter if spending patterns shifted.',
  debtRatio:
    'Keeping monthly debt payments under 15% of income unlocks flexibility and protects your safe-to-spend buffer.',
  emergencyRunway:
    'Build toward 3–6 months of core living expenses in liquid savings for strong protection against surprises.',
};

function getScoreColors(score: number): [string, string] {
  if (score >= 80) return ['#00C9B7', '#38BDF8'];
  if (score >= 60) return ['#D9A400', '#00C9B7'];
  return ['#FF829E', '#E11D48'];
}

export function HealthScoreRing({ healthScore, onAskNemo }: HealthScoreRingProps) {
  const [modalVisible, setModalVisible] = useState(false);

  const size = 96;
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const progress = useSharedValue(0);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(100, healthScore.overall));
    progress.value = withTiming(clamped / 100, {
      duration: 900,
      easing: Easing.out(Easing.cubic),
    });
  }, [healthScore.overall, progress]);

  const animatedCircleProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));

  const [colorStart, colorEnd] = getScoreColors(healthScore.overall);

  const subScores = [
    {
      key: 'savingsRate' as const,
      data: healthScore.savingsRate,
      weight: '30% weight',
      icon: <TrendingUp size={16} color="#00C9B7" />,
    },
    {
      key: 'budgetAdherence' as const,
      data: healthScore.budgetAdherence,
      weight: '25% weight',
      icon: <Wallet size={16} color="#38BDF8" />,
    },
    {
      key: 'debtRatio' as const,
      data: healthScore.debtRatio,
      weight: '20% weight',
      icon: <Scale size={16} color="#6A5200" />,
    },
    {
      key: 'emergencyRunway' as const,
      data: healthScore.emergencyRunway,
      weight: '25% weight',
      icon: <ShieldCheck size={16} color="#FF829E" />,
    },
  ];

  const handleOpen = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setModalVisible(true);
  };

  return (
    <>
      <Pressable
        onPress={handleOpen}
        className="bg-card border border-border rounded-[20px] p-4 flex-row items-center gap-4"
        style={{ minHeight: 124 }}
      >
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <Defs>
              <SvgLinearGradient id="healthRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={colorStart} />
                <Stop offset="100%" stopColor={colorEnd} />
              </SvgLinearGradient>
            </Defs>
            <SvgCircle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke="#E5DFD5"
              strokeWidth={strokeWidth}
              fill="none"
            />
            <AnimatedCircle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke="url(#healthRingGrad)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={`${circumference} ${circumference}`}
              animatedProps={animatedCircleProps}
              fill="none"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          </Svg>
          <View
            style={{
              position: 'absolute',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              className="text-ink font-extrabold text-[24px] leading-7 font-nunitoExtra"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {healthScore.overall}
            </Text>
            <Text
              className="text-[10px] font-bold uppercase tracking-wider font-nunitoBold"
              style={{ color: colorStart }}
            >
              Grade {healthScore.grade}
            </Text>
          </View>
        </View>

        <View className="flex-1 gap-2">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-ink font-bold text-[16px] font-nunitoBold">Financial Health</Text>
            <DataBadge source={healthScore.dataSource} compact />
          </View>

          <View className="flex-row flex-wrap gap-1.5">
            {subScores.map((item) => {
              const meta = STATUS_META[item.data.status];
              return (
                <View
                  key={item.key}
                  className="rounded-full px-2.5 py-1 flex-row items-center gap-1"
                  style={{ backgroundColor: '#F7F4EE' }}
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 9999,
                      backgroundColor: meta.color,
                    }}
                  />
                  <Text
                    className="text-muted text-[11px] font-medium font-nunitoMedium"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {item.data.label.split(' ')[0]} {item.data.score}
                  </Text>
                </View>
              );
            })}
          </View>

          <View className="flex-row items-center gap-1 pt-0.5">
            <Text className="text-teal text-xs font-semibold font-sans">
              Tap for 4-pillar breakdown & tips
            </Text>
            <ChevronRight size={14} color="#00C9B7" />
          </View>
        </View>
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/70">
          <Pressable
            className="flex-1"
            onPress={() => setModalVisible(false)}
          />
          <View
            className="bg-card border-t border-border rounded-t-[28px] px-5 pt-4 pb-8 max-h-[85%]"
          >
            <View className="w-10 h-1 bg-border rounded-full self-center mb-4" />
            <View className="flex-row items-center justify-between mb-4">
              <View className="flex-row items-center gap-2.5">
                <Text className="text-ink text-xl font-bold font-nunitoBold">
                  Health Score Breakdown
                </Text>
                <DataBadge source={healthScore.dataSource} compact />
              </View>
              <Pressable
                onPress={() => setModalVisible(false)}
                className="w-10 h-10 rounded-full bg-elevated items-center justify-center border border-border"
                accessibilityLabel="Close breakdown"
              >
                <X size={18} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} className="gap-3">
              <View className="bg-elevated border border-border rounded-2xl p-4 flex-row items-center justify-between mb-3">
                <View className="gap-1">
                  <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                    Overall Score
                  </Text>
                  <Text
                    className="text-ink text-3xl font-extrabold font-nunitoExtra"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {healthScore.overall}
                    <Text className="text-muted text-lg font-semibold font-sans"> / 100</Text>
                  </Text>
                </View>
                <View
                  className="rounded-2xl px-4 py-2.5 items-center border"
                  style={{
                    backgroundColor: 'rgba(0, 201, 183,0.12)',
                    borderColor: 'rgba(0, 201, 183,0.35)',
                  }}
                >
                  <Text className="text-muted text-[10px] font-bold uppercase tracking-wider font-nunitoBold">
                    Grade
                  </Text>
                  <Text
                    className="text-2xl font-extrabold font-nunitoExtra"
                    style={{ color: colorStart }}
                  >
                    {healthScore.grade}
                  </Text>
                </View>
              </View>

              <View className="gap-3 mb-4">
                {subScores.map((item) => {
                  const status = STATUS_META[item.data.status];
                  return (
                    <View
                      key={item.key}
                      className="bg-elevated border border-border rounded-2xl p-4 gap-2.5"
                    >
                      <View className="flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-2 flex-1">
                          <View className="w-8 h-8 rounded-full bg-card border border-border items-center justify-center">
                            {item.icon}
                          </View>
                          <View className="flex-1">
                            <Text className="text-ink font-semibold text-[15px] font-sans">
                              {item.data.label}
                            </Text>
                            <Text className="text-muted text-[11px] font-sans">
                              {item.weight} · {item.data.valueLabel}
                            </Text>
                          </View>
                        </View>
                        <View className="items-end gap-1">
                          <Text
                            className="text-ink font-bold text-lg font-nunitoBold"
                            style={{ fontVariant: ['tabular-nums'] }}
                          >
                            {item.data.score}
                          </Text>
                          <DataBadge source={item.data.dataSource} compact />
                        </View>
                      </View>

                      <View className="h-2 rounded-full bg-card overflow-hidden">
                        <View
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, Math.min(100, item.data.score))}%`,
                            backgroundColor: status.color,
                          }}
                        />
                      </View>

                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="text-muted text-xs leading-4 flex-1 font-sans">
                          {SUB_SCORE_TIPS[item.key]}
                        </Text>
                        <View
                          className="rounded-full px-2.5 py-1"
                          style={{ backgroundColor: status.bg }}
                        >
                          <Text
                            className="text-[10px] font-bold uppercase font-nunitoBold"
                            style={{ color: status.color }}
                          >
                            {status.label}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>

              {onAskNemo ? (
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setModalVisible(false);
                    onAskNemo(
                      `My Financial Health Score is ${healthScore.overall}/100 (${healthScore.grade}). How can I improve my weakest pillar?`,
                    );
                  }}
                  className="bg-teal rounded-full py-3.5 px-4 flex-row items-center justify-center gap-2 mb-2"
                  style={{
                    minHeight: 48,
                    shadowColor: '#00C9B7',
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.35,
                    shadowRadius: 12,
                    elevation: 5,
                  }}
                >
                  <Sparkles size={16} color="#253238" />
                  <Text className="text-ink font-bold text-[15px] font-nunitoBold">
                    Ask Nemo How to Improve
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

export default HealthScoreRing;

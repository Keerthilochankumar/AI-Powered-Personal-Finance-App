import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Calendar, Plus, ShieldAlert, Sparkles } from 'lucide-react-native';
import type { SafeToSpend } from '@nemo/shared';
import { formatCurrency } from '@/lib/formatters';
import { DataBadge } from './DataBadge';

export interface SafeToSpendCardProps {
  safeToSpend: SafeToSpend;
  monthlyIncome: number;
  monthlyExpenses: number;
  budgetLimitTotal?: number;
  budgetSpentTotal?: number;
  currency?: string;
  onQuickAdd?: () => void;
  onAskNemo?: () => void;
}

export function SafeToSpendCard({
  safeToSpend,
  monthlyIncome,
  monthlyExpenses,
  budgetLimitTotal = 0,
  budgetSpentTotal = 0,
  currency = 'USD',
  onQuickAdd,
  onAskNemo,
}: SafeToSpendCardProps) {
  const isNegative = safeToSpend.dailyAllowance < 0;
  const isTight =
    !isNegative &&
    monthlyIncome > 0 &&
    safeToSpend.amount < monthlyIncome * 0.12;

  const accentColor = isNegative
    ? '#E11D48'
    : isTight
      ? '#6A5200'
      : '#00786C';

  const gradientColors: [string, string, string] = isNegative
    ? ['#FFF0F3', '#FFFFFF', '#FFE4EA']
    : isTight
      ? ['#FFF9E6', '#FFFFFF', '#FFF4CC']
      : ['#D9FAF2', '#E6FAF7', '#FFFFFF'];

  const barDenom = budgetLimitTotal > 0 ? budgetLimitTotal : Math.max(monthlyIncome, 1);
  const barSpent = budgetLimitTotal > 0 ? budgetSpentTotal : monthlyExpenses;
  const usedRatio = Math.min(1, Math.max(0, barSpent / barDenom));
  const usedPct = Math.round(usedRatio * 100);

  const barColor =
    usedRatio >= 1 ? '#E11D48' : usedRatio >= 0.75 ? '#D9A400' : '#00C9B7';

  return (
    <LinearGradient
      colors={gradientColors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        borderRadius: 22,
        borderWidth: 1,
        borderColor: isNegative
          ? 'rgba(248,113,113,0.35)'
          : isTight
            ? 'rgba(255, 217, 102,0.3)'
            : 'rgba(0, 201, 183,0.28)',
        padding: 20,
        overflow: 'hidden',
      }}
    >
      {/* Subtle coral/teal corner glow orb */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: -36,
          top: -36,
          width: 140,
          height: 140,
          borderRadius: 9999,
          backgroundColor: isNegative
            ? 'rgba(248,113,113,0.14)'
            : 'rgba(255, 130, 158,0.14)',
        }}
      />

      <View className="flex-row items-center justify-between gap-2 mb-3">
        <View className="flex-row items-center gap-2">
          <View
            className="w-7 h-7 rounded-full items-center justify-center"
            style={{ backgroundColor: 'rgba(255, 130, 158,0.16)' }}
          >
            {isNegative ? (
              <ShieldAlert size={15} color="#E11D48" />
            ) : (
              <Sparkles size={15} color="#FF829E" />
            )}
          </View>
          <Text className="text-muted text-xs font-bold uppercase tracking-wider font-nunitoBold">
            Safe to Spend Today
          </Text>
        </View>
        <DataBadge source={safeToSpend.dataSource} compact />
      </View>

      <View className="flex-row items-baseline justify-between flex-wrap gap-2 mb-1">
        <Text
          className="text-ink font-extrabold text-[36px] leading-[42px] font-nunitoExtra"
          style={{
            fontVariant: ['tabular-nums'],
            color: isNegative ? '#E11D48' : '#253238',
          }}
        >
          {formatCurrency(safeToSpend.dailyAllowance, currency)}
          <Text className="text-muted text-base font-semibold font-sans"> / day</Text>
        </Text>
      </View>

      <View className="flex-row items-center flex-wrap gap-2 mb-4">
        <View
          className="flex-row items-center gap-1.5 rounded-full px-2.5 py-1 border border-border"
          style={{ backgroundColor: 'rgba(255, 252, 248,0.55)' }}
        >
          <Calendar size={12} color={accentColor} />
          <Text
            className="text-ink text-xs font-semibold font-sans"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {safeToSpend.daysRemainingInMonth}{' '}
            {safeToSpend.daysRemainingInMonth === 1 ? 'day' : 'days'} left
          </Text>
        </View>
        <Text
          className="text-muted text-xs font-sans"
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {formatCurrency(safeToSpend.amount, currency)} remaining buffer
        </Text>
      </View>

      {/* Remaining Budget Progress Bar */}
      <View className="gap-1.5 mb-4">
        <View className="flex-row items-center justify-between">
          <Text className="text-muted text-xs font-sans">
            {budgetLimitTotal > 0 ? 'Monthly budget used' : 'Income spent'}
          </Text>
          <Text
            className="text-ink text-xs font-bold font-nunitoBold"
            style={{ fontVariant: ['tabular-nums'], color: barColor }}
          >
            {formatCurrency(barSpent, currency)} / {formatCurrency(barDenom, currency)} ({usedPct}%)
          </Text>
        </View>
        <View
          className="h-2.5 rounded-full overflow-hidden"
          style={{ backgroundColor: 'rgba(37, 50, 56, 0.09)' }}
        >
          <View
            className="h-full rounded-full"
            style={{
              width: `${Math.max(2, usedPct > 100 ? 100 : usedPct)}%`,
              backgroundColor: barColor,
            }}
          />
        </View>
      </View>

      {/* Footer row */}
      <View className="flex-row items-center justify-between gap-2 pt-2 border-t border-border/70">
        <View className="gap-0.5 flex-1">
          <Text className="text-muted text-[11px] font-sans">Projected EOM Balance</Text>
          <Text
            className="text-ink font-bold text-[15px] font-nunitoBold"
            style={{
              fontVariant: ['tabular-nums'],
              color:
                safeToSpend.projectedEndOfMonthBalance < 0
                  ? '#E11D48'
                  : '#00786C',
            }}
          >
            {formatCurrency(safeToSpend.projectedEndOfMonthBalance, currency)}
          </Text>
        </View>

        <View className="flex-row items-center gap-2">
          {onAskNemo ? (
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onAskNemo();
              }}
              className="rounded-[12px] px-3 py-2 border border-border flex-row items-center gap-1.5"
              style={{
                backgroundColor: 'rgba(247, 244, 238,0.9)',
                minHeight: 40,
              }}
            >
              <Text className="text-ink text-xs font-semibold font-sans">Ask Nemo</Text>
            </Pressable>
          ) : null}
          {onQuickAdd ? (
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onQuickAdd();
              }}
              className="bg-teal rounded-full px-4 py-2 flex-row items-center gap-1"
              style={{
                minHeight: 40,
                shadowColor: '#00C9B7',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.35,
                shadowRadius: 8,
                elevation: 4,
              }}
            >
              <Plus size={15} color="#253238" strokeWidth={2.8} />
              <Text className="text-ink text-xs font-extrabold font-nunitoExtra">Log</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </LinearGradient>
  );
}

export default SafeToSpendCard;

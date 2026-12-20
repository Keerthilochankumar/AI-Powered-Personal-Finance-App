import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CheckCircle2, Flame, Scissors, Sparkles } from 'lucide-react-native';
import { getCategoryMeta, type SubscriptionItem } from '@nemo/shared';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import { DataBadge } from './DataBadge';
import { CategoryIcon } from './CategoryIcon';

export interface SubscriptionDetectorCardProps {
  subscriptions: SubscriptionItem[];
  currency?: string;
  onAskNemo?: (prompt: string) => void;
}

export function SubscriptionDetectorCard({
  subscriptions,
  currency = 'USD',
  onAskNemo,
}: SubscriptionDetectorCardProps) {
  const [markedKeys, setMarkedKeys] = useState<Record<string, boolean>>({});

  const totals = useMemo(() => {
    const annual = subscriptions.reduce((sum, s) => sum + s.annualizedCost, 0);
    const monthly = annual / 12;
    const savedAnnual = subscriptions.reduce((sum, s) => {
      const key = `${s.merchant}-${s.frequency}`;
      return markedKeys[key] ? sum + s.annualizedCost : sum;
    }, 0);
    const markedCount = subscriptions.filter(
      (s) => markedKeys[`${s.merchant}-${s.frequency}`],
    ).length;
    const allActual =
      subscriptions.length > 0 &&
      subscriptions.every((s) => s.dataSource === 'actual');

    return { annual, monthly, savedAnnual, markedCount, allActual };
  }, [subscriptions, markedKeys]);

  const toggleMark = (key: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setMarkedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  if (subscriptions.length === 0) {
    return (
      <View className="bg-card border border-border rounded-[20px] p-5 gap-2 items-center">
        <View className="w-11 h-11 rounded-full bg-elevated border border-border items-center justify-center">
          <Scissors size={18} color="#00C9B7" />
        </View>
        <Text className="text-ink font-bold text-[15px] font-nunitoBold">
          No Subscription Vampires Detected
        </Text>
        <Text className="text-muted text-xs text-center leading-4 font-sans">
          Mark recurring expenses or upload a bank statement so Nemo can spot repeated charges.
        </Text>
      </View>
    );
  }

  return (
    <View className="bg-card border border-border rounded-[20px] p-4 gap-3.5">
      {/* Header */}
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-row items-center gap-2.5 flex-1">
          <View
            className="w-10 h-10 rounded-2xl items-center justify-center border"
            style={{
              backgroundColor: 'rgba(255, 130, 158,0.12)',
              borderColor: 'rgba(255, 130, 158,0.3)',
            }}
          >
            <Flame size={19} color="#FF829E" />
          </View>
          <View className="flex-1">
            <Text className="text-ink font-bold text-[16px] font-nunitoBold">
              Subscription Vampire Detector
            </Text>
            <Text className="text-muted text-xs font-sans">
              {subscriptions.length} recurring{' '}
              {subscriptions.length === 1 ? 'charge' : 'charges'} spotted
            </Text>
          </View>
        </View>
        <DataBadge source={totals.allActual ? 'actual' : 'estimated'} compact />
      </View>

      {/* Burn summary */}
      <View className="flex-row gap-2.5">
        <View className="flex-1 bg-elevated border border-border rounded-2xl p-3 gap-1">
          <Text className="text-muted text-[11px] font-semibold uppercase tracking-wider font-sans">
            Monthly Burn
          </Text>
          <Text
            className="text-ink font-extrabold text-lg font-nunitoExtra"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {formatCurrency(totals.monthly, currency)}
          </Text>
        </View>
        <View className="flex-1 bg-elevated border border-border rounded-2xl p-3 gap-1">
          <Text className="text-muted text-[11px] font-semibold uppercase tracking-wider font-sans">
            Annual Burn
          </Text>
          <Text
            className="text-coral font-extrabold text-lg font-nunitoExtra"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {formatCurrency(totals.annual, currency)}
          </Text>
        </View>
      </View>

      {/* Potential savings banner when toggled */}
      {totals.markedCount > 0 ? (
        <View
          className="rounded-2xl p-3.5 border flex-row items-center justify-between gap-2"
          style={{
            backgroundColor: 'rgba(0, 201, 183,0.12)',
            borderColor: 'rgba(0, 201, 183,0.4)',
          }}
        >
          <View className="flex-row items-center gap-2.5 flex-1">
            <Sparkles size={18} color="#00C9B7" />
            <View className="flex-1">
              <Text className="text-teal text-xs font-bold uppercase tracking-wider font-nunitoBold">
                Potential Annual Savings
              </Text>
              <Text className="text-ink text-xs font-sans">
                Canceling {totals.markedCount}{' '}
                {totals.markedCount === 1 ? 'subscription' : 'subscriptions'} saves:
              </Text>
            </View>
          </View>
          <Text
            className="text-teal font-extrabold text-lg font-nunitoExtra"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {formatCurrency(totals.savedAnnual, currency)}/yr
          </Text>
        </View>
      ) : null}

      {/* Subscription list */}
      <View className="gap-2">
        {subscriptions.map((sub) => {
          const key = `${sub.merchant}-${sub.frequency}`;
          const marked = Boolean(markedKeys[key]);
          const meta = getCategoryMeta(sub.category, 'expense');
          return (
            <View
              key={key}
              className="rounded-2xl p-3 border flex-row items-center gap-3"
              style={{
                backgroundColor: marked
                  ? 'rgba(248,113,113,0.08)'
                  : '#F7F4EE',
                borderColor: marked
                  ? 'rgba(248,113,113,0.35)'
                  : '#E5DFD5',
              }}
            >
              <View
                className="w-10 h-10 rounded-full items-center justify-center"
                style={{ backgroundColor: `${meta.color}20` }}
              >
                <CategoryIcon name={meta.icon} size={18} color={meta.color} />
              </View>

              <View className="flex-1 gap-0.5">
                <View className="flex-row items-center gap-1.5">
                  <Text
                    className="text-ink text-[14px] font-bold font-nunitoBold"
                    style={
                      marked
                        ? { textDecorationLine: 'line-through', color: '#64748B' }
                        : undefined
                    }
                    numberOfLines={1}
                  >
                    {sub.merchant}
                  </Text>
                  <DataBadge source={sub.dataSource} dotOnly />
                </View>
                <Text className="text-muted text-[11px] font-sans">
                  {sub.frequency.charAt(0).toUpperCase() + sub.frequency.slice(1)} · Next{' '}
                  {formatShortDate(sub.nextEstimatedDate)}
                </Text>
                <Text
                  className="text-muted text-[11px] font-sans"
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {formatCurrency(sub.averageAmount, currency)}/charge ·{' '}
                  <Text className="text-coral font-semibold font-sans">
                    {formatCurrency(sub.annualizedCost, currency)}/yr
                  </Text>
                </Text>
              </View>

              <Pressable
                onPress={() => toggleMark(key)}
                className="rounded-full px-3 py-2 border flex-row items-center gap-1"
                style={{
                  backgroundColor: marked
                    ? 'rgba(0, 201, 183,0.16)'
                    : 'rgba(255, 130, 158,0.12)',
                  borderColor: marked
                    ? 'rgba(0, 201, 183,0.4)'
                    : 'rgba(255, 130, 158,0.35)',
                  minHeight: 36,
                }}
              >
                {marked ? (
                  <CheckCircle2 size={13} color="#00C9B7" />
                ) : (
                  <Scissors size={13} color="#FF829E" />
                )}
                <Text
                  className="text-[11px] font-bold font-nunitoBold"
                  style={{ color: marked ? '#00C9B7' : '#FF829E' }}
                >
                  {marked ? 'Marked' : 'Cancel?'}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      {onAskNemo ? (
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onAskNemo(
              `I spend about ${formatCurrency(totals.annual, currency)} per year on ${subscriptions.length} recurring subscriptions. Which should I review first?`,
            );
          }}
          className="rounded-[12px] py-2.5 border border-border bg-elevated items-center"
          style={{ minHeight: 42, justifyContent: 'center' }}
        >
          <Text className="text-teal text-xs font-bold font-nunitoBold">
            Ask Nemo to Audit My Subscriptions →
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default SubscriptionDetectorCard;

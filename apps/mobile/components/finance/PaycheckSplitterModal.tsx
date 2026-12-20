import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import * as Haptics from 'expo-haptics';
import { Sliders, Sparkles, X } from 'lucide-react-native';
import { calculatePaycheckSplit, getCategoryMeta } from '@nemo/shared';
import { formatCurrency } from '@/lib/formatters';
import { DataBadge } from './DataBadge';
import { CategoryIcon } from './CategoryIcon';

export interface PaycheckSplitterModalProps {
  visible: boolean;
  onClose: () => void;
  defaultIncome: number;
  currency?: string;
  isApplying?: boolean;
  onApplySplit: (input: {
    monthlyIncome: number;
    needsPct: number;
    wantsPct: number;
    savingsPct: number;
  }) => Promise<void> | void;
}

const PRESETS = [
  { label: '50 / 30 / 20', needs: 50, wants: 30, savings: 20 },
  { label: '60 / 20 / 20', needs: 60, wants: 20, savings: 20 },
  { label: '40 / 25 / 35', needs: 40, wants: 25, savings: 35 },
];

export function PaycheckSplitterModal({
  visible,
  onClose,
  defaultIncome,
  currency = 'USD',
  isApplying = false,
  onApplySplit,
}: PaycheckSplitterModalProps) {
  const [incomeText, setIncomeText] = useState(
    defaultIncome > 0 ? String(Math.round(defaultIncome)) : '5000',
  );
  const [needsPct, setNeedsPct] = useState(50);
  const [wantsPct, setWantsPct] = useState(30);
  const [savingsPct, setSavingsPct] = useState(20);

  useEffect(() => {
    if (visible) {
      setIncomeText(defaultIncome > 0 ? String(Math.round(defaultIncome)) : '5000');
    }
  }, [visible, defaultIncome]);

  const parsedIncome = Math.max(
    0,
    Number(incomeText.replace(/[^0-9.]/g, '')) || 0,
  );

  const split = useMemo(
    () => calculatePaycheckSplit(parsedIncome, needsPct, wantsPct, savingsPct),
    [parsedIncome, needsPct, wantsPct, savingsPct],
  );

  const handleNeedsChange = (val: number) => {
    const nextNeeds = Math.round(val);
    const remaining = Math.max(0, 100 - nextNeeds);
    const currentRest = wantsPct + savingsPct;
    let nextWants: number;
    let nextSavings: number;
    if (currentRest > 0) {
      nextWants = Math.round((wantsPct / currentRest) * remaining);
      nextSavings = remaining - nextWants;
    } else {
      nextWants = Math.round(remaining * 0.6);
      nextSavings = remaining - nextWants;
    }
    setNeedsPct(nextNeeds);
    setWantsPct(Math.max(0, nextWants));
    setSavingsPct(Math.max(0, nextSavings));
  };

  const handleWantsChange = (val: number) => {
    const nextWants = Math.round(Math.min(100 - needsPct, val));
    const nextSavings = Math.max(0, 100 - needsPct - nextWants);
    setWantsPct(nextWants);
    setSavingsPct(nextSavings);
  };

  const handleSavingsChange = (val: number) => {
    const nextSavings = Math.round(Math.min(100 - needsPct, val));
    const nextWants = Math.max(0, 100 - needsPct - nextSavings);
    setSavingsPct(nextSavings);
    setWantsPct(nextWants);
  };

  const applyPreset = (preset: { needs: number; wants: number; savings: number }) => {
    void Haptics.selectionAsync();
    setNeedsPct(preset.needs);
    setWantsPct(preset.wants);
    setSavingsPct(preset.savings);
  };

  const handleConfirm = async () => {
    if (parsedIncome <= 0) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await onApplySplit({
      monthlyIncome: parsedIncome,
      needsPct: Math.round(split.needsPct),
      wantsPct: Math.round(split.wantsPct),
      savingsPct: Math.round(split.savingsPct),
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/70">
        <Pressable className="flex-1" onPress={onClose} />
        <View className="bg-card border-t border-border rounded-t-[28px] max-h-[90%] pt-3 pb-7">
          <View className="w-10 h-1 bg-border rounded-full self-center mb-3" />
          <View className="flex-row items-center justify-between px-5 pb-3 border-b border-border/70">
            <View className="flex-row items-center gap-2">
              <View
                className="w-9 h-9 rounded-full items-center justify-center"
                style={{ backgroundColor: 'rgba(255, 130, 158,0.14)' }}
              >
                <Sliders size={18} color="#FF829E" />
              </View>
              <View>
                <Text className="text-ink text-lg font-bold font-nunitoBold">
                  Paycheck Auto-Splitter
                </Text>
                <Text className="text-muted text-xs font-sans">
                  Build balanced category budgets in 1 tap
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              className="w-10 h-10 rounded-full bg-elevated border border-border items-center justify-center"
            >
              <X size={18} color="#64748B" />
            </Pressable>
          </View>

          <ScrollView
            className="px-5"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 16, paddingBottom: 24, gap: 14 }}
          >
            {/* Income input */}
            <View className="gap-1.5">
              <View className="flex-row items-center justify-between">
                <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                  Monthly Take-Home Income
                </Text>
                <DataBadge source="estimated" compact />
              </View>
              <View className="flex-row items-center bg-elevated border border-border rounded-[14px] px-4">
                <Text className="text-muted text-xl font-bold mr-2 font-nunitoBold">$</Text>
                <TextInput
                  value={incomeText}
                  onChangeText={setIncomeText}
                  keyboardType="decimal-pad"
                  placeholder="5000"
                  placeholderTextColor="#64748B"
                  className="flex-1 text-ink text-xl font-extrabold py-3"
                  style={{ fontVariant: ['tabular-nums'] }}
                />
              </View>
            </View>

            {/* Quick Presets */}
            <View className="flex-row gap-2">
              {PRESETS.map((preset) => {
                const active =
                  needsPct === preset.needs &&
                  wantsPct === preset.wants &&
                  savingsPct === preset.savings;
                return (
                  <Pressable
                    key={preset.label}
                    onPress={() => applyPreset(preset)}
                    className="flex-1 py-2.5 rounded-full border items-center"
                    style={{
                      backgroundColor: active
                        ? 'rgba(0, 201, 183,0.16)'
                        : '#F7F4EE',
                      borderColor: active ? '#00C9B7' : '#E5DFD5',
                      minHeight: 40,
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      className="text-xs font-bold font-nunitoBold"
                      style={{
                        color: active ? '#00C9B7' : '#64748B',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Proportional stacked bar */}
            <View className="h-4 rounded-full overflow-hidden flex-row bg-elevated">
              <View style={{ flex: Math.max(1, needsPct), backgroundColor: '#FF829E' }} />
              <View style={{ flex: Math.max(1, wantsPct), backgroundColor: '#D9A400' }} />
              <View style={{ flex: Math.max(1, savingsPct), backgroundColor: '#00C9B7' }} />
            </View>

            {/* Sliders */}
            <View className="bg-elevated border border-border rounded-2xl p-4 gap-4">
              {/* Needs */}
              <View className="gap-1">
                <View className="flex-row items-center justify-between">
                  <Text className="text-ink text-sm font-bold font-nunitoBold">
                    Needs{' '}
                    <Text className="text-coral font-sans" style={{ fontVariant: ['tabular-nums'] }}>
                      {needsPct}%
                    </Text>
                  </Text>
                  <Text
                    className="text-ink text-sm font-bold font-nunitoBold"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {formatCurrency(split.needsAmount, currency)}
                  </Text>
                </View>
                <Slider
                  minimumValue={10}
                  maximumValue={80}
                  step={1}
                  value={needsPct}
                  onValueChange={handleNeedsChange}
                  minimumTrackTintColor="#FF829E"
                  maximumTrackTintColor="#E5DFD5"
                  thumbTintColor="#FF829E"
                />
                <Text className="text-muted text-[11px] font-sans">
                  Housing, groceries, utilities, transport, healthcare
                </Text>
              </View>

              {/* Wants */}
              <View className="gap-1">
                <View className="flex-row items-center justify-between">
                  <Text className="text-ink text-sm font-bold font-nunitoBold">
                    Wants{' '}
                    <Text className="text-goldInk font-sans" style={{ fontVariant: ['tabular-nums'] }}>
                      {wantsPct}%
                    </Text>
                  </Text>
                  <Text
                    className="text-ink text-sm font-bold font-nunitoBold"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {formatCurrency(split.wantsAmount, currency)}
                  </Text>
                </View>
                <Slider
                  minimumValue={0}
                  maximumValue={Math.max(1, 100 - needsPct)}
                  step={1}
                  value={wantsPct}
                  onValueChange={handleWantsChange}
                  minimumTrackTintColor="#D9A400"
                  maximumTrackTintColor="#E5DFD5"
                  thumbTintColor="#D9A400"
                />
                <Text className="text-muted text-[11px] font-sans">
                  Dining, shopping, entertainment, subscriptions, travel
                </Text>
              </View>

              {/* Savings */}
              <View className="gap-1">
                <View className="flex-row items-center justify-between">
                  <Text className="text-ink text-sm font-bold font-nunitoBold">
                    Savings & Debt{' '}
                    <Text className="text-teal font-sans" style={{ fontVariant: ['tabular-nums'] }}>
                      {savingsPct}%
                    </Text>
                  </Text>
                  <Text
                    className="text-ink text-sm font-bold font-nunitoBold"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {formatCurrency(split.savingsAmount, currency)}
                  </Text>
                </View>
                <Slider
                  minimumValue={0}
                  maximumValue={Math.max(1, 100 - needsPct)}
                  step={1}
                  value={savingsPct}
                  onValueChange={handleSavingsChange}
                  minimumTrackTintColor="#00C9B7"
                  maximumTrackTintColor="#E5DFD5"
                  thumbTintColor="#00C9B7"
                />
                <Text className="text-muted text-[11px] font-sans">
                  Emergency fund, investments, savings goals
                </Text>
              </View>
            </View>

            {/* Category preview */}
            <View className="gap-2">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                Generated Category Limits
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {split.categoryAllocations.map((alloc) => {
                  const meta = getCategoryMeta(alloc.category, 'expense');
                  return (
                    <View
                      key={alloc.category}
                      className="flex-row items-center gap-2 bg-elevated border border-border rounded-[12px] px-3 py-2"
                      style={{ width: '48%' }}
                    >
                      <CategoryIcon name={meta.icon} size={14} color={meta.color} />
                      <View className="flex-1">
                        <Text className="text-muted text-[11px] font-sans" numberOfLines={1}>
                          {meta.label}
                        </Text>
                        <Text
                          className="text-ink text-xs font-bold font-nunitoBold"
                          style={{ fontVariant: ['tabular-nums'] }}
                        >
                          {formatCurrency(alloc.amount, currency)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            <Pressable
              onPress={() => void handleConfirm()}
              disabled={isApplying || parsedIncome <= 0}
              className="bg-teal rounded-full py-4 flex-row items-center justify-center gap-2"
              style={{
                minHeight: 52,
                opacity: isApplying || parsedIncome <= 0 ? 0.65 : 1,
                shadowColor: '#00C9B7',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.35,
                shadowRadius: 12,
                elevation: 5,
              }}
            >
              {isApplying ? (
                <ActivityIndicator color="#253238" />
              ) : (
                <>
                  <Sparkles size={17} color="#253238" />
                  <Text className="text-ink font-extrabold text-[15px] font-nunitoExtra">
                    Apply to Budgets
                  </Text>
                </>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default PaycheckSplitterModal;

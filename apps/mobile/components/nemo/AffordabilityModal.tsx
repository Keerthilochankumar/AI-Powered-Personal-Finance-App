import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  X,
} from 'lucide-react-native';
import type { DataSource } from '@nemo/shared';
import { api, type ExtendedAffordabilityResult } from '@/lib/api';
import { formatCurrency } from '@/lib/formatters';
import { useAppStore } from '@/store/useAppStore';
import { NemoAvatar } from './NemoAvatar';
import { DataBadge } from '@/components/finance/DataBadge';

export interface AffordabilityModalProps {
  visible: boolean;
  onClose: () => void;
  onAskNemo?: (prompt: string) => void;
}

const PRICE_PRESETS = [25, 75, 200, 500] as const;

const VERDICT_META = {
  safe: {
    label: 'Comfortable',
    color: '#00786C',
    bg: '#D9FAF2',
    border: 'rgba(0, 201, 183, 0.42)',
    Icon: CheckCircle2,
  },
  caution: {
    label: 'Caution',
    color: '#6A5200',
    bg: '#FFF9E6',
    border: 'rgba(217, 164, 0, 0.42)',
    Icon: AlertTriangle,
  },
  stretch: {
    label: 'Stretch',
    color: '#E11D48',
    bg: '#FFF0F3',
    border: 'rgba(255, 130, 158, 0.45)',
    Icon: ShieldAlert,
  },
} as const;

export function AffordabilityModal({
  visible,
  onClose,
  onAskNemo,
}: AffordabilityModalProps) {
  const currency = useAppStore((s) => s.currency) || 'USD';

  const [itemName, setItemName] = useState('');
  const [priceText, setPriceText] = useState('');
  const [paymentType, setPaymentType] = useState<'one_time' | 'monthly'>('one_time');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtendedAffordabilityResult | null>(null);

  useEffect(() => {
    if (!visible) {
      setError(null);
    }
  }, [visible]);

  const parsedPrice = Number.parseFloat(priceText.replace(/[^0-9.]/g, ''));
  const canSubmit =
    itemName.trim().length > 0 && Number.isFinite(parsedPrice) && parsedPrice > 0;

  const handlePreset = (amount: number) => {
    void Haptics.selectionAsync();
    setPriceText(String(amount));
    setError(null);
  };

  const handleSimulate = async () => {
    if (!canSubmit) {
      setError('Enter an item name and a valid price greater than 0.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    setLoading(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const response = await api.simulateAffordability({
        itemName: itemName.trim(),
        price: parsedPrice,
        paymentType,
        category: 'shopping',
      });
      setResult(response);
      if (response.verdict === 'safe') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Could not run affordability check. Please try again.';
      setError(message);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    void Haptics.selectionAsync();
    setResult(null);
    setError(null);
  };

  const verdictInfo = result ? VERDICT_META[result.verdict] : null;
  const maxSafeBar = result
    ? Math.max(Math.abs(result.safeToSpendBefore), Math.abs(result.safeToSpendAfter), 1)
    : 1;
  const beforePct = result
    ? Math.max(4, Math.min(100, (Math.max(0, result.safeToSpendBefore) / maxSafeBar) * 100))
    : 0;
  const afterPct = result
    ? Math.max(
        result.safeToSpendAfter > 0 ? 4 : 0,
        Math.min(100, (Math.max(0, result.safeToSpendAfter) / maxSafeBar) * 100),
      )
    : 0;
  const goalDelayDays = result
    ? typeof result.goalDelayDays === 'number'
      ? Math.max(0, Math.round(result.goalDelayDays))
      : Math.max(0, Math.round(result.goalDelayMonths * 30))
    : 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTap} onPress={onClose} />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetContainer}
        >
          <View style={styles.sheet}>
            <View style={styles.handle} />

            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerTitleWrap}>
                <Sparkles size={18} color="#FF829E" />
                <Text style={styles.headerTitle}>Can I Afford This?</Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close affordability simulator"
                style={styles.closeBtn}
              >
                <X size={20} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
            >
              {/* Inputs Card */}
              <View style={styles.card}>
                <Text style={styles.label}>What are you thinking about buying?</Text>
                <TextInput
                  value={itemName}
                  onChangeText={(text) => {
                    setItemName(text);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Sony Headphones, Weekend Trip"
                  placeholderTextColor="#64748B"
                  style={styles.input}
                  returnKeyType="next"
                />

                <View style={styles.priceLabelRow}>
                  <Text style={styles.label}>Price ({currency})</Text>
                  <View style={styles.typeToggle}>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setPaymentType('one_time');
                      }}
                      style={[
                        styles.typePill,
                        paymentType === 'one_time' && styles.typePillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          paymentType === 'one_time' && styles.typePillTextActive,
                        ]}
                      >
                        One-time
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setPaymentType('monthly');
                      }}
                      style={[
                        styles.typePill,
                        paymentType === 'monthly' && styles.typePillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          paymentType === 'monthly' && styles.typePillTextActive,
                        ]}
                      >
                        Monthly
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.priceInputWrap}>
                  <Text style={styles.currencyPrefix}>$</Text>
                  <TextInput
                    value={priceText}
                    onChangeText={(text) => {
                      setPriceText(text.replace(/[^0-9.]/g, ''));
                      if (error) setError(null);
                    }}
                    placeholder="0.00"
                    placeholderTextColor="#64748B"
                    keyboardType="decimal-pad"
                    style={styles.priceInput}
                  />
                </View>

                {/* Quick preset chips */}
                <View style={styles.presetRow}>
                  {PRICE_PRESETS.map((preset) => {
                    const isActive = parsedPrice === preset;
                    return (
                      <Pressable
                        key={preset}
                        onPress={() => handlePreset(preset)}
                        style={[
                          styles.presetChip,
                          isActive && styles.presetChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            isActive && styles.presetChipTextActive,
                          ]}
                        >
                          ${preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {error ? (
                  <View style={styles.errorBanner}>
                    <AlertTriangle size={15} color="#E11D48" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}

                <Pressable
                  onPress={handleSimulate}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityLabel="Run affordability check"
                  style={({ pressed }) => [
                    styles.submitBtn,
                    (!canSubmit || loading) && styles.submitBtnDisabled,
                    pressed && { opacity: 0.9 },
                  ]}
                >
                  {loading ? (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator size="small" color="#253238" />
                      <Text style={styles.submitBtnText}>Checking your numbers...</Text>
                    </View>
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {result ? 'Re-simulate Purchase' : 'Simulate Impact'}
                    </Text>
                  )}
                </Pressable>
              </View>

              {/* Loading avatar state */}
              {loading && !result ? (
                <View style={styles.loadingCard}>
                  <NemoAvatar mood="thinking" size={108} showLabel />
                  <Text style={styles.loadingHint}>
                    Running safe-to-spend and goal impact math...
                  </Text>
                </View>
              ) : null}

              {/* Result panel */}
              {result && verdictInfo ? (
                <Animated.View
                  entering={FadeInDown.springify().damping(18).stiffness(180)}
                  style={styles.resultCard}
                >
                  <View style={styles.resultTop}>
                    <NemoAvatar mood={result.mood} size={108} />
                    <View style={styles.resultHeaderInfo}>
                      <View
                        style={[
                          styles.verdictBadge,
                          {
                            backgroundColor: verdictInfo.bg,
                            borderColor: verdictInfo.border,
                          },
                        ]}
                      >
                        <verdictInfo.Icon size={14} color={verdictInfo.color} />
                        <Text
                          style={[
                            styles.verdictText,
                            { color: verdictInfo.color },
                          ]}
                        >
                          {verdictInfo.label.toUpperCase()}
                        </Text>
                      </View>
                      <Text style={styles.resultItem} numberOfLines={2}>
                        {result.itemName}
                      </Text>
                      <View style={styles.priceBadgeRow}>
                        <Text style={styles.resultPrice}>
                          {formatCurrency(result.price, currency)}
                          {result.paymentType === 'monthly' ? '/mo' : ''}
                        </Text>
                        <DataSourcePill source={result.dataSource} />
                      </View>
                    </View>
                  </View>

                  {/* Before vs After Safe-to-Spend comparison */}
                  <View style={styles.comparisonBox}>
                    <View style={styles.comparisonHeader}>
                      <Text style={styles.comparisonTitle}>Safe-to-Spend Impact</Text>
                      <DataBadge source={result.dataSource} compact />
                    </View>

                    <View style={styles.barGroup}>
                      <View style={styles.barLabelRow}>
                        <Text style={styles.barLabel}>Before</Text>
                        <Text style={styles.barValue}>
                          {formatCurrency(result.safeToSpendBefore, currency)}
                        </Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            { width: `${beforePct}%`, backgroundColor: '#00C9B7' },
                          ]}
                        />
                      </View>
                    </View>

                    <View style={styles.barGroup}>
                      <View style={styles.barLabelRow}>
                        <Text style={styles.barLabel}>After purchase</Text>
                        <Text
                          style={[
                            styles.barValue,
                            {
                              color:
                                result.safeToSpendAfter < 0
                                  ? '#E11D48'
                                  : verdictInfo.color,
                            },
                          ]}
                        >
                          {formatCurrency(result.safeToSpendAfter, currency)}
                        </Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${afterPct}%`,
                              backgroundColor:
                                result.safeToSpendAfter < 0
                                  ? '#E11D48'
                                  : verdictInfo.color,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  </View>

                  {/* Impact Chips Row */}
                  <View style={styles.chipsRow}>
                    <View style={styles.metricChip}>
                      <CalendarClock
                        size={15}
                        color={goalDelayDays > 0 ? '#6A5200' : '#00786C'}
                      />
                      <View>
                        <Text style={styles.metricChipLabel}>Goal Delay</Text>
                        <Text
                          style={[
                            styles.metricChipValue,
                            {
                              color: goalDelayDays > 0 ? '#6A5200' : '#00786C',
                            },
                          ]}
                        >
                          {goalDelayDays > 0 ? `+${goalDelayDays} days` : 'No delay'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.metricChip}>
                      <TrendingDown
                        size={15}
                        color={
                          result.healthScoreAfter < result.healthScoreBefore
                            ? '#FF829E'
                            : '#00C9B7'
                        }
                      />
                      <View>
                        <Text style={styles.metricChipLabel}>Health Score</Text>
                        <Text style={styles.metricChipValue}>
                          {Math.round(result.healthScoreBefore)} →{' '}
                          {Math.round(result.healthScoreAfter)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Nemo Advice */}
                  <View style={styles.adviceBox}>
                    <Text style={styles.adviceTitle}>Nemo's Take</Text>
                    <Text style={styles.adviceText}>{result.recommendation}</Text>
                  </View>

                  <View style={styles.resultActions}>
                    <Pressable onPress={handleReset} style={styles.secondaryBtn}>
                      <Text style={styles.secondaryBtnText}>Try Another</Text>
                    </Pressable>
                    {onAskNemo ? (
                      <Pressable
                        onPress={() => {
                          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          const prompt = `Can you help me plan for buying ${result.itemName} (${formatCurrency(result.price, currency)}${result.paymentType === 'monthly' ? '/mo' : ''})?`;
                          onClose();
                          onAskNemo(prompt);
                        }}
                        style={styles.askBtn}
                      >
                        <Text style={styles.askBtnText}>Discuss with Nemo</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </Animated.View>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 16, 0.78)',
    justifyContent: 'flex-end',
  },
  backdropTap: {
    flex: 1,
  },
  sheetContainer: {
    maxHeight: '90%',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: '#E5DFD5',
    paddingBottom: Platform.OS === 'ios' ? 32 : 20,
    maxHeight: '100%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#2B3754',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5DFD5',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: '#253238',
    fontSize: 18,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7F4EE',
    borderWidth: 1,
    borderColor: '#E5DFD5',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  card: {
    backgroundColor: '#F7F4EE',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    gap: 12,
  },
  label: {
    color: '#64748B',
    fontSize: 12,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    color: '#253238',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 46,
  },
  priceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  typeToggle: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 9999,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E5DFD5',
  },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  typePillActive: {
    backgroundColor: 'rgba(255, 130, 158, 0.2)',
  },
  typePillText: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  typePillTextActive: {
    color: '#FF829E',
  },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    paddingHorizontal: 14,
    minHeight: 50,
  },
  currencyPrefix: {
    color: '#00C9B7',
    fontSize: 20,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    marginRight: 6,
  },
  priceInput: {
    flex: 1,
    color: '#253238',
    fontSize: 22,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingVertical: 8,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DFD5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipActive: {
    backgroundColor: 'rgba(0, 201, 183, 0.16)',
    borderColor: 'rgba(0, 201, 183, 0.5)',
  },
  presetChipText: {
    color: '#64748B',
    fontSize: 13,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  presetChipTextActive: {
    color: '#00C9B7',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  errorText: {
    color: '#E11D48',
    fontSize: 12,
    flex: 1,
  },
  submitBtn: {
    backgroundColor: '#FF829E',
    borderRadius: 14,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  submitBtnDisabled: {
    opacity: 0.55,
  },
  submitBtnText: {
    color: '#253238',
    fontSize: 15,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingCard: {
    alignItems: 'center',
    paddingVertical: 18,
    gap: 10,
  },
  loadingHint: {
    color: '#64748B',
    fontSize: 13,
  },
  resultCard: {
    backgroundColor: '#F7F4EE',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    gap: 14,
  },
  resultTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  resultHeaderInfo: {
    flex: 1,
    gap: 6,
  },
  verdictBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
    borderWidth: 1,
  },
  verdictText: {
    fontSize: 10,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  resultItem: {
    color: '#253238',
    fontSize: 17,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  priceBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultPrice: {
    color: '#64748B',
    fontSize: 14,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  dataPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9999,
    borderWidth: 1,
  },
  dataPillText: {
    fontSize: 9,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  comparisonBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    gap: 10,
  },
  comparisonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  comparisonTitle: {
    color: '#253238',
    fontSize: 13,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  barGroup: {
    gap: 5,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  barLabel: {
    color: '#64748B',
    fontSize: 12,
  },
  barValue: {
    color: '#253238',
    fontSize: 13,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 10,
    borderRadius: 9999,
    backgroundColor: '#E5DFD5',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 9999,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E5DFD5',
  },
  metricChipLabel: {
    color: '#64748B',
    fontSize: 11,
  },
  metricChipValue: {
    color: '#253238',
    fontSize: 13,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  adviceBox: {
    backgroundColor: 'rgba(0, 201, 183, 0.08)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.25)',
    gap: 4,
  },
  adviceTitle: {
    color: '#00C9B7',
    fontSize: 11,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  adviceText: {
    color: '#253238',
    fontSize: 13,
    lineHeight: 19,
  },
  resultActions: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: '#64748B',
    fontSize: 14,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  askBtn: {
    flex: 1.4,
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: '#00C9B7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  askBtnText: {
    color: '#FFFCF8',
    fontSize: 14,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
});

export default AffordabilityModal;

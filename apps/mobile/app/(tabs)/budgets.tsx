import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {
  Calendar,
  PiggyBank,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  EXPENSE_CATEGORY_LIST,
  getCategoryMeta,
  type Budget,
  type BudgetBucket,
  type DataSource,
  type SavingsGoal,
} from '@nemo/shared';
import { api } from '@/lib/api';
import {
  formatCurrency,
  formatShortDate,
  getCurrentMonthKey,
} from '@/lib/formatters';
import { useAppStore } from '@/store/useAppStore';
import { DataBadge } from '@/components/finance/DataBadge';
import { CategoryIcon } from '@/components/finance/CategoryIcon';
import { PaycheckSplitterModal } from '@/components/finance/PaycheckSplitterModal';
import { SubscriptionDetectorCard } from '@/components/finance/SubscriptionDetectorCard';
import {
  CelebrationToast,
  EmptyStateCard,
  ErrorBanner,
  ListSkeleton,
} from '@/components/finance/FinanceUI';

const GOAL_COLORS = ['#00C9B7', '#FF829E', '#38BDF8', '#FBBF24', '#C084FC', '#34D399'];
const GOAL_ICONS = ['Target', 'Shield', 'Plane', 'Laptop', 'Home', 'Car', 'GraduationCap', 'Sparkles'];

export default function BudgetsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const storeCurrency = useAppStore((s) => s.currency) || 'USD';
  const currentMonth = getCurrentMonthKey();

  const [splitterVisible, setSplitterVisible] = useState(false);

  // Budget Modal state
  const [budgetModalVisible, setBudgetModalVisible] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [budgetCategory, setBudgetCategory] = useState('groceries');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetBucket, setBudgetBucket] = useState<BudgetBucket>('needs');
  const [budgetSource, setBudgetSource] = useState<DataSource>('estimated');

  // Goal Modal state
  const [goalModalVisible, setGoalModalVisible] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('0');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [goalColor, setGoalColor] = useState('#00C9B7');
  const [goalIcon, setGoalIcon] = useState('Target');

  // Custom contribution modal
  const [customGoal, setCustomGoal] = useState<SavingsGoal | null>(null);
  const [customAmount, setCustomAmount] = useState('');

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  const budgetsQuery = useQuery({
    queryKey: ['budgets'],
    queryFn: () => api.getBudgets(currentMonth),
  });

  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: () => api.getGoals(),
  });

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.getDashboard(),
  });

  const currency = dashboardQuery.data?.profile?.currency ?? storeCurrency;

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['budgets'] });
    void queryClient.invalidateQueries({ queryKey: ['goals'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const applySplitMutation = useMutation({
    mutationFn: (input: {
      monthlyIncome: number;
      needsPct: number;
      wantsPct: number;
      savingsPct: number;
    }) => api.applyPaycheckSplit({ ...input, month: currentMonth }),
    onSuccess: () => {
      invalidateAll();
      setSplitterVisible(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Nemo updated all your monthly budgets!');
    },
  });

  const saveBudgetMutation = useMutation({
    mutationFn: () => {
      const limit = Number(budgetLimit.replace(/[^0-9.]/g, ''));
      if (!Number.isFinite(limit) || limit <= 0) {
        throw new Error('Please enter a valid positive budget limit.');
      }
      if (editingBudget) {
        return api.updateBudget(editingBudget.id, {
          category: budgetCategory,
          monthlyLimit: limit,
          bucket: budgetBucket,
          dataSource: budgetSource,
        });
      }
      return api.createBudget({
        category: budgetCategory,
        monthlyLimit: limit,
        month: currentMonth,
        bucket: budgetBucket,
        dataSource: budgetSource,
      });
    },
    onSuccess: () => {
      invalidateAll();
      setBudgetModalVisible(false);
      setEditingBudget(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(editingBudget ? 'Budget updated!' : 'New budget created!');
    },
    onError: (err) => {
      Alert.alert(
        'Check Budget',
        err instanceof Error ? err.message : 'Unable to save budget.',
      );
    },
  });

  const deleteBudgetMutation = useMutation({
    mutationFn: (id: string) => api.deleteBudget(id),
    onSuccess: () => {
      invalidateAll();
      setBudgetModalVisible(false);
      setEditingBudget(null);
      showToast('Budget deleted.');
    },
  });

  const createGoalMutation = useMutation({
    mutationFn: () => {
      const target = Number(goalTarget.replace(/[^0-9.]/g, ''));
      const current = Number(goalCurrent.replace(/[^0-9.]/g, '')) || 0;
      if (!goalTitle.trim()) {
        throw new Error('Please enter a goal title.');
      }
      if (!Number.isFinite(target) || target <= 0) {
        throw new Error('Please enter a valid target amount.');
      }
      if (editingGoal) {
        return api.updateGoal(editingGoal.id, {
          title: goalTitle.trim(),
          targetAmount: target,
          currentAmount: Math.max(0, current),
          targetDate: goalTargetDate.trim() || null,
          icon: goalIcon,
          color: goalColor,
        });
      }
      return api.createGoal({
        title: goalTitle.trim(),
        targetAmount: target,
        currentAmount: Math.max(0, current),
        targetDate: goalTargetDate.trim() || null,
        monthlyContribution: 0,
        category: 'savings',
        icon: goalIcon,
        color: goalColor,
        dataSource: 'actual',
      });
    },
    onSuccess: () => {
      const wasEditing = Boolean(editingGoal);
      invalidateAll();
      setGoalModalVisible(false);
      setEditingGoal(null);
      setGoalTitle('');
      setGoalTarget('');
      setGoalCurrent('0');
      setGoalTargetDate('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(wasEditing ? 'Savings goal updated!' : 'Savings goal launched! You got this!');
    },
    onError: (err) => {
      Alert.alert(
        'Check Goal',
        err instanceof Error ? err.message : 'Unable to save goal.',
      );
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (id: string) => api.deleteGoal(id),
    onSuccess: () => {
      invalidateAll();
      showToast('Goal removed.');
    },
  });

  const contributeMutation = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: number }) =>
      api.contributeGoal(id, { amount }),
    onSuccess: (updated, vars) => {
      invalidateAll();
      setCustomGoal(null);
      setCustomAmount('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const hitTarget = updated.currentAmount >= updated.targetAmount;
      showToast(
        hitTarget
          ? `Woohoo! You hit your ${updated.title} goal!`
          : `Added ${formatCurrency(vars.amount, currency)} to ${updated.title}!`,
      );
    },
  });

  const budgets = budgetsQuery.data?.budgets ?? [];
  const goals = goalsQuery.data?.goals ?? [];
  const subscriptions = dashboardQuery.data?.subscriptions ?? [];
  const defaultIncome =
    dashboardQuery.data?.monthlyIncome.amount ||
    dashboardQuery.data?.profile?.monthlyIncome ||
    5000;

  const totals = useMemo(() => {
    const totalLimit = budgets.reduce((s, b) => s + b.monthlyLimit, 0);
    const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);
    const remaining = totalLimit - totalSpent;
    const pct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;
    const allActual =
      budgets.length > 0 && budgets.every((b) => b.dataSource === 'actual');
    return {
      totalLimit,
      totalSpent,
      remaining,
      pct,
      source: allActual ? ('actual' as DataSource) : ('estimated' as DataSource),
    };
  }, [budgets]);

  const heroBarColor =
    totals.pct >= 100 ? '#E11D48' : totals.pct >= 75 ? '#D9A400' : '#00C9B7';

  const openEditBudget = (budget: Budget) => {
    void Haptics.selectionAsync();
    setEditingBudget(budget);
    setBudgetCategory(budget.category);
    setBudgetLimit(String(budget.monthlyLimit));
    setBudgetBucket(budget.bucket);
    setBudgetSource(budget.dataSource);
    setBudgetModalVisible(true);
  };

  const openNewBudget = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingBudget(null);
    setBudgetCategory('groceries');
    setBudgetLimit('');
    setBudgetBucket('needs');
    setBudgetSource('estimated');
    setBudgetModalVisible(true);
  };

  const openEditGoal = (goal: SavingsGoal) => {
    void Haptics.selectionAsync();
    setEditingGoal(goal);
    setGoalTitle(goal.title);
    setGoalTarget(String(goal.targetAmount));
    setGoalCurrent(String(goal.currentAmount));
    setGoalTargetDate(goal.targetDate ? goal.targetDate.slice(0, 10) : '');
    setGoalColor(goal.color || '#00C9B7');
    setGoalIcon(goal.icon || 'Target');
    setGoalModalVisible(true);
  };

  const openNewGoal = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingGoal(null);
    setGoalTitle('');
    setGoalTarget('');
    setGoalCurrent('0');
    setGoalTargetDate('');
    setGoalColor('#00C9B7');
    setGoalIcon('Target');
    setGoalModalVisible(true);
  };

  const isRefreshing =
    budgetsQuery.isRefetching ||
    goalsQuery.isRefetching ||
    dashboardQuery.isRefetching;

  const handleRefresh = () => {
    void budgetsQuery.refetch();
    void goalsQuery.refetch();
    void dashboardQuery.refetch();
  };

  return (
    <SafeAreaView className="flex-1 bg-obsidian" edges={['top']}>
      <ScrollView
        className="flex-1 bg-obsidian"
        contentContainerStyle={{ padding: 16, paddingBottom: 112, gap: 16 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#00C9B7"
            colors={['#00C9B7', '#FF829E']}
          />
        }
      >
        <View>
          <Text className="text-ink text-[26px] font-bold leading-8 font-nunitoBold">
            Budgets & Savings
          </Text>
          <Text className="text-muted text-xs font-sans">
            Plan your month, trim subscriptions, fund goals
          </Text>
        </View>

        {/* Overall Monthly Budget Hero */}
        <LinearGradient
          colors={['#0D1D2E', '#FFFFFF', '#191B2C']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: 22,
            borderWidth: 1,
            borderColor: '#E5DFD5',
            padding: 20,
            gap: 14,
          }}
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-muted text-xs font-bold uppercase tracking-wider font-nunitoBold">
              Monthly Budget ({currentMonth})
            </Text>
            <DataBadge source={totals.source} compact />
          </View>

          <View className="flex-row items-end justify-between gap-2">
            <View className="gap-0.5">
              <Text className="text-muted text-xs font-sans">Spent so far</Text>
              <Text
                className="text-ink font-extrabold text-[30px] leading-9 font-nunitoExtra"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {formatCurrency(totals.totalSpent, currency)}
              </Text>
            </View>
            <View className="items-end gap-0.5">
              <Text className="text-muted text-xs font-sans">Budget Limit</Text>
              <Text
                className="text-muted font-bold text-lg font-nunitoBold"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {formatCurrency(totals.totalLimit, currency)}
              </Text>
            </View>
          </View>

          <View className="gap-1.5">
            <View className="h-3 rounded-full bg-obsidian/80 overflow-hidden">
              <View
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(2, Math.min(100, totals.pct))}%`,
                  backgroundColor: heroBarColor,
                }}
              />
            </View>
            <View className="flex-row items-center justify-between">
              <Text
                className="text-xs font-bold font-nunitoBold"
                style={{ color: heroBarColor, fontVariant: ['tabular-nums'] }}
              >
                {totals.pct}% used
              </Text>
              <Text
                className="text-xs font-bold font-nunitoBold"
                style={{
                  color: totals.remaining >= 0 ? '#00C9B7' : '#E11D48',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {totals.remaining >= 0
                  ? `${formatCurrency(totals.remaining, currency)} left`
                  : `${formatCurrency(Math.abs(totals.remaining), currency)} over`}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Action Buttons Row */}
        <View className="flex-row gap-3">
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setSplitterVisible(true);
            }}
            className="flex-1 bg-teal rounded-full py-3.5 px-3 flex-row items-center justify-center gap-2"
            style={{
              minHeight: 48,
              shadowColor: '#00C9B7',
              shadowOffset: { width: 0, height: 5 },
              shadowOpacity: 0.34,
              shadowRadius: 10,
              elevation: 4,
            }}
          >
            <Sliders size={16} color="#253238" strokeWidth={2.5} />
            <Text className="text-ink font-extrabold text-[13px] font-nunitoExtra">
              Paycheck Splitter
            </Text>
          </Pressable>
          <Pressable
            onPress={openNewBudget}
            className="flex-1 bg-card border border-border rounded-[14px] py-3.5 px-3 flex-row items-center justify-center gap-2"
            style={{ minHeight: 48 }}
          >
            <Plus size={17} color="#00C9B7" strokeWidth={2.5} />
            <Text className="text-ink font-bold text-[13px] font-nunitoBold">Add Budget</Text>
          </Pressable>
        </View>

        {budgetsQuery.isError ? (
          <ErrorBanner
            message={
              budgetsQuery.error instanceof Error
                ? budgetsQuery.error.message
                : 'Failed to load budgets.'
            }
            onRetry={() => void budgetsQuery.refetch()}
          />
        ) : null}

        {/* Category Budgets List */}
        <View className="gap-3">
          <Text className="text-ink font-bold text-[18px] font-nunitoBold">Category Limits</Text>

          {budgetsQuery.isLoading ? (
            <ListSkeleton count={4} />
          ) : budgets.length === 0 ? (
            <EmptyStateCard
              icon={<Sliders size={22} color="#FF829E" />}
              title="No budgets configured yet"
              description="Use the Paycheck Auto-Splitter to instantly generate balanced 50/30/20 limits."
              actionLabel="Launch Paycheck Splitter"
              onAction={() => setSplitterVisible(true)}
            />
          ) : (
            <View className="gap-2.5">
              {budgets.map((budget) => {
                const meta = getCategoryMeta(budget.category, 'expense');
                const pct =
                  budget.monthlyLimit > 0
                    ? Math.round((budget.spent / budget.monthlyLimit) * 100)
                    : 0;
                const remaining = budget.monthlyLimit - budget.spent;
                const barColor =
                  pct >= 100 ? '#E11D48' : pct >= 75 ? '#D9A400' : '#00C9B7';

                return (
                  <Pressable
                    key={budget.id}
                    onPress={() => openEditBudget(budget)}
                    className="bg-card border border-border rounded-[20px] p-4 gap-2.5"
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-row items-center gap-2.5 flex-1">
                        <View
                          className="w-10 h-10 rounded-full items-center justify-center"
                          style={{ backgroundColor: `${meta.color}20` }}
                        >
                          <CategoryIcon
                            name={meta.icon}
                            size={18}
                            color={meta.color}
                          />
                        </View>
                        <View className="flex-1">
                          <Text className="text-ink font-bold text-[15px] font-nunitoBold">
                            {meta.label}
                          </Text>
                          <Text className="text-muted text-[11px] capitalize font-sans">
                            {budget.bucket} bucket
                          </Text>
                        </View>
                      </View>
                      <DataBadge source={budget.dataSource} compact />
                    </View>

                    <View className="h-2.5 rounded-full bg-elevated overflow-hidden">
                      <View
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(3, Math.min(100, pct))}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </View>

                    <View className="flex-row items-center justify-between">
                      <Text
                        className="text-xs font-bold font-nunitoBold"
                        style={{ fontVariant: ['tabular-nums'], color: '#253238' }}
                      >
                        {formatCurrency(budget.spent, currency)}{' '}
                        <Text className="text-muted font-medium font-nunitoMedium">
                          / {formatCurrency(budget.monthlyLimit, currency)}
                        </Text>
                      </Text>
                      <Text
                        className="text-xs font-bold font-nunitoBold"
                        style={{ color: barColor, fontVariant: ['tabular-nums'] }}
                      >
                        {remaining >= 0
                          ? `${formatCurrency(remaining, currency)} left (${pct}%)`
                          : `${formatCurrency(Math.abs(remaining), currency)} over (${pct}%)`}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Subscription Vampire Detector */}
        <SubscriptionDetectorCard
          subscriptions={subscriptions}
          currency={currency}
          onAskNemo={(prompt) =>
            router.push({ pathname: '/(tabs)/nemo', params: { prompt } })
          }
        />

        {/* Savings Goals Section */}
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-ink font-bold text-[18px] font-nunitoBold">Savings Goals</Text>
            <Pressable
              onPress={openNewGoal}
              className="flex-row items-center gap-1 rounded-full px-3.5 py-2 border"
              style={{
                backgroundColor: 'rgba(0, 201, 183,0.14)',
                borderColor: 'rgba(0, 201, 183,0.38)',
                minHeight: 38,
              }}
            >
              <Plus size={14} color="#00C9B7" />
              <Text className="text-teal text-xs font-bold font-nunitoBold">New Goal</Text>
            </Pressable>
          </View>

          {goalsQuery.isLoading ? (
            <ListSkeleton count={3} />
          ) : goals.length === 0 ? (
            <EmptyStateCard
              icon={<PiggyBank size={22} color="#00C9B7" />}
              title="Start your first savings goal"
              description="Track Emergency Fund, travel plans, or a big purchase with 1-tap contributions."
              actionLabel="New Goal"
              onAction={openNewGoal}
            />
          ) : (
            <View className="gap-3">
              {goals.map((goal) => {
                const pct =
                  goal.targetAmount > 0
                    ? Math.min(
                        100,
                        Math.round((goal.currentAmount / goal.targetAmount) * 100),
                      )
                    : 0;
                const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);

                return (
                  <View
                    key={goal.id}
                    className="bg-card border border-border rounded-[20px] p-4 gap-3"
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Pressable
                        onPress={() => openEditGoal(goal)}
                        className="flex-row items-center gap-2.5 flex-1 active:opacity-80"
                        accessibilityLabel={`Edit ${goal.title}`}
                      >
                        <View
                          className="w-11 h-11 rounded-2xl items-center justify-center"
                          style={{ backgroundColor: `${goal.color}22` }}
                        >
                          <CategoryIcon
                            name={goal.icon}
                            size={20}
                            color={goal.color}
                          />
                        </View>
                        <View className="flex-1 gap-0.5">
                          <View className="flex-row items-center gap-1.5">
                            <Text
                              className="text-ink font-bold text-[15px] font-nunitoBold"
                              numberOfLines={1}
                            >
                              {goal.title}
                            </Text>
                            <DataBadge source={goal.dataSource} compact />
                          </View>
                          {goal.targetDate ? (
                            <View className="flex-row items-center gap-1">
                              <Calendar size={11} color="#64748B" />
                              <Text className="text-muted text-[11px] font-sans">
                                Target {formatShortDate(goal.targetDate)}
                              </Text>
                            </View>
                          ) : (
                            <Text className="text-muted text-[11px] font-sans">
                              {remaining === 0
                                ? 'Goal reached!'
                                : `${formatCurrency(remaining, currency)} to go`}
                            </Text>
                          )}
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          Alert.alert(
                            'Delete Goal',
                            `Remove "${goal.title}"?`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => deleteGoalMutation.mutate(goal.id),
                              },
                            ],
                          )
                        }
                        hitSlop={8}
                        className="p-2"
                      >
                        <Trash2 size={15} color="#64748B" />
                      </Pressable>
                    </View>

                    <View className="gap-1.5">
                      <View className="flex-row items-center justify-between">
                        <Text
                          className="text-ink text-sm font-extrabold font-nunitoExtra"
                          style={{ fontVariant: ['tabular-nums'] }}
                        >
                          {formatCurrency(goal.currentAmount, currency)}{' '}
                          <Text className="text-muted text-xs font-medium font-nunitoMedium">
                            / {formatCurrency(goal.targetAmount, currency)}
                          </Text>
                        </Text>
                        <Text
                          className="text-xs font-bold font-nunitoBold"
                          style={{
                            color: goal.color || '#00C9B7',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {pct}%
                        </Text>
                      </View>
                      <View className="h-2.5 rounded-full bg-elevated overflow-hidden">
                        <View
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(3, pct)}%`,
                            backgroundColor: goal.color || '#00C9B7',
                          }}
                        />
                      </View>
                    </View>

                    {/* 1-Tap Contribution Chips */}
                    <View className="flex-row gap-2 pt-1">
                      {[50, 100].map((amt) => (
                        <Pressable
                          key={amt}
                          onPress={() => {
                            void Haptics.impactAsync(
                              Haptics.ImpactFeedbackStyle.Medium,
                            );
                            contributeMutation.mutate({ id: goal.id, amount: amt });
                          }}
                          disabled={contributeMutation.isPending}
                          className="flex-1 rounded-[12px] py-2.5 border items-center justify-center flex-row gap-1"
                          style={{
                            backgroundColor: 'rgba(0, 201, 183,0.12)',
                            borderColor: 'rgba(0, 201, 183,0.35)',
                            minHeight: 42,
                          }}
                        >
                          <Sparkles size={12} color="#00C9B7" />
                          <Text
                            className="text-teal text-xs font-bold font-nunitoBold"
                            style={{ fontVariant: ['tabular-nums'] }}
                          >
                            + ${amt}
                          </Text>
                        </Pressable>
                      ))}
                      <Pressable
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setCustomGoal(goal);
                          setCustomAmount('');
                        }}
                        className="flex-1 rounded-[12px] py-2.5 border border-border bg-elevated items-center justify-center"
                        style={{ minHeight: 42 }}
                      >
                        <Text className="text-ink text-xs font-bold font-nunitoBold">Custom</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Paycheck Auto-Splitter Modal */}
      <PaycheckSplitterModal
        visible={splitterVisible}
        onClose={() => setSplitterVisible(false)}
        defaultIncome={defaultIncome}
        currency={currency}
        isApplying={applySplitMutation.isPending}
        onApplySplit={async (input) => {
          await applySplitMutation.mutateAsync(input);
        }}
      />

      {/* Add/Edit Budget Modal */}
      <Modal
        visible={budgetModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setBudgetModalVisible(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-end bg-black/70"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            className="flex-1"
            onPress={() => setBudgetModalVisible(false)}
          />
          <View className="bg-card border-t border-border rounded-t-[28px] px-5 pt-3 pb-7 gap-4">
            <View className="w-10 h-1 bg-border rounded-full self-center" />
            <View className="flex-row items-center justify-between">
              <Text className="text-ink text-xl font-bold font-nunitoBold">
                {editingBudget ? 'Edit Budget' : 'Add Category Budget'}
              </Text>
              <View className="flex-row items-center gap-2">
                {editingBudget ? (
                  <Pressable
                    onPress={() =>
                      Alert.alert(
                        'Delete Budget',
                        'Remove this monthly budget limit?',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () =>
                              deleteBudgetMutation.mutate(editingBudget.id),
                          },
                        ],
                      )
                    }
                    className="w-10 h-10 rounded-full items-center justify-center border"
                    style={{
                      backgroundColor: 'rgba(248,113,113,0.12)',
                      borderColor: 'rgba(248,113,113,0.35)',
                    }}
                  >
                    <Trash2 size={16} color="#E11D48" />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setBudgetModalVisible(false)}
                  className="w-10 h-10 rounded-full bg-elevated border border-border items-center justify-center"
                >
                  <X size={18} color="#64748B" />
                </Pressable>
              </View>
            </View>

            <View className="gap-2">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                Category
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {EXPENSE_CATEGORY_LIST.map((cat) => {
                  const active = budgetCategory === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setBudgetCategory(cat.id);
                        setBudgetBucket(cat.bucket);
                      }}
                      className="flex-row items-center gap-1.5 px-3 py-2 rounded-full border"
                      style={{
                        backgroundColor: active ? `${cat.color}22` : '#F7F4EE',
                        borderColor: active ? cat.color : '#E5DFD5',
                      }}
                    >
                      <CategoryIcon
                        name={cat.icon}
                        size={14}
                        color={active ? cat.color : '#64748B'}
                      />
                      <Text
                        className="text-xs font-semibold font-sans"
                        style={{ color: active ? '#253238' : '#64748B' }}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View className="gap-1.5">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                Monthly Limit ($)
              </Text>
              <TextInput
                value={budgetLimit}
                onChangeText={setBudgetLimit}
                placeholder="450"
                placeholderTextColor="#64748B"
                keyboardType="decimal-pad"
                className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-xl font-bold"
                style={{ fontVariant: ['tabular-nums'] }}
              />
            </View>

            <View className="flex-row gap-2">
              {(['needs', 'wants', 'savings'] as const).map((bucket) => {
                const active = budgetBucket === bucket;
                return (
                  <Pressable
                    key={bucket}
                    onPress={() => setBudgetBucket(bucket)}
                    className="flex-1 py-2.5 rounded-full border items-center"
                    style={{
                      backgroundColor: active
                        ? 'rgba(0, 201, 183,0.16)'
                        : '#F7F4EE',
                      borderColor: active ? '#00C9B7' : '#E5DFD5',
                    }}
                  >
                    <Text
                      className="text-xs font-bold capitalize font-nunitoBold"
                      style={{ color: active ? '#00C9B7' : '#64748B' }}
                    >
                      {bucket}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => saveBudgetMutation.mutate()}
              disabled={saveBudgetMutation.isPending}
              className="bg-teal rounded-full py-4 items-center justify-center"
              style={{
                minHeight: 50,
                shadowColor: '#00C9B7',
                shadowOffset: { width: 0, height: 5 },
                shadowOpacity: 0.34,
                shadowRadius: 10,
                elevation: 4,
              }}
            >
              {saveBudgetMutation.isPending ? (
                <ActivityIndicator color="#253238" />
              ) : (
                <Text className="text-ink font-extrabold text-[15px] font-nunitoExtra">
                  {editingBudget ? 'Update Budget' : 'Save Budget'}
                </Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* New / Edit Goal Modal */}
      <Modal
        visible={goalModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setGoalModalVisible(false);
          setEditingGoal(null);
        }}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-end bg-black/70"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            className="flex-1"
            onPress={() => {
              setGoalModalVisible(false);
              setEditingGoal(null);
            }}
          />
          <View className="bg-card border-t border-border rounded-t-[28px] px-5 pt-3 pb-7 max-h-[88%]">
            <View className="w-10 h-1 bg-border rounded-full self-center mb-3" />
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-ink text-xl font-bold font-nunitoBold">
                {editingGoal ? 'Edit Savings Goal' : 'New Savings Goal'}
              </Text>
              <Pressable
                onPress={() => {
                  setGoalModalVisible(false);
                  setEditingGoal(null);
                }}
                className="w-10 h-10 rounded-full bg-elevated border border-border items-center justify-center"
              >
                <X size={18} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
            >
              <View className="gap-1.5">
                <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                  Goal Name
                </Text>
                <TextInput
                  value={goalTitle}
                  onChangeText={setGoalTitle}
                  placeholder="e.g. Emergency Fund, Japan Trip"
                  placeholderTextColor="#64748B"
                  className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-sm"
                />
              </View>

              <View className="flex-row gap-3">
                <View className="flex-1 gap-1.5">
                  <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                    Target ($)
                  </Text>
                  <TextInput
                    value={goalTarget}
                    onChangeText={setGoalTarget}
                    placeholder="5000"
                    placeholderTextColor="#64748B"
                    keyboardType="decimal-pad"
                    className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-sm font-bold"
                    style={{ fontVariant: ['tabular-nums'] }}
                  />
                </View>
                <View className="flex-1 gap-1.5">
                  <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                    Starting ($) / Saved ($)
                  </Text>
                  <TextInput
                    value={goalCurrent}
                    onChangeText={setGoalCurrent}
                    placeholder="0"
                    placeholderTextColor="#64748B"
                    keyboardType="decimal-pad"
                    className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-sm font-bold"
                    style={{ fontVariant: ['tabular-nums'] }}
                  />
                </View>
              </View>

              <View className="gap-1.5">
                <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                  Target Date (Optional, YYYY-MM-DD)
                </Text>
                <TextInput
                  value={goalTargetDate}
                  onChangeText={setGoalTargetDate}
                  placeholder="2027-06-01"
                  placeholderTextColor="#64748B"
                  className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-sm"
                />
              </View>

              <View className="gap-2">
                <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                  Icon & Color
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {GOAL_ICONS.map((ic) => (
                    <Pressable
                      key={ic}
                      onPress={() => setGoalIcon(ic)}
                      className="w-10 h-10 rounded-full items-center justify-center border"
                      style={{
                        backgroundColor:
                          goalIcon === ic ? `${goalColor}28` : '#F7F4EE',
                        borderColor: goalIcon === ic ? goalColor : '#E5DFD5',
                      }}
                    >
                      <CategoryIcon
                        name={ic}
                        size={17}
                        color={goalIcon === ic ? goalColor : '#64748B'}
                      />
                    </Pressable>
                  ))}
                </View>
                <View className="flex-row gap-2.5 pt-1">
                  {GOAL_COLORS.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setGoalColor(c)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 9999,
                        backgroundColor: c,
                        borderWidth: goalColor === c ? 3 : 0,
                        borderColor: '#253238',
                      }}
                    />
                  ))}
                </View>
              </View>

              <Pressable
                onPress={() => createGoalMutation.mutate()}
                disabled={createGoalMutation.isPending}
                className="bg-teal rounded-full py-4 items-center justify-center mt-2"
                style={{
                  minHeight: 50,
                  shadowColor: '#00C9B7',
                  shadowOffset: { width: 0, height: 5 },
                  shadowOpacity: 0.34,
                  shadowRadius: 10,
                  elevation: 4,
                }}
              >
                {createGoalMutation.isPending ? (
                  <ActivityIndicator color="#253238" />
                ) : (
                  <Text className="text-ink font-extrabold text-[15px] font-nunitoExtra">
                    {editingGoal ? 'Save Changes' : 'Create Goal'}
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Custom Contribution Modal */}
      <Modal
        visible={Boolean(customGoal)}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomGoal(null)}
      >
        <View className="flex-1 justify-center items-center bg-black/70 px-6">
          <View className="w-full bg-card border border-border rounded-[24px] p-5 gap-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-ink text-lg font-bold font-nunitoBold">
                Add to {customGoal?.title}
              </Text>
              <Pressable onPress={() => setCustomGoal(null)}>
                <X size={20} color="#64748B" />
              </Pressable>
            </View>
            <TextInput
              value={customAmount}
              onChangeText={setCustomAmount}
              placeholder="250"
              placeholderTextColor="#64748B"
              keyboardType="decimal-pad"
              autoFocus
              className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-2xl font-extrabold"
              style={{ fontVariant: ['tabular-nums'] }}
            />
            <Pressable
              onPress={() => {
                const amt = Number(customAmount.replace(/[^0-9.]/g, ''));
                if (!customGoal || !Number.isFinite(amt) || amt <= 0) {
                  Alert.alert('Invalid Amount', 'Enter an amount greater than $0.');
                  return;
                }
                contributeMutation.mutate({ id: customGoal.id, amount: amt });
              }}
              disabled={contributeMutation.isPending}
              className="bg-teal rounded-full py-3.5 items-center justify-center"
              style={{
                minHeight: 48,
                shadowColor: '#00C9B7',
                shadowOffset: { width: 0, height: 5 },
                shadowOpacity: 0.34,
                shadowRadius: 10,
                elevation: 4,
              }}
            >
              {contributeMutation.isPending ? (
                <ActivityIndicator color="#253238" />
              ) : (
                <Text className="text-ink font-extrabold text-[15px] font-nunitoExtra">
                  Contribute Now
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      <CelebrationToast
        visible={Boolean(toastMessage)}
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
      />
    </SafeAreaView>
  );
}

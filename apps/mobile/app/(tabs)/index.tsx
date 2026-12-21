import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Info,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react-native';
import {
  getCategoryMeta,
  type CreateTransactionInput,
  type DataSource,
  type InsightItem,
  type NemoMood,
  type Transaction,
} from '@nemo/shared';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { api } from '@/lib/api';
import {
  formatCurrency,
  formatShortDate,
  getGreeting,
} from '@/lib/formatters';
import { useAppStore } from '@/store/useAppStore';
import { DataBadge } from '@/components/finance/DataBadge';
import { CategoryIcon } from '@/components/finance/CategoryIcon';
import { HealthScoreRing } from '@/components/finance/HealthScoreRing';
import { SafeToSpendCard } from '@/components/finance/SafeToSpendCard';
import { ExpenseDonutChart } from '@/components/finance/ExpenseDonutChart';
import { TransactionModal } from '@/components/finance/TransactionModal';
import {
  CelebrationToast,
  DashboardSkeleton,
  EmptyStateCard,
  ErrorBanner,
} from '@/components/finance/FinanceUI';

const MOOD_TAGLINES: Record<NemoMood, string> = {
  waving: 'Need any help today?',
  happy: 'Need any help? Everything looks on track.',
  thinking: 'I found a quick insight for you.',
  listening: "I'm here — ask me anything.",
  celebrating: 'Great job — you hit a new high!',
  concerned: 'One budget is getting a little tight.',
};

const INSIGHT_META: Record<
  InsightItem['type'],
  { label: string; color: string; bg: string; border: string; icon: React.ReactNode }
> = {
  positive: {
    label: 'WIN',
    color: '#00C9B7',
    bg: 'rgba(0, 201, 183,0.12)',
    border: 'rgba(0, 201, 183,0.32)',
    icon: <TrendingUp size={14} color="#00C9B7" />,
  },
  warning: {
    label: 'WATCH',
    color: '#6A5200',
    bg: '#FFF9E6',
    border: 'rgba(217, 164, 0, 0.35)',
    icon: <AlertTriangle size={14} color="#6A5200" />,
  },
  alert: {
    label: 'ALERT',
    color: '#E11D48',
    bg: 'rgba(248,113,113,0.12)',
    border: 'rgba(248,113,113,0.35)',
    icon: <AlertTriangle size={14} color="#E11D48" />,
  },
  tip: {
    label: 'TIP',
    color: '#38BDF8',
    bg: 'rgba(56,189,248,0.12)',
    border: 'rgba(56,189,248,0.32)',
    icon: <Info size={14} color="#38BDF8" />,
  },
};

export default function DashboardScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const demoUser = useAppStore((s) => s.demoUser);
  const storeCurrency = useAppStore((s) => s.currency);
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const clerkTokenGetter = useAppStore((s) => s.clerkTokenGetter);
  const authReady = isDemoMode || Boolean(clerkTokenGetter);

  const [txModalVisible, setTxModalVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.getDashboard(),
    enabled: authReady,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });

  const invalidateFinanceData = () => {
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['budgets'] });
    void queryClient.invalidateQueries({ queryKey: ['goals'] });
  };

  const saveTxMutation = useMutation({
    mutationFn: ({
      payload,
      existingId,
    }: {
      payload: CreateTransactionInput;
      existingId?: string;
    }) =>
      existingId
        ? api.updateTransaction(existingId, payload)
        : api.createTransaction(payload),
    onSuccess: (_data, vars) => {
      invalidateFinanceData();
      setTxModalVisible(false);
      setEditingTx(null);
      showToast(
        vars.existingId ? 'Updated!' : 'Saved!',
      );
    },
  });

  const deleteTxMutation = useMutation({
    mutationFn: (id: string) => api.deleteTransaction(id),
    onSuccess: () => {
      invalidateFinanceData();
      setTxModalVisible(false);
      setEditingTx(null);
      showToast('Transaction removed.');
    },
  });

  const dashboard = dashboardQuery.data;
  const currency = dashboard?.profile?.currency ?? storeCurrency ?? 'USD';

  const displayName =
    dashboard?.profile?.displayName ?? demoUser?.name ?? 'Friend';

  const budgetTotals = useMemo(() => {
    const budgets = dashboard?.budgets ?? [];
    return {
      limit: budgets.reduce((sum, b) => sum + b.monthlyLimit, 0),
      spent: budgets.reduce((sum, b) => sum + b.spent, 0),
    };
  }, [dashboard?.budgets]);

  const totalSavings = useMemo(() => {
    if (!dashboard) return { amount: 0, source: 'estimated' as DataSource };
    if (dashboard.profile && dashboard.profile.currentSavings > 0) {
      return {
        amount: dashboard.profile.currentSavings,
        source: dashboard.profile.dataSource,
      };
    }
    const goalSum = dashboard.goals.reduce((s, g) => s + g.currentAmount, 0);
    const allActual =
      dashboard.goals.length > 0 &&
      dashboard.goals.every((g) => g.dataSource === 'actual');
    return {
      amount: goalSum,
      source: allActual ? ('actual' as DataSource) : ('estimated' as DataSource),
    };
  }, [dashboard]);

  const askNemo = (prompt?: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (prompt) {
      router.push({ pathname: '/(tabs)/nemo', params: { prompt } });
    } else {
      router.push('/(tabs)/nemo');
    }
  };

  if (!dashboard && (dashboardQuery.isLoading || !authReady)) {
    return (
      <SafeAreaView className="flex-1 bg-obsidian" edges={['top']}>
        <DashboardSkeleton />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-obsidian" edges={['top']}>
      <ScrollView
        className="flex-1 bg-obsidian"
        contentContainerStyle={{ padding: 16, paddingBottom: 112, gap: 16 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={dashboardQuery.isRefetching}
            onRefresh={() => void dashboardQuery.refetch()}
            tintColor="#00C9B7"
            colors={['#00C9B7', '#FF829E']}
          />
        }
      >
        {dashboardQuery.isError && !dashboard ? (
          <ErrorBanner
            message={
              dashboardQuery.error instanceof Error
                ? dashboardQuery.error.message
                : "Couldn't load your dashboard. Pull down to retry."
            }
            onRetry={() => void dashboardQuery.refetch()}
          />
        ) : null}

        {dashboard ? (
          <>
            {/* 1. Contextual Real-Time 3D Nemo Mood Banner */}
            <Pressable
              onPress={() => askNemo()}
              className="bg-card border border-border rounded-[22px] p-3.5 flex-row items-center gap-3"
              style={{
                minHeight: 96,
                shadowColor: '#253238',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.06,
                shadowRadius: 14,
                elevation: 3,
              }}
            >
              <NemoAvatar mood={dashboard.mood} size={76} interactive={false} />
              <View className="flex-1 gap-0.5">
                <Text
                  style={{ fontFamily: 'Nunito_800ExtraBold' }}
                  className="text-ink text-[19px] leading-6 font-sans"
                >
                  {getGreeting(displayName)}
                </Text>
                <Text
                  style={{ fontFamily: 'Nunito_600SemiBold' }}
                  className="text-muted text-xs leading-4 font-sans"
                  numberOfLines={2}
                >
                  {MOOD_TAGLINES[dashboard.mood]}
                </Text>
              </View>
            </Pressable>

            {dashboardQuery.isError ? (
              <ErrorBanner
                title="Refresh failed"
                message="Showing your latest cached financial snapshot."
                onRetry={() => void dashboardQuery.refetch()}
              />
            ) : null}

            {/* 2. Safe-to-Spend Hero */}
            <SafeToSpendCard
              safeToSpend={dashboard.safeToSpend}
              monthlyIncome={dashboard.monthlyIncome.amount}
              monthlyExpenses={dashboard.monthlyExpenses.amount}
              budgetLimitTotal={budgetTotals.limit}
              budgetSpentTotal={budgetTotals.spent}
              currency={currency}
              onQuickAdd={() => {
                setEditingTx(null);
                setTxModalVisible(true);
              }}
            />

            {/* 3. 2x2 Metrics Grid */}
            <View className="gap-3">
              <View className="flex-row gap-3">
                <MetricTile
                  label="Monthly Income"
                  value={formatCurrency(dashboard.monthlyIncome.amount, currency)}
                  dataSource={dashboard.monthlyIncome.dataSource}
                  accent="#00C9B7"
                  icon={<ArrowDownLeft size={16} color="#00C9B7" />}
                />
                <MetricTile
                  label="Monthly Expenses"
                  value={formatCurrency(dashboard.monthlyExpenses.amount, currency)}
                  dataSource={dashboard.monthlyExpenses.dataSource}
                  accent="#FF829E"
                  icon={<ArrowUpRight size={16} color="#FF829E" />}
                />
              </View>
              <View className="flex-row gap-3">
                <MetricTile
                  label="Available Balance"
                  value={formatCurrency(dashboard.netCashFlow.amount, currency)}
                  dataSource={dashboard.netCashFlow.dataSource}
                  accent={dashboard.netCashFlow.amount >= 0 ? '#00C9B7' : '#E11D48'}
                  icon={
                    <Wallet
                      size={16}
                      color={dashboard.netCashFlow.amount >= 0 ? '#00C9B7' : '#E11D48'}
                    />
                  }
                  sublabel={`${(dashboard.netCashFlow.savingsRate * 100).toFixed(0)}% savings rate`}
                />
                <MetricTile
                  label="Total Savings"
                  value={formatCurrency(totalSavings.amount, currency)}
                  dataSource={totalSavings.source}
                  accent="#38BDF8"
                  icon={<PiggyBank size={16} color="#38BDF8" />}
                  sublabel={`${dashboard.goals.length} active ${dashboard.goals.length === 1 ? 'goal' : 'goals'}`}
                />
              </View>
            </View>

            {/* 4. Health Score Ring */}
            <HealthScoreRing
              healthScore={dashboard.healthScore}
              onAskNemo={(prompt) => askNemo(prompt)}
            />

            {/* 5. Expense Donut Chart */}
            <ExpenseDonutChart
              items={dashboard.categorySpend}
              currency={currency}
              onSelectCategory={(cat) =>
                router.push({ pathname: '/(tabs)/finances', params: { category: cat } })
              }
            />

            {/* 6. Quick Budget Progress */}
            <View className="bg-card border border-border rounded-[20px] p-4 gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-ink font-bold text-[17px] font-nunitoBold">
                  Budget Progress
                </Text>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push('/(tabs)/budgets');
                  }}
                  className="flex-row items-center gap-0.5 py-1"
                >
                  <Text className="text-teal text-xs font-bold font-nunitoBold">Manage</Text>
                  <ChevronRight size={14} color="#00C9B7" />
                </Pressable>
              </View>

              {dashboard.budgets.length === 0 ? (
                <Text className="text-muted text-xs py-2 font-sans">
                  No category budgets yet. Open Budgets to launch the Paycheck Auto-Splitter!
                </Text>
              ) : (
                <View className="gap-3">
                  {dashboard.budgets.slice(0, 4).map((b) => {
                    const meta = getCategoryMeta(b.category, 'expense');
                    const pct =
                      b.monthlyLimit > 0
                        ? Math.round((b.spent / b.monthlyLimit) * 100)
                        : 0;
                    const barColor =
                      pct >= 100 ? '#E11D48' : pct >= 75 ? '#D9A400' : '#00C9B7';
                    return (
                      <View key={b.id} className="gap-1.5">
                        <View className="flex-row items-center justify-between">
                          <View className="flex-row items-center gap-2 flex-1 pr-2">
                            <View
                              className="w-7 h-7 rounded-full items-center justify-center"
                              style={{ backgroundColor: `${meta.color}20` }}
                            >
                              <CategoryIcon
                                name={meta.icon}
                                size={14}
                                color={meta.color}
                              />
                            </View>
                            <Text className="text-ink text-[13px] font-semibold font-sans" numberOfLines={1}>
                              {meta.label}
                            </Text>
                            <DataBadge source={b.dataSource} dotOnly />
                          </View>
                          <Text
                            className="text-xs font-bold font-nunitoBold"
                            style={{ fontVariant: ['tabular-nums'], color: barColor }}
                          >
                            {formatCurrency(b.spent, currency)} /{' '}
                            {formatCurrency(b.monthlyLimit, currency)}
                          </Text>
                        </View>
                        <View className="h-2 rounded-full bg-elevated overflow-hidden">
                          <View
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(3, Math.min(100, pct))}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* 7. Savings Goals Horizontal Carousel */}
            <View className="gap-2.5">
              <View className="flex-row items-center justify-between px-0.5">
                <Text className="text-ink font-bold text-[18px] font-nunitoBold">Savings Goals</Text>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push('/(tabs)/budgets');
                  }}
                  className="flex-row items-center gap-0.5 py-1"
                >
                  <Text className="text-teal text-xs font-bold font-nunitoBold">See All</Text>
                  <ChevronRight size={14} color="#00C9B7" />
                </Pressable>
              </View>

              {dashboard.goals.length === 0 ? (
                <EmptyStateCard
                  icon={<PiggyBank size={22} color="#FF829E" />}
                  title="Set your first savings goal"
                  description="Track your emergency fund, dream trip, or next big milestone."
                  actionLabel="Create Goal"
                  onAction={() => router.push('/(tabs)/budgets')}
                />
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12, paddingRight: 4 }}
                >
                  {dashboard.goals.map((goal) => {
                    const pct =
                      goal.targetAmount > 0
                        ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100))
                        : 0;
                    return (
                      <Pressable
                        key={goal.id}
                        onPress={() => router.push('/(tabs)/budgets')}
                        className="bg-card border border-border rounded-[20px] p-4 gap-3"
                        style={{ width: 220 }}
                      >
                        <View className="flex-row items-center justify-between gap-2">
                          <View
                            className="w-9 h-9 rounded-full items-center justify-center"
                            style={{ backgroundColor: `${goal.color}22` }}
                          >
                            <CategoryIcon name={goal.icon} size={17} color={goal.color} />
                          </View>
                          <DataBadge source={goal.dataSource} compact />
                        </View>
                        <View className="gap-0.5">
                          <Text className="text-ink font-bold text-[15px] font-nunitoBold" numberOfLines={1}>
                            {goal.title}
                          </Text>
                          <Text
                            className="text-muted text-xs font-sans"
                            style={{ fontVariant: ['tabular-nums'] }}
                          >
                            {formatCurrency(goal.currentAmount, currency)} of{' '}
                            {formatCurrency(goal.targetAmount, currency)}
                          </Text>
                        </View>
                        <View className="gap-1">
                          <View className="h-2 rounded-full bg-elevated overflow-hidden">
                            <View
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(3, pct)}%`,
                                backgroundColor: goal.color || '#00C9B7',
                              }}
                            />
                          </View>
                          <Text
                            className="text-xs font-bold text-right font-nunitoBold"
                            style={{
                              color: goal.color || '#00C9B7',
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {pct}% funded
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>

            {/* 8. AI Personalized Insights Strip */}
            {dashboard.insights.length > 0 ? (
              <View className="gap-2.5">
                <View className="flex-row items-center gap-2 px-0.5">
                  <Sparkles size={16} color="#FF829E" />
                  <Text className="text-ink font-bold text-[18px] font-nunitoBold">
                    Nemo Insights
                  </Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12, paddingRight: 4 }}
                >
                  {dashboard.insights.map((insight) => {
                    const meta = INSIGHT_META[insight.type];
                    return (
                      <Pressable
                        key={insight.id}
                        onPress={() =>
                          askNemo(
                            `Tell me more about this insight: "${insight.title}" — ${insight.description}`,
                          )
                        }
                        className="bg-card rounded-[20px] p-4 gap-2.5 border"
                        style={{ width: 270, borderColor: meta.border }}
                      >
                        <View className="flex-row items-center justify-between gap-2">
                          <View
                            className="flex-row items-center gap-1.5 rounded-full px-2.5 py-1"
                            style={{ backgroundColor: meta.bg }}
                          >
                            {meta.icon}
                            <Text
                              className="text-[10px] font-bold uppercase tracking-wider font-nunitoBold"
                              style={{ color: meta.color }}
                            >
                              {meta.label}
                            </Text>
                          </View>
                          <DataBadge source={insight.dataSource} compact />
                        </View>
                        <Text className="text-ink font-bold text-[14px] font-nunitoBold" numberOfLines={2}>
                          {insight.title}
                        </Text>
                        <Text className="text-muted text-xs leading-4 font-sans" numberOfLines={3}>
                          {insight.description}
                        </Text>
                        {insight.metricValue ? (
                          <Text
                            className="text-xs font-extrabold font-nunitoExtra"
                            style={{
                              color: meta.color,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {insight.metricValue}
                          </Text>
                        ) : null}
                        <Text className="text-coral text-[11px] font-bold mt-auto font-nunitoBold">
                          Ask Nemo about this →
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* 9. Recent Transactions */}
            <View className="bg-card border border-border rounded-[20px] p-4 gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-ink font-bold text-[17px] font-nunitoBold">
                  Recent Transactions
                </Text>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push('/(tabs)/finances');
                  }}
                  className="flex-row items-center gap-0.5 py-1"
                >
                  <Text className="text-teal text-xs font-bold font-nunitoBold">View All</Text>
                  <ChevronRight size={14} color="#00C9B7" />
                </Pressable>
              </View>

              {dashboard.recentTransactions.length === 0 ? (
                <EmptyStateCard
                  icon={<Receipt size={20} color="#FF829E" />}
                  title="No transactions yet"
                  description="Tap the + button to log an expense, income, or scan a receipt."
                />
              ) : (
                <View className="gap-2">
                  {dashboard.recentTransactions.slice(0, 5).map((tx) => {
                    const meta = getCategoryMeta(tx.category, tx.type);
                    const isIncome = tx.type === 'income';
                    return (
                      <Pressable
                        key={tx.id}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setEditingTx(tx);
                          setTxModalVisible(true);
                        }}
                        className="flex-row items-center gap-3 p-2.5 rounded-2xl bg-elevated/70 border border-border/70"
                        style={{ minHeight: 58 }}
                      >
                        <View
                          className="w-10 h-10 rounded-full items-center justify-center"
                          style={{ backgroundColor: `${meta.color}20` }}
                        >
                          <CategoryIcon
                            name={meta.icon}
                            size={17}
                            color={meta.color}
                          />
                        </View>
                        <View className="flex-1 gap-0.5">
                          <View className="flex-row items-center gap-1.5">
                            <Text
                              className="text-ink text-[14px] font-semibold font-sans"
                              numberOfLines={1}
                            >
                              {tx.merchant}
                            </Text>
                            <DataBadge source={tx.dataSource} dotOnly />
                            {tx.isRecurring ? (
                              <Repeat size={11} color="#00C9B7" />
                            ) : null}
                          </View>
                          <Text className="text-muted text-[11px] font-sans" numberOfLines={1}>
                            {meta.label} · {formatShortDate(tx.date)}
                          </Text>
                        </View>
                        <Text
                          className="text-[14px] font-bold font-nunitoBold"
                          style={{
                            color: isIncome ? '#00C9B7' : '#253238',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatCurrency(isIncome ? tx.amount : -tx.amount, currency, {
                            showSign: true,
                          })}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Floating Quick-Add FAB */}
      <Pressable
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setEditingTx(null);
          setTxModalVisible(true);
        }}
        accessibilityLabel="Quick add transaction"
        className="absolute right-5 bottom-6 w-14 h-14 rounded-full bg-teal items-center justify-center"
        style={{
          shadowColor: '#00C9B7',
          shadowOpacity: 0.42,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <Plus size={26} color="#253238" strokeWidth={2.8} />
      </Pressable>

      <TransactionModal
        visible={txModalVisible}
        onClose={() => {
          setTxModalVisible(false);
          setEditingTx(null);
        }}
        editingTransaction={editingTx}
        isSubmitting={saveTxMutation.isPending}
        onSave={async (payload, existingId) => {
          await saveTxMutation.mutateAsync({ payload, existingId });
        }}
        onDelete={async (id) => {
          await deleteTxMutation.mutateAsync(id);
        }}
      />

      <CelebrationToast
        visible={Boolean(toastMessage)}
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
      />
    </SafeAreaView>
  );
}

function MetricTile({
  label,
  value,
  dataSource,
  accent,
  icon,
  sublabel,
}: {
  label: string;
  value: string;
  dataSource: DataSource;
  accent: string;
  icon: React.ReactNode;
  sublabel?: string;
}) {
  return (
    <View
      className="flex-1 bg-card border border-border rounded-[22px] p-3.5 gap-2"
      style={{
        shadowColor: '#253238',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
      }}
    >
      <View className="flex-row items-center justify-between gap-1">
        <View
          className="w-8 h-8 rounded-full items-center justify-center"
          style={{ backgroundColor: `${accent}18` }}
        >
          {icon}
        </View>
        <DataBadge source={dataSource} compact />
      </View>
      <View className="gap-0.5">
        <Text className="text-muted text-[11px] font-semibold font-sans" numberOfLines={1}>
          {label}
        </Text>
        <Text
          className="text-ink font-extrabold text-[19px] leading-6 font-nunitoExtra"
          style={{ fontVariant: ['tabular-nums'] }}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {value}
        </Text>
        {sublabel ? (
          <Text className="text-muted text-[10px] font-sans" numberOfLines={1}>
            {sublabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

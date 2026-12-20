import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import {
  Camera,
  Plus,
  Receipt,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  EXPENSE_CATEGORY_LIST,
  INCOME_SOURCE_LIST,
  getCategoryMeta,
  type CreateTransactionInput,
  type DataSource,
  type Transaction,
} from '@nemo/shared';
import { api } from '@/lib/api';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import { useAppStore } from '@/store/useAppStore';
import { DataBadge } from '@/components/finance/DataBadge';
import { CategoryIcon } from '@/components/finance/CategoryIcon';
import { TransactionModal } from '@/components/finance/TransactionModal';
import {
  CelebrationToast,
  EmptyStateCard,
  ErrorBanner,
  ListSkeleton,
} from '@/components/finance/FinanceUI';

type TypeFilter = 'all' | 'income' | 'expense';
type PeriodFilter = 'week' | 'month' | 'last_month' | 'all';

const PERIOD_OPTIONS: { id: PeriodFilter; label: string }[] = [
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'all', label: 'All Time' },
];

function parseIsoDate(dateStr: string): Date {
  const clean = dateStr.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(dateStr);
}

function matchesPeriod(dateStr: string, period: PeriodFilter): boolean {
  if (period === 'all') return true;
  const d = parseIsoDate(dateStr);
  if (Number.isNaN(d.getTime())) return true;
  const now = new Date();
  if (period === 'week') {
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);
    weekAgo.setHours(0, 0, 0, 0);
    return d >= weekAgo;
  }
  if (period === 'month') {
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth()
    );
  }
  // last_month
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return (
    d.getFullYear() === lastMonthDate.getFullYear() &&
    d.getMonth() === lastMonthDate.getMonth()
  );
}

export default function FinancesScreen() {
  const params = useLocalSearchParams<{ category?: string }>();
  const queryClient = useQueryClient();
  const currency = useAppStore((s) => s.currency) || 'USD';

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [modalVisible, setModalVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [autoScan, setAutoScan] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (params.category && typeof params.category === 'string') {
      setCategoryFilter(params.category.toLowerCase());
      setTypeFilter('expense');
    }
  }, [params.category]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const txQuery = useQuery({
    queryKey: ['transactions'],
    queryFn: () => api.getTransactions({ limit: 200 }),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['budgets'] });
    void queryClient.invalidateQueries({ queryKey: ['goals'] });
  };

  const saveMutation = useMutation({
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
      invalidateAll();
      setModalVisible(false);
      setEditingTx(null);
      setAutoScan(false);
      showToast(vars.existingId ? 'Transaction updated!' : 'Transaction added!');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteTransaction(id),
    onSuccess: () => {
      invalidateAll();
      setModalVisible(false);
      setEditingTx(null);
      showToast('Transaction deleted.');
    },
  });

  const availableCategories = useMemo(() => {
    if (typeFilter === 'income') return INCOME_SOURCE_LIST;
    if (typeFilter === 'expense') return EXPENSE_CATEGORY_LIST;
    const seen = new Set<string>();
    return [...EXPENSE_CATEGORY_LIST, ...INCOME_SOURCE_LIST].filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
  }, [typeFilter]);

  const filteredTransactions = useMemo(() => {
    const raw = txQuery.data?.transactions ?? [];
    const q = search.trim().toLowerCase();
    return raw
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (!matchesPeriod(tx.date, period)) return false;
        if (
          categoryFilter !== 'all' &&
          tx.category.toLowerCase() !== categoryFilter.toLowerCase()
        ) {
          return false;
        }
        if (q) {
          const hay = `${tx.merchant} ${tx.description ?? ''} ${tx.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [txQuery.data?.transactions, typeFilter, period, categoryFilter, search]);

  const summary = useMemo(() => {
    const totalIn = filteredTransactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const totalOut = filteredTransactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const inActual = filteredTransactions
      .filter((t) => t.type === 'income')
      .every((t) => t.dataSource === 'actual');
    const outActual = filteredTransactions
      .filter((t) => t.type === 'expense')
      .every((t) => t.dataSource === 'actual');
    const hasIn = filteredTransactions.some((t) => t.type === 'income');
    const hasOut = filteredTransactions.some((t) => t.type === 'expense');
    const inSource: DataSource = hasIn && inActual ? 'actual' : filteredTransactions.length === 0 ? 'estimated' : hasIn ? 'estimated' : 'actual';
    const outSource: DataSource = hasOut && outActual ? 'actual' : filteredTransactions.length === 0 ? 'estimated' : hasOut ? 'estimated' : 'actual';
    const netSource: DataSource =
      filteredTransactions.length > 0 &&
      filteredTransactions.every((t) => t.dataSource === 'actual')
        ? 'actual'
        : 'estimated';

    return {
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      inSource,
      outSource,
      netSource,
    };
  }, [filteredTransactions]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filteredTransactions) {
      const key = tx.date.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(tx);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredTransactions]);

  const confirmDelete = (tx: Transaction) => {
    Alert.alert(
      'Delete Transaction',
      `Are you sure you want to delete "${tx.merchant}" (${formatCurrency(tx.amount, currency)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            deleteMutation.mutate(tx.id);
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-obsidian" edges={['top']}>
      <ScrollView
        className="flex-1 bg-obsidian"
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={txQuery.isRefetching}
            onRefresh={() => void txQuery.refetch()}
            tintColor="#00C9B7"
            colors={['#00C9B7', '#FF829E']}
          />
        }
      >
        {/* Screen Header */}
        <View className="flex-row items-center justify-between gap-2">
          <View>
            <Text className="text-ink text-[26px] font-bold leading-8 font-nunitoBold">
              Transactions
            </Text>
            <Text className="text-muted text-xs font-sans">
              {filteredTransactions.length} matching{' '}
              {filteredTransactions.length === 1 ? 'record' : 'records'}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setEditingTx(null);
              setAutoScan(true);
              setModalVisible(true);
            }}
            className="flex-row items-center gap-1.5 rounded-full px-3.5 py-2.5 border"
            style={{
              backgroundColor: 'rgba(0, 201, 183,0.14)',
              borderColor: 'rgba(0, 201, 183,0.38)',
              minHeight: 42,
            }}
          >
            <Camera size={15} color="#00C9B7" />
            <Text className="text-teal text-xs font-bold font-nunitoBold">Scan Receipt</Text>
          </Pressable>
        </View>

        {/* Summary Strip */}
        <View className="flex-row gap-2.5">
          <SummaryPill
            label="Total In"
            value={formatCurrency(summary.totalIn, currency)}
            color="#00C9B7"
            source={summary.inSource}
          />
          <SummaryPill
            label="Total Out"
            value={formatCurrency(summary.totalOut, currency)}
            color="#FF829E"
            source={summary.outSource}
          />
          <SummaryPill
            label="Net"
            value={formatCurrency(summary.net, currency, { showSign: true })}
            color={summary.net >= 0 ? '#00C9B7' : '#E11D48'}
            source={summary.netSource}
          />
        </View>

        {/* Search Bar */}
        <View className="flex-row items-center bg-card border border-border rounded-[14px] px-3.5 gap-2">
          <Search size={17} color="#64748B" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search merchant, description, category..."
            placeholderTextColor="#64748B"
            className="flex-1 text-ink text-sm py-3"
          />
          {search.length > 0 ? (
            <Pressable
              onPress={() => setSearch('')}
              hitSlop={10}
              accessibilityLabel="Clear search"
            >
              <X size={16} color="#64748B" />
            </Pressable>
          ) : null}
        </View>

        {/* Segmented Control: All / Income / Expense */}
        <View className="flex-row bg-card border border-border rounded-[14px] p-1">
          {(['all', 'income', 'expense'] as const).map((opt) => {
            const active = typeFilter === opt;
            return (
              <Pressable
                key={opt}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setTypeFilter(opt);
                  setCategoryFilter('all');
                }}
                className="flex-1 py-2.5 rounded-[10px] items-center justify-center"
                style={{
                  backgroundColor: active ? '#F7F4EE' : 'transparent',
                  borderWidth: active ? 1 : 0,
                  borderColor: active ? '#00C9B7' : 'transparent',
                  minHeight: 40,
                }}
              >
                <Text
                  className="text-xs font-bold capitalize font-nunitoBold"
                  style={{ color: active ? '#253238' : '#64748B' }}
                >
                  {opt}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Time Period Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setPeriod(opt.id);
                }}
                className="px-3.5 py-2 rounded-full border"
                style={{
                  backgroundColor: active
                    ? 'rgba(255, 130, 158,0.16)'
                    : '#FFFFFF',
                  borderColor: active ? '#FF829E' : '#E5DFD5',
                  minHeight: 36,
                  justifyContent: 'center',
                }}
              >
                <Text
                  className="text-xs font-semibold font-sans"
                  style={{ color: active ? '#FF829E' : '#64748B' }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Category Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              setCategoryFilter('all');
            }}
            className="px-3.5 py-2 rounded-full border"
            style={{
              backgroundColor:
                categoryFilter === 'all' ? 'rgba(0, 201, 183,0.16)' : '#FFFFFF',
              borderColor: categoryFilter === 'all' ? '#00C9B7' : '#E5DFD5',
              minHeight: 36,
              justifyContent: 'center',
            }}
          >
            <Text
              className="text-xs font-semibold font-sans"
              style={{
                color: categoryFilter === 'all' ? '#00C9B7' : '#64748B',
              }}
            >
              All Categories
            </Text>
          </Pressable>
          {availableCategories.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setCategoryFilter(active ? 'all' : cat.id);
                }}
                className="flex-row items-center gap-1.5 px-3 py-2 rounded-full border"
                style={{
                  backgroundColor: active ? `${cat.color}22` : '#FFFFFF',
                  borderColor: active ? cat.color : '#E5DFD5',
                  minHeight: 36,
                }}
              >
                <CategoryIcon
                  name={cat.icon}
                  size={13}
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

        {/* Transaction List */}
        {txQuery.isError ? (
          <ErrorBanner
            message={
              txQuery.error instanceof Error
                ? txQuery.error.message
                : 'Failed to load transactions.'
            }
            onRetry={() => void txQuery.refetch()}
          />
        ) : null}

        {txQuery.isLoading ? (
          <ListSkeleton count={6} />
        ) : groupedByDate.length === 0 ? (
          <EmptyStateCard
            icon={<Receipt size={22} color="#FF829E" />}
            title="No transactions match"
            description="Try clearing a filter or log a new expense, income, or AI-scanned receipt."
            actionLabel="Add Transaction"
            onAction={() => {
              setEditingTx(null);
              setAutoScan(false);
              setModalVisible(true);
            }}
          />
        ) : (
          <View className="gap-4">
            {groupedByDate.map(([dateKey, items]) => (
              <View key={dateKey} className="gap-2">
                <Text className="text-muted text-xs font-bold uppercase tracking-wider px-1 font-nunitoBold">
                  {formatShortDate(dateKey)}
                </Text>
                <View className="gap-2">
                  {items.map((tx) => {
                    const meta = getCategoryMeta(tx.category, tx.type);
                    const isIncome = tx.type === 'income';
                    return (
                      <Pressable
                        key={tx.id}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setEditingTx(tx);
                          setAutoScan(false);
                          setModalVisible(true);
                        }}
                        className="bg-card border border-border rounded-[18px] p-3.5 flex-row items-center gap-3"
                        style={{ minHeight: 68 }}
                      >
                        <View
                          className="w-11 h-11 rounded-full items-center justify-center"
                          style={{ backgroundColor: `${meta.color}20` }}
                        >
                          <CategoryIcon
                            name={meta.icon}
                            size={19}
                            color={meta.color}
                          />
                        </View>

                        <View className="flex-1 gap-1">
                          <View className="flex-row items-center gap-1.5">
                            <Text
                              className="text-ink text-[15px] font-bold font-nunitoBold"
                              numberOfLines={1}
                            >
                              {tx.merchant}
                            </Text>
                            <DataBadge source={tx.dataSource} dotOnly />
                          </View>
                          <View className="flex-row items-center flex-wrap gap-1.5">
                            <View
                              className="rounded-full px-2 py-0.5"
                              style={{ backgroundColor: `${meta.color}1C` }}
                            >
                              <Text
                                className="text-[10px] font-bold font-nunitoBold"
                                style={{ color: meta.color }}
                              >
                                {meta.label}
                              </Text>
                            </View>
                            {tx.isRecurring ? (
                              <View
                                className="flex-row items-center gap-1 rounded-full px-2 py-0.5"
                                style={{ backgroundColor: 'rgba(0, 201, 183,0.14)' }}
                              >
                                <Repeat size={9} color="#00C9B7" />
                                <Text className="text-teal text-[10px] font-bold font-nunitoBold">
                                  Recurring
                                </Text>
                              </View>
                            ) : null}
                            {tx.description ? (
                              <Text
                                className="text-muted text-[11px] flex-1 font-sans"
                                numberOfLines={1}
                              >
                                {tx.description}
                              </Text>
                            ) : null}
                          </View>
                        </View>

                        <View className="items-end gap-1.5">
                          <Text
                            className="text-[15px] font-extrabold font-nunitoExtra"
                            style={{
                              color: isIncome ? '#00C9B7' : '#253238',
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {formatCurrency(isIncome ? tx.amount : -tx.amount, currency, {
                              showSign: true,
                            })}
                          </Text>
                          <Pressable
                            onPress={() => confirmDelete(tx)}
                            hitSlop={8}
                            className="p-1"
                            accessibilityLabel={`Delete ${tx.merchant}`}
                          >
                            <Trash2 size={14} color="#64748B" />
                          </Pressable>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Floating + Add Button */}
      <Pressable
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setEditingTx(null);
          setAutoScan(false);
          setModalVisible(true);
        }}
        accessibilityLabel="Add transaction"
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
        visible={modalVisible}
        onClose={() => {
          setModalVisible(false);
          setEditingTx(null);
          setAutoScan(false);
        }}
        editingTransaction={editingTx}
        autoTriggerScan={autoScan}
        isSubmitting={saveMutation.isPending}
        onSave={async (payload, existingId) => {
          await saveMutation.mutateAsync({ payload, existingId });
        }}
        onDelete={async (id) => {
          await deleteMutation.mutateAsync(id);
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

function SummaryPill({
  label,
  value,
  color,
  source,
}: {
  label: string;
  value: string;
  color: string;
  source: DataSource;
}) {
  return (
    <View className="flex-1 bg-card border border-border rounded-2xl p-3 gap-1.5">
      <View className="flex-row items-center justify-between gap-1">
        <Text className="text-muted text-[10px] font-bold uppercase tracking-wider font-nunitoBold">
          {label}
        </Text>
        <DataBadge source={source} dotOnly />
      </View>
      <Text
        className="font-extrabold text-[15px] font-nunitoExtra"
        style={{ color, fontVariant: ['tabular-nums'] }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <DataBadge source={source} compact />
    </View>
  );
}

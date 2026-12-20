import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PieChart } from 'react-native-gifted-charts';
import * as Haptics from 'expo-haptics';
import { PieChart as PieIcon } from 'lucide-react-native';
import type { CategorySpendItem } from '@nemo/shared';
import { formatCurrency } from '@/lib/formatters';
import { DataBadge } from './DataBadge';

export interface ExpenseDonutChartProps {
  items: CategorySpendItem[];
  currency?: string;
  onSelectCategory?: (category: string) => void;
}

export function ExpenseDonutChart({
  items,
  currency = 'USD',
  onSelectCategory,
}: ExpenseDonutChartProps) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const total = useMemo(
    () => items.reduce((sum, item) => sum + item.amount, 0),
    [items],
  );

  const overallSource = useMemo(
    () =>
      items.length > 0 && items.every((i) => i.dataSource === 'actual')
        ? ('actual' as const)
        : ('estimated' as const),
    [items],
  );

  const selectedItem = items.find((i) => i.category === selectedCategory) ?? null;

  const pieData = useMemo(
    () =>
      items.slice(0, 8).map((item) => {
        const isSelected = selectedCategory === item.category;
        const dimmed = selectedCategory !== null && !isSelected;
        return {
          value: Math.max(0.01, item.amount),
          color: dimmed ? `${item.color}55` : item.color,
          focused: isSelected,
          onPress: () => {
            void Haptics.selectionAsync();
            setSelectedCategory((prev) =>
              prev === item.category ? null : item.category,
            );
          },
        };
      }),
    [items, selectedCategory],
  );

  if (items.length === 0 || total <= 0) {
    return (
      <View className="bg-card border border-border rounded-[20px] p-5 items-center gap-2">
        <View className="w-12 h-12 rounded-full bg-elevated border border-border items-center justify-center">
          <PieIcon size={20} color="#64748B" />
        </View>
        <Text className="text-ink font-semibold text-[15px] font-sans">
          No spending breakdown yet
        </Text>
        <Text className="text-muted text-xs text-center font-sans">
          Log an expense or scan a receipt to see where your money goes.
        </Text>
      </View>
    );
  }

  return (
    <View className="bg-card border border-border rounded-[20px] p-4 gap-4">
      <View className="flex-row items-center justify-between gap-2">
        <View>
          <Text className="text-ink font-bold text-[17px] font-nunitoBold">
            Spending Breakdown
          </Text>
          <Text className="text-muted text-xs font-sans">
            Tap any slice or category to inspect
          </Text>
        </View>
        <DataBadge source={selectedItem?.dataSource ?? overallSource} compact />
      </View>

      <View className="items-center justify-center py-1">
        <PieChart
          donut
          data={pieData}
          radius={88}
          innerRadius={60}
          innerCircleColor="#FFFFFF"
          focusOnPress
          extraRadius={7}
          backgroundColor="#FFFFFF"
          strokeColor="#FFFCF8"
          strokeWidth={2}
          centerLabelComponent={() => (
            <View className="items-center justify-center px-2">
              <Text
                className="text-muted text-[10px] font-bold uppercase tracking-wider font-nunitoBold"
                numberOfLines={1}
              >
                {selectedItem ? selectedItem.label : 'Total Spent'}
              </Text>
              <Text
                className="text-ink font-extrabold text-[18px] leading-6 mt-0.5 font-nunitoExtra"
                style={{ fontVariant: ['tabular-nums'] }}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatCurrency(selectedItem ? selectedItem.amount : total, currency)}
              </Text>
              <Text
                className="text-[11px] font-semibold font-sans"
                style={{
                  color: selectedItem ? selectedItem.color : '#00C9B7',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {selectedItem ? `${selectedItem.percentage.toFixed(1)}%` : `${items.length} categories`}
              </Text>
            </View>
          )}
        />
      </View>

      {/* Interactive Legend */}
      <View className="gap-2">
        {items.slice(0, 6).map((item) => {
          const isSelected = selectedCategory === item.category;
          return (
            <Pressable
              key={item.category}
              onPress={() => {
                void Haptics.selectionAsync();
                if (isSelected && onSelectCategory) {
                  onSelectCategory(item.category);
                } else {
                  setSelectedCategory(isSelected ? null : item.category);
                }
              }}
              className="flex-row items-center justify-between px-3 py-2.5 rounded-[14px] border"
              style={{
                backgroundColor: isSelected ? '#F7F4EE' : 'rgba(247, 244, 238,0.45)',
                borderColor: isSelected ? item.color : '#E5DFD5',
                minHeight: 44,
              }}
            >
              <View className="flex-row items-center gap-2.5 flex-1 pr-2">
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 9999,
                    backgroundColor: item.color,
                  }}
                />
                <Text
                  className="text-ink text-[13px] font-semibold font-sans"
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
                <DataBadge source={item.dataSource} dotOnly />
              </View>

              <View className="flex-row items-center gap-3">
                <Text
                  className="text-muted text-xs font-medium font-nunitoMedium"
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {item.percentage.toFixed(0)}%
                </Text>
                <Text
                  className="text-ink text-[13px] font-bold font-nunitoBold"
                  style={{ fontVariant: ['tabular-nums'], minWidth: 64, textAlign: 'right' }}
                >
                  {formatCurrency(item.amount, currency)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {selectedItem && onSelectCategory ? (
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onSelectCategory(selectedItem.category);
          }}
          className="rounded-[12px] py-2.5 px-3 border items-center"
          style={{
            backgroundColor: 'rgba(255, 130, 158,0.1)',
            borderColor: 'rgba(255, 130, 158,0.35)',
            minHeight: 44,
            justifyContent: 'center',
          }}
        >
          <Text className="text-coral text-xs font-bold font-nunitoBold">
            View {selectedItem.label} Transactions →
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default ExpenseDonutChart;

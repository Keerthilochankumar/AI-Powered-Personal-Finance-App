import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  EXPENSE_CATEGORY_LIST,
  INCOME_SOURCE_LIST,
  type CreateTransactionInput,
  type DataSource,
  type ReceiptScanResult,
  type Transaction,
  type TransactionSource,
  type TransactionType,
} from '@nemo/shared';
import { api } from '@/lib/api';
import { DataBadge } from './DataBadge';
import { CategoryIcon } from './CategoryIcon';

export interface TransactionModalProps {
  visible: boolean;
  onClose: () => void;
  editingTransaction?: Transaction | null;
  initialType?: TransactionType;
  autoTriggerScan?: boolean;
  isSubmitting?: boolean;
  onSave: (payload: CreateTransactionInput, existingId?: string) => Promise<void> | void;
  onDelete?: (id: string) => Promise<void> | void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function TransactionModal({
  visible,
  onClose,
  editingTransaction,
  initialType = 'expense',
  autoTriggerScan = false,
  isSubmitting = false,
  onSave,
  onDelete,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(initialType);
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(
    initialType === 'income' ? 'salary' : 'groceries',
  );
  const [date, setDate] = useState(getTodayIso());
  const [isRecurring, setIsRecurring] = useState(false);
  const [dataSource, setDataSource] = useState<DataSource>('actual');
  const [source, setSource] = useState<TransactionSource>('manual');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Receipt AI state
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ReceiptScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setFormError(null);
    setScanError(null);
    setScanResult(null);

    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmount(String(editingTransaction.amount));
      setMerchant(editingTransaction.merchant);
      setDescription(editingTransaction.description ?? '');
      setCategory(editingTransaction.category);
      setDate(editingTransaction.date.slice(0, 10));
      setIsRecurring(editingTransaction.isRecurring);
      setDataSource(editingTransaction.dataSource);
      setSource(editingTransaction.source);
      setNotes(editingTransaction.notes ?? '');
    } else {
      setType(initialType);
      setAmount('');
      setMerchant('');
      setDescription('');
      setCategory(initialType === 'income' ? 'salary' : 'groceries');
      setDate(getTodayIso());
      setIsRecurring(false);
      setDataSource('actual');
      setSource('manual');
      setNotes('');
    }
  }, [visible, editingTransaction, initialType]);

  const categoryList =
    type === 'income' ? INCOME_SOURCE_LIST : EXPENSE_CATEGORY_LIST;

  const handleTypeChange = (nextType: TransactionType) => {
    if (nextType === type) return;
    void Haptics.selectionAsync();
    setType(nextType);
    const list =
      nextType === 'income' ? INCOME_SOURCE_LIST : EXPENSE_CATEGORY_LIST;
    if (!list.some((c) => c.id === category)) {
      setCategory(list[0].id);
    }
  };

  const processScannedAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await api.scanReceiptImage({
        uri: asset.uri,
        name: asset.fileName ?? 'receipt.jpg',
        mimeType: asset.mimeType ?? 'image/jpeg',
      });
      setScanResult(result);
      setType('expense');
      setMerchant(result.merchant || 'Receipt Merchant');
      setAmount(Number(result.total.toFixed(2)).toString());
      if (result.date) setDate(result.date.slice(0, 10));
      const suggestedLower = result.suggestedCategory.trim().toLowerCase();
      const matched = EXPENSE_CATEGORY_LIST.find(
        (c) =>
          c.id.toLowerCase() === suggestedLower ||
          c.label.toLowerCase() === suggestedLower,
      );
      setCategory(matched?.id ?? 'other');
      if (result.lineItems.length > 0) {
        const preview = result.lineItems
          .slice(0, 3)
          .map((i) => `${i.quantity > 1 ? `${i.quantity}x ` : ''}${i.name}`)
          .join(', ');
        setDescription(preview);
      }
      setSource('receipt');
      setDataSource('actual');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not scan receipt. Please enter details manually.';
      setScanError(msg);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanReceipt = async (mode: 'camera' | 'library') => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setScanError(null);

    try {
      if (mode === 'camera') {
        if (Platform.OS === 'web') {
          setScanError('Camera capture is unavailable on web. Choose from library instead.');
          return;
        }
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setScanError('Camera permission is required to scan receipts.');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.8,
          allowsEditing: true,
        });
        if (!result.canceled && result.assets[0]) {
          await processScannedAsset(result.assets[0]);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted && Platform.OS !== 'web') {
          setScanError('Photo library permission is required to pick a receipt image.');
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.8,
          allowsEditing: true,
        });
        if (!result.canceled && result.assets[0]) {
          await processScannedAsset(result.assets[0]);
        }
      }
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to open image picker.',
      );
    }
  };

  const promptScanChoice = () => {
    if (Platform.OS === 'web') {
      void handleScanReceipt('library');
      return;
    }
    Alert.alert('Scan Receipt with AI', 'Choose a source for your receipt photo', [
      { text: 'Take Photo', onPress: () => void handleScanReceipt('camera') },
      { text: 'Choose from Library', onPress: () => void handleScanReceipt('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  useEffect(() => {
    if (visible && autoTriggerScan && !editingTransaction) {
      const timer = setTimeout(() => {
        promptScanChoice();
      }, 280);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, autoTriggerScan]);

  const handleSubmit = async () => {
    setFormError(null);
    const parsedAmount = Number(amount.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Please enter a valid positive amount.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    const cleanMerchant = merchant.trim() || description.trim();
    if (!cleanMerchant) {
      setFormError('Please enter a merchant or description.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    const cleanDate = /^\d{4}-\d{2}-\d{2}/.test(date.trim())
      ? date.trim().slice(0, 10)
      : getTodayIso();

    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await onSave(
      {
        type,
        amount: parsedAmount,
        category,
        merchant: cleanMerchant,
        description: description.trim() || null,
        date: cleanDate,
        source,
        dataSource,
        isRecurring,
        notes: notes.trim() || null,
      },
      editingTransaction?.id,
    );
  };

  const confirmDelete = () => {
    if (!editingTransaction || !onDelete) return;
    Alert.alert(
      'Delete Transaction',
      `Remove "${editingTransaction.merchant}" from your history?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            void onDelete(editingTransaction.id);
          },
        },
      ],
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        className="flex-1 justify-end bg-black/70"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable className="flex-1" onPress={onClose} />
        <View className="bg-card border-t border-border rounded-t-[28px] max-h-[92%] pt-3 pb-6">
          <View className="w-10 h-1 bg-border rounded-full self-center mb-3" />

          {/* Header */}
          <View className="flex-row items-center justify-between px-5 pb-3 border-b border-border/70">
            <View className="flex-row items-center gap-2.5">
              <Text className="text-ink text-xl font-bold font-nunitoBold">
                {editingTransaction ? 'Edit Transaction' : 'Log Transaction'}
              </Text>
              <DataBadge source={dataSource} compact />
            </View>
            <View className="flex-row items-center gap-2">
              {editingTransaction && onDelete ? (
                <Pressable
                  onPress={confirmDelete}
                  className="w-10 h-10 rounded-full items-center justify-center border"
                  style={{
                    backgroundColor: 'rgba(248,113,113,0.12)',
                    borderColor: 'rgba(248,113,113,0.35)',
                  }}
                  accessibilityLabel="Delete transaction"
                >
                  <Trash2 size={17} color="#E11D48" />
                </Pressable>
              ) : null}
              <Pressable
                onPress={onClose}
                className="w-10 h-10 rounded-full bg-elevated border border-border items-center justify-center"
                accessibilityLabel="Close modal"
              >
                <X size={18} color="#64748B" />
              </Pressable>
            </View>
          </View>

          <ScrollView
            className="px-5"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 16, paddingBottom: 24, gap: 14 }}
          >
            {/* Scan Receipt with AI Banner */}
            {!editingTransaction ? (
              <View
                className="rounded-2xl p-3.5 border gap-2.5"
                style={{
                  backgroundColor: 'rgba(0, 201, 183,0.07)',
                  borderColor: 'rgba(0, 201, 183,0.28)',
                }}
              >
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1">
                    <Sparkles size={16} color="#00C9B7" />
                    <Text className="text-ink text-sm font-bold font-nunitoBold">
                      Scan Receipt with AI
                    </Text>
                  </View>
                  {scanResult ? (
                    <View
                      className="rounded-full px-2.5 py-1 flex-row items-center gap-1"
                      style={{ backgroundColor: 'rgba(0, 201, 183,0.16)' }}
                    >
                      <CheckCircle2 size={12} color="#00C9B7" />
                      <Text className="text-teal text-[10px] font-bold uppercase font-nunitoBold">
                        {Math.round(scanResult.confidence * 100)}% Match
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View className="flex-row gap-2">
                  <Pressable
                    onPress={() => void handleScanReceipt('camera')}
                    disabled={isScanning}
                    className="flex-1 flex-row items-center justify-center gap-1.5 rounded-[12px] py-2.5 border border-border bg-elevated"
                    style={{ minHeight: 44 }}
                  >
                    <Camera size={15} color="#00C9B7" />
                    <Text className="text-ink text-xs font-semibold font-sans">Camera</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleScanReceipt('library')}
                    disabled={isScanning}
                    className="flex-1 flex-row items-center justify-center gap-1.5 rounded-[12px] py-2.5 border border-border bg-elevated"
                    style={{ minHeight: 44 }}
                  >
                    <ImageIcon size={15} color="#FF829E" />
                    <Text className="text-ink text-xs font-semibold font-sans">Library</Text>
                  </Pressable>
                </View>

                {isScanning ? (
                  <View className="flex-row items-center gap-2 py-1">
                    <ActivityIndicator size="small" color="#00C9B7" />
                    <Text className="text-teal text-xs font-medium font-nunitoMedium">
                      Nemo is reading your receipt...
                    </Text>
                  </View>
                ) : null}
                {scanError ? (
                  <Text className="text-alert text-xs font-sans">{scanError}</Text>
                ) : null}
                {scanResult ? (
                  <Text className="text-muted text-xs font-sans">
                    Auto-filled from receipt: {scanResult.merchant} (${scanResult.total.toFixed(2)})
                    {scanResult.lineItems.length > 0
                      ? ` · ${scanResult.lineItems.length} items detected`
                      : ''}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Income / Expense Toggle */}
            <View className="flex-row bg-elevated rounded-[14px] p-1 border border-border">
              {(['expense', 'income'] as const).map((option) => {
                const active = type === option;
                return (
                  <Pressable
                    key={option}
                    onPress={() => handleTypeChange(option)}
                    className="flex-1 py-2.5 rounded-[10px] items-center justify-center"
                    style={{
                      backgroundColor: active
                        ? option === 'income'
                          ? 'rgba(0, 201, 183,0.18)'
                          : 'rgba(255, 130, 158,0.18)'
                        : 'transparent',
                      borderWidth: active ? 1 : 0,
                      borderColor:
                        option === 'income'
                          ? 'rgba(0, 201, 183,0.45)'
                          : 'rgba(255, 130, 158,0.45)',
                      minHeight: 42,
                    }}
                  >
                    <Text
                      className="text-sm font-bold capitalize font-nunitoBold"
                      style={{
                        color: active
                          ? option === 'income'
                            ? '#00C9B7'
                            : '#FF829E'
                          : '#64748B',
                      }}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Amount */}
            <View className="gap-1.5">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                Amount ($)
              </Text>
              <View className="flex-row items-center bg-elevated border border-border rounded-[14px] px-4">
                <Text
                  className="text-muted text-2xl font-bold mr-2 font-nunitoBold"
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  $
                </Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  placeholder="0.00"
                  placeholderTextColor="#475569"
                  keyboardType="decimal-pad"
                  className="flex-1 text-ink text-2xl font-extrabold py-3"
                  style={{ fontVariant: ['tabular-nums'] }}
                />
              </View>
            </View>

            {/* Merchant */}
            <View className="gap-1.5">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                {type === 'income' ? 'Source / Payer' : 'Merchant'}
              </Text>
              <TextInput
                value={merchant}
                onChangeText={setMerchant}
                placeholder={
                  type === 'income' ? 'e.g. Acme Corp Payroll' : 'e.g. Whole Foods'
                }
                placeholderTextColor="#64748B"
                className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-[15px]"
              />
            </View>

            {/* Category Chips */}
            <View className="gap-2">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                Category
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {categoryList.map((cat) => {
                  const selected = category === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setCategory(cat.id);
                      }}
                      className="flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-full border"
                      style={{
                        backgroundColor: selected ? `${cat.color}22` : '#F7F4EE',
                        borderColor: selected ? cat.color : '#E5DFD5',
                        minHeight: 40,
                      }}
                    >
                      <CategoryIcon
                        name={cat.icon}
                        size={14}
                        color={selected ? cat.color : '#64748B'}
                      />
                      <Text
                        className="text-xs font-semibold font-sans"
                        style={{ color: selected ? '#253238' : '#64748B' }}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Description */}
            <View className="gap-1.5">
              <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                Description (Optional)
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Quick note about this transaction"
                placeholderTextColor="#64748B"
                className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-sm"
              />
            </View>

            {/* Date */}
            <View className="gap-1.5">
              <View className="flex-row items-center justify-between">
                <Text className="text-muted text-xs font-semibold uppercase tracking-wider font-sans">
                  Date
                </Text>
                <View className="flex-row gap-2">
                  <Pressable
                    onPress={() => setDate(getTodayIso())}
                    className="px-2.5 py-1 rounded-full bg-elevated border border-border"
                  >
                    <Text className="text-teal text-[11px] font-semibold font-sans">Today</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setDate(getYesterdayIso())}
                    className="px-2.5 py-1 rounded-full bg-elevated border border-border"
                  >
                    <Text className="text-muted text-[11px] font-semibold font-sans">Yesterday</Text>
                  </Pressable>
                </View>
              </View>
              <TextInput
                value={date}
                onChangeText={setDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#64748B"
                className="bg-elevated border border-border rounded-[14px] px-4 py-3 text-ink text-sm"
                style={{ fontVariant: ['tabular-nums'] }}
              />
            </View>

            {/* Data Source Toggle (Actual vs Estimated) */}
            <View className="flex-row items-center justify-between bg-elevated border border-border rounded-[14px] px-4 py-3">
              <View className="gap-0.5 flex-1 pr-3">
                <Text className="text-ink text-sm font-semibold font-sans">Data Confidence</Text>
                <Text className="text-muted text-xs font-sans">
                  Mark as Actual if verified, or Estimated for a rough figure
                </Text>
              </View>
              <View className="flex-row gap-1.5">
                {(['actual', 'estimated'] as const).map((ds) => {
                  const active = dataSource === ds;
                  return (
                    <Pressable
                      key={ds}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setDataSource(ds);
                      }}
                      className="px-3 py-1.5 rounded-full border"
                      style={{
                        backgroundColor: active
                          ? ds === 'actual'
                            ? '#D9FAF2'
                            : '#FFF9E6'
                          : 'transparent',
                        borderColor: active
                          ? ds === 'actual'
                            ? '#00C9B7'
                            : '#D9A400'
                          : '#E5DFD5',
                      }}
                    >
                      <Text
                        className="text-[10px] font-bold uppercase font-nunitoBold"
                        style={{
                          color: active
                            ? ds === 'actual'
                              ? '#00786C'
                              : '#6A5200'
                            : '#64748B',
                        }}
                      >
                        {ds}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Recurring Toggle */}
            <View className="flex-row items-center justify-between bg-elevated border border-border rounded-[14px] px-4 py-3">
              <View className="flex-row items-center gap-2.5 flex-1 pr-3">
                <Repeat size={17} color={isRecurring ? '#00C9B7' : '#64748B'} />
                <View>
                  <Text className="text-ink text-sm font-semibold font-sans">
                    Recurring transaction
                  </Text>
                  <Text className="text-muted text-xs font-sans">
                    Tracked in Subscription Detector
                  </Text>
                </View>
              </View>
              <Switch
                value={isRecurring}
                onValueChange={(val) => {
                  void Haptics.selectionAsync();
                  setIsRecurring(val);
                }}
                trackColor={{ false: '#E5DFD5', true: 'rgba(0, 201, 183,0.45)' }}
                thumbColor={isRecurring ? '#00C9B7' : '#64748B'}
              />
            </View>

            {formError ? (
              <View
                className="rounded-[12px] px-3.5 py-2.5 border"
                style={{
                  backgroundColor: 'rgba(248,113,113,0.12)',
                  borderColor: 'rgba(248,113,113,0.35)',
                }}
              >
                <Text className="text-alert text-xs font-medium font-nunitoMedium">{formError}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={() => void handleSubmit()}
              disabled={isSubmitting}
              className="bg-teal rounded-full py-4 items-center justify-center flex-row gap-2 mt-1"
              style={{
                minHeight: 52,
                opacity: isSubmitting ? 0.65 : 1,
                shadowColor: '#00C9B7',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.35,
                shadowRadius: 12,
                elevation: 5,
              }}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#253238" />
              ) : (
                <Text className="text-ink font-extrabold text-[15px] font-nunitoExtra">
                  {editingTransaction ? 'Save Changes' : 'Add Transaction'}
                </Text>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default TransactionModal;

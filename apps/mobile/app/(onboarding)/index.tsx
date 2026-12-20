import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import Slider from '@react-native-community/slider';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react-native';
import {
  EXPENSE_CATEGORY_LIST,
  INCOME_SOURCE_LIST,
  type ExpenseCategoryId,
  type NemoMood,
  type StatementTransaction,
} from '@nemo/shared';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/formatters';
import { useAppStore } from '@/store/useAppStore';

const TOTAL_STEPS = 6;
const STEP_LABELS = [
  'About',
  'Income',
  'Expenses',
  'Savings',
  'Goals',
  'Statement',
];

const AGE_RANGES = ['18–24', '25–34', '35–44', '45–54', '55+'];
const EMPLOYMENT_STATUSES = [
  'Full-time',
  'Part-time',
  'Freelance',
  'Student',
  'Business Owner',
];
const PAY_FREQUENCIES = ['Weekly', 'Bi-weekly', 'Semi-monthly', 'Monthly'];

const ONBOARDING_EXPENSE_IDS: ExpenseCategoryId[] = [
  'housing',
  'groceries',
  'transportation',
  'utilities',
  'shopping',
  'entertainment',
  'subscriptions',
  'healthcare',
  'dining',
  'other',
];

const GOAL_OPTIONS = [
  { id: 'emergency_fund', label: 'Build Emergency Fund', subtitle: '3–6 months runway' },
  { id: 'pay_debt', label: 'Pay Off Debt', subtitle: 'Lower interest burden' },
  { id: 'travel', label: 'Save for a Trip', subtitle: 'Guilt-free getaway' },
  { id: 'home', label: 'Buy a Home', subtitle: 'Down payment fund' },
  { id: 'invest', label: 'Grow Investments', subtitle: 'Long-term wealth' },
  { id: 'budget_better', label: 'Stick to a Budget', subtitle: 'Stop overspending' },
];

const CHALLENGE_OPTIONS = [
  'Living paycheck to paycheck',
  'Unpredictable income',
  'Impulse spending',
  'Too many subscriptions',
  'High rent or bills',
  'Tracking daily expenses',
];

const PROCESSING_STAGES = [
  'Reading your PDF...',
  'Finding transactions...',
  'Organizing categories...',
  'Almost ready...',
];

interface EditableStatementTx extends StatementTransaction {
  localId: string;
  included: boolean;
}

function parseNum(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const match = trimmed.match(/([\d,]+(?:\.\d+)?)\s*(k|K)?/);
  if (!match) return 0;
  let n = Number.parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0) return 0;
  if (match[2]) n *= 1000;
  return n;
}

export default function OnboardingWizardScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ step?: string; from?: string }>();
  const currency = useAppStore((s) => s.currency);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);

  const isFromSettings = params.from === 'settings';
  const initialStep = useMemo(() => {
    const raw = Number.parseInt(params.step ?? '0', 10);
    if (Number.isNaN(raw)) return 0;
    return Math.min(TOTAL_STEPS - 1, Math.max(0, raw));
  }, [params.step]);

  const [step, setStep] = useState(initialStep);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Step 1: Personal Info
  const [displayName, setDisplayName] = useState('');
  const [ageRange, setAgeRange] = useState('25–34');
  const [employmentStatus, setEmploymentStatus] = useState('Full-time');
  const [occupation, setOccupation] = useState('');

  // Step 2: Income
  const [incomePeriod, setIncomePeriod] = useState<'monthly' | 'annual'>('monthly');
  const [incomeInput, setIncomeInput] = useState('');
  const [primarySource, setPrimarySource] = useState('salary');
  const [additionalIncome, setAdditionalIncome] = useState('');
  const [payFrequency, setPayFrequency] = useState('Bi-weekly');

  // Step 3: Monthly Expenses
  const [expenses, setExpenses] = useState<Record<ExpenseCategoryId, number>>({
    housing: 1400,
    groceries: 400,
    transportation: 200,
    utilities: 150,
    shopping: 150,
    entertainment: 100,
    subscriptions: 50,
    healthcare: 100,
    dining: 200,
    travel: 0,
    other: 100,
  });

  // Step 4: Savings & Debt
  const [currentSavings, setCurrentSavings] = useState('');
  const [totalDebt, setTotalDebt] = useState('');
  const [monthlyDebtPayment, setMonthlyDebtPayment] = useState('');
  const [otherCommitments, setOtherCommitments] = useState('');

  // Step 5: Goals & Challenges
  const [selectedGoals, setSelectedGoals] = useState<string[]>(['emergency_fund']);
  const [selectedChallenges, setSelectedChallenges] = useState<string[]>([]);

  // Step 6: Statement PDF Upload
  const [selectedFile, setSelectedFile] = useState<{
    uri: string;
    name: string;
    size?: number;
    mimeType?: string;
  } | null>(null);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [parseStageIndex, setParseStageIndex] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [statementPeriod, setStatementPeriod] = useState<string | null>(null);
  const [statementWarnings, setStatementWarnings] = useState<string[]>([]);
  const [parsedTransactions, setParsedTransactions] = useState<EditableStatementTx[]>([]);
  const [isConfirmingPdf, setIsConfirmingPdf] = useState(false);

  // Voice Onboarding Orb State
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const isRecordingRef = useRef(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isVoiceProcessing, setIsVoiceProcessing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const pulseScale = useSharedValue(1);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  // Pre-fill existing profile if available (great when editing from Settings)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const profile = await api.getProfile();
        if (!active || !profile) return;
        if (profile.displayName) setDisplayName(profile.displayName);
        if (profile.monthlyIncome > 0) {
          setIncomeInput(String(Math.round(profile.monthlyIncome)));
        }
        if (profile.currentSavings > 0) {
          setCurrentSavings(String(Math.round(profile.currentSavings)));
        }
        if (profile.totalDebt > 0) {
          setTotalDebt(String(Math.round(profile.totalDebt)));
        }
        if (profile.monthlyDebtPayment > 0) {
          setMonthlyDebtPayment(String(Math.round(profile.monthlyDebtPayment)));
        }
        if (profile.primaryGoal) {
          const matched = GOAL_OPTIONS.find(
            (g) => g.label.toLowerCase() === profile.primaryGoal?.toLowerCase(),
          );
          if (matched) setSelectedGoals([matched.id]);
        }
      } catch {
        // Ignore if user has no profile yet
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Recording pulse animation
  useEffect(() => {
    if (isRecording) {
      pulseScale.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 550 }),
          withTiming(1, { duration: 550 }),
        ),
        -1,
        false,
      );
    } else {
      pulseScale.value = withTiming(1, { duration: 200 });
    }
  }, [isRecording, pulseScale]);

  // PDF stage animation
  useEffect(() => {
    if (!isParsingPdf) {
      setParseStageIndex(0);
      return;
    }
    const timer = setInterval(() => {
      setParseStageIndex((prev) =>
        prev < PROCESSING_STAGES.length - 1 ? prev + 1 : prev,
      );
    }, 1500);
    return () => clearInterval(timer);
  }, [isParsingPdf]);

  // Clean up audio recording on unmount
  useEffect(() => {
    return () => {
      if (isRecordingRef.current) {
        isRecordingRef.current = false;
        void recorder.stop().catch(() => undefined);
      }
    };
  }, [recorder]);

  const orbPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const monthlyIncomeValue = useMemo(() => {
    const base = parseNum(incomeInput);
    const normalizedBase = incomePeriod === 'annual' ? base / 12 : base;
    return normalizedBase + parseNum(additionalIncome);
  }, [incomeInput, incomePeriod, additionalIncome]);

  const totalMonthlyExpenses = useMemo(() => {
    return ONBOARDING_EXPENSE_IDS.reduce((sum, id) => sum + (expenses[id] || 0), 0);
  }, [expenses]);

  const expensePctOfIncome = useMemo(() => {
    if (monthlyIncomeValue <= 0) return 0;
    return Math.round((totalMonthlyExpenses / monthlyIncomeValue) * 100);
  }, [totalMonthlyExpenses, monthlyIncomeValue]);

  const includedCount = useMemo(
    () => parsedTransactions.filter((t) => t.included).length,
    [parsedTransactions],
  );

  // ── Voice Onboarding Handler ───────────────────────────────────────────────

  const handleVoiceOrbPress = async () => {
    setVoiceError(null);

    if (isRecording) {
      // Stop recording and send to STT -> onboarding-parse
      isRecordingRef.current = false;
      setIsRecording(false);
      setIsVoiceProcessing(true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      try {
        await recorder.stop();
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        const uri = recorder.uri;
        if (!uri) throw new Error('Could not read recorded audio.');

        const stt = await api.transcribeAudio({
          uri,
          name: 'onboarding.m4a',
          mimeType: 'audio/mp4',
        });

        const transcript = stt.transcript?.trim();
        if (!transcript) {
          throw new Error("Nemo couldn't hear any words. Please try speaking again.");
        }

        const parsed = await api.parseVoiceOnboarding({
          transcript,
          currentStep: step + 1,
        });

        const ext = parsed.extractedProfile ?? {};
        const filledFields: string[] = [];

        // Step 1: About
        if (ext.displayName) {
          setDisplayName(ext.displayName);
          filledFields.push('name');
        }
        if (ext.ageRange) {
          const matchedAge = AGE_RANGES.find(
            (a) => a.toLowerCase() === ext.ageRange!.toLowerCase(),
          );
          if (matchedAge) {
            setAgeRange(matchedAge);
            filledFields.push('age range');
          }
        }
        if (ext.employmentStatus) {
          const matchedEmp = EMPLOYMENT_STATUSES.find(
            (s) => s.toLowerCase() === ext.employmentStatus!.toLowerCase(),
          );
          if (matchedEmp) {
            setEmploymentStatus(matchedEmp);
            filledFields.push('employment');
          }
        }
        if (ext.occupation) {
          setOccupation(ext.occupation);
          filledFields.push('occupation');
        }

        // Step 2: Income (NEVER combine primary and secondary!)
        if (ext.incomePeriod === 'annual' || ext.incomePeriod === 'monthly') {
          setIncomePeriod(ext.incomePeriod);
        } else if (typeof ext.monthlyIncome === 'number' && ext.monthlyIncome > 0) {
          setIncomePeriod('monthly');
        }
        if (typeof ext.monthlyIncome === 'number' && ext.monthlyIncome >= 0) {
          setIncomeInput(String(Math.round(ext.monthlyIncome)));
          filledFields.push(
            `primary income (${formatCurrency(ext.monthlyIncome, currency)})`,
          );
        }
        if (typeof ext.additionalIncome === 'number' && ext.additionalIncome >= 0) {
          setAdditionalIncome(String(Math.round(ext.additionalIncome)));
          filledFields.push(
            `secondary income (${formatCurrency(ext.additionalIncome, currency)})`,
          );
        }
        if (ext.primarySource) {
          const srcLower = ext.primarySource.toLowerCase();
          const matchedSrc = INCOME_SOURCE_LIST.find(
            (s) => s.id.toLowerCase() === srcLower || s.label.toLowerCase() === srcLower,
          );
          if (matchedSrc) {
            setPrimarySource(matchedSrc.id);
            filledFields.push('income source');
          }
        }
        if (ext.payFrequency) {
          const matchedFreq = PAY_FREQUENCIES.find(
            (f) => f.toLowerCase() === ext.payFrequency!.toLowerCase(),
          );
          if (matchedFreq) {
            setPayFrequency(matchedFreq);
            filledFields.push('pay frequency');
          }
        }

        // Step 3: Per-category expenses (only fall back to housing if lumped fixedExpenses)
        const extractedExpenseKeys = ext.expenses
          ? (Object.keys(ext.expenses) as Array<keyof typeof ext.expenses>)
          : [];
        if (ext.expenses && extractedExpenseKeys.length > 0) {
          const updates: Partial<Record<ExpenseCategoryId, number>> = {};
          const updatedLabels: string[] = [];
          for (const key of extractedExpenseKeys) {
            const val = ext.expenses[key];
            if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
              updates[key] = Math.round(val);
              updatedLabels.push(key);
            }
          }
          if (Object.keys(updates).length > 0) {
            setExpenses((prev) => ({ ...prev, ...updates }));
            filledFields.push(`expenses (${updatedLabels.join(', ')})`);
          }
        } else if (typeof ext.fixedExpenses === 'number' && ext.fixedExpenses > 0) {
          setExpenses((prev) => ({ ...prev, housing: Math.round(ext.fixedExpenses!) }));
          filledFields.push('fixed expenses');
        }

        // Step 4: Savings, Debt, Other Commitments
        if (typeof ext.currentSavings === 'number' && ext.currentSavings >= 0) {
          setCurrentSavings(String(Math.round(ext.currentSavings)));
          filledFields.push('savings');
        }
        if (typeof ext.totalDebt === 'number' && ext.totalDebt >= 0) {
          setTotalDebt(String(Math.round(ext.totalDebt)));
          filledFields.push('total debt');
        }
        if (typeof ext.monthlyDebtPayment === 'number' && ext.monthlyDebtPayment >= 0) {
          setMonthlyDebtPayment(String(Math.round(ext.monthlyDebtPayment)));
          filledFields.push('debt payment');
        }
        if (typeof ext.otherCommitments === 'number' && ext.otherCommitments >= 0) {
          setOtherCommitments(String(Math.round(ext.otherCommitments)));
          filledFields.push('other commitments');
        }

        // Step 5: Goals & Challenges
        const matchedGoalIds = new Set<string>();
        if (Array.isArray(ext.goals)) {
          for (const g of ext.goals) {
            const lower = g.toLowerCase();
            const found = GOAL_OPTIONS.find(
              (opt) => opt.id === lower || opt.label.toLowerCase().includes(lower) || lower.includes(opt.label.toLowerCase()),
            );
            if (found) matchedGoalIds.add(found.id);
          }
        }
        if (ext.primaryGoal) {
          const lower = ext.primaryGoal.toLowerCase();
          const found = GOAL_OPTIONS.find(
            (opt) => opt.id === lower || opt.label.toLowerCase().includes(lower) || lower.includes(opt.label.toLowerCase()),
          );
          if (found) matchedGoalIds.add(found.id);
        }
        if (matchedGoalIds.size > 0) {
          setSelectedGoals(Array.from(matchedGoalIds));
          filledFields.push('goals');
        }

        if (Array.isArray(ext.challenges) && ext.challenges.length > 0) {
          const matchedChallenges = new Set<string>();
          for (const ch of ext.challenges) {
            const lower = ch.toLowerCase();
            const found = CHALLENGE_OPTIONS.find(
              (opt) => opt.toLowerCase() === lower || opt.toLowerCase().includes(lower) || lower.includes(opt.toLowerCase()),
            );
            if (found) matchedChallenges.add(found);
          }
          if (matchedChallenges.size > 0) {
            setSelectedChallenges(Array.from(matchedChallenges));
            filledFields.push('challenges');
          }
        }

        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Voice input failed. Try again or enter details manually.';
        setVoiceError(message);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } finally {
        setIsVoiceProcessing(false);
      }
      return;
    }

    // Start recording
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setVoiceError('Microphone permission is required for voice onboarding.');
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await recorder.prepareToRecordAsync();
      recorder.record();
      isRecordingRef.current = true;
      setIsRecording(true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch {
      isRecordingRef.current = false;
      setVoiceError(
        'Could not start microphone recording on this device. You can type your details below.',
      );
    }
  };

  // ── Save Profile & Complete ────────────────────────────────────────────────

  const persistProfile = async (
    markComplete: boolean,
    fallbackMonthlyIncome?: number,
  ) => {
    const primaryGoalLabel =
      GOAL_OPTIONS.find((g) => g.id === selectedGoals[0])?.label ??
      'Build Emergency Fund';

    const fixedEstimate =
      expenses.housing +
      expenses.utilities +
      expenses.subscriptions +
      expenses.healthcare;

    const resolvedMonthlyIncome =
      monthlyIncomeValue > 0
        ? monthlyIncomeValue
        : fallbackMonthlyIncome && fallbackMonthlyIncome > 0
          ? fallbackMonthlyIncome
          : 0;

    await api.updateProfile({
      displayName: displayName.trim() || 'Friend',
      currency,
      monthlyIncome: Math.max(0, Math.round(resolvedMonthlyIncome)),
      fixedExpenses: Math.max(0, Math.round(fixedEstimate)),
      monthlyDebtPayment: Math.max(0, Math.round(parseNum(monthlyDebtPayment))),
      totalDebt: Math.max(0, Math.round(parseNum(totalDebt))),
      currentSavings: Math.max(0, Math.round(parseNum(currentSavings))),
      primaryGoal: primaryGoalLabel,
      onboardingCompleted: markComplete,
      dataSource: parsedTransactions.length > 0 ? 'actual' : 'estimated',
    });

    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['profile'] });
  };

  const handleFinish = async (skipStatement = false) => {
    setSaveError(null);
    setSaving(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      await persistProfile(true);
      setOnboardingComplete(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (isFromSettings && skipStatement) {
        router.replace('/(tabs)/settings');
      } else {
        router.replace('/(tabs)');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save your profile.';
      setSaveError(msg);
      Alert.alert('Save Failed', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndExitToSettings = async () => {
    setSaveError(null);
    setSaving(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await persistProfile(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/(tabs)/settings');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setSaveError(msg);
      Alert.alert('Could not save', msg);
    } finally {
      setSaving(false);
    }
  };

  // ── Statement Upload & Confirm Handlers ────────────────────────────────────

  const handlePickStatementPdf = async () => {
    setParseError(null);
    void Haptics.selectionAsync();

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setSelectedFile({
        uri: asset.uri,
        name: asset.name || 'statement.pdf',
        size: asset.size,
        mimeType: asset.mimeType || 'application/pdf',
      });
      setParsedTransactions([]);
      setStatementWarnings([]);
      setStatementPeriod(null);
    } catch {
      setParseError('Could not open the document picker. Please try again.');
    }
  };

  const handleParseStatement = async () => {
    if (!selectedFile) return;
    setParseError(null);
    setIsParsingPdf(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const res = await api.parseStatementPdf({
        uri: selectedFile.uri,
        name: selectedFile.name,
        mimeType: selectedFile.mimeType || 'application/pdf',
      });

      if (!res.transactions || res.transactions.length === 0) {
        setParseError(
          'Nemo could not extract readable transactions from this PDF. Try a digital bank statement PDF or skip for now.',
        );
        return;
      }

      setStatementPeriod(res.statementPeriod ?? null);
      setStatementWarnings(res.warnings ?? []);
      setParsedTransactions(
        res.transactions.map((tx, idx) => ({
          ...tx,
          localId: `${idx}-${tx.date}-${tx.merchant}`,
          included: true,
        })),
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: unknown) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Statement parsing failed. Make sure the backend is running and the PDF is readable.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsParsingPdf(false);
    }
  };

  const handleConfirmStatement = async () => {
    const selected = parsedTransactions.filter((t) => t.included);
    if (selected.length === 0) {
      Alert.alert(
        'No transactions selected',
        'Check at least one transaction to import, or tap Skip & Finish.',
      );
      return;
    }

    setSaveError(null);
    setIsConfirmingPdf(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const cleaned: StatementTransaction[] = selected.map(
        ({ localId: _id, included: _inc, ...rest }) => ({
          ...rest,
          amount: Math.max(0.01, rest.amount),
        }),
      );
      await api.confirmStatementTransactions({
        transactions: cleaned,
        sourceStatementName: selectedFile?.name,
      });

      const importedIncome = cleaned
        .filter((tx) => tx.type === 'income')
        .reduce((sum, tx) => sum + tx.amount, 0);

      await queryClient.invalidateQueries({ queryKey: ['transactions'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await persistProfile(true, importedIncome);
      setOnboardingComplete(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/(tabs)');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save transactions.';
      setSaveError(msg);
      Alert.alert('Import Failed', msg);
    } finally {
      setIsConfirmingPdf(false);
    }
  };

  const toggleGoal = (id: string) => {
    void Haptics.selectionAsync();
    setSelectedGoals((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id],
    );
  };

  const toggleChallenge = (label: string) => {
    void Haptics.selectionAsync();
    setSelectedChallenges((prev) =>
      prev.includes(label) ? prev.filter((c) => c !== label) : [...prev, label],
    );
  };

  const nemoMood: NemoMood = isRecording
    ? 'listening'
    : isVoiceProcessing || isParsingPdf
      ? 'thinking'
      : parsedTransactions.length > 0 || step === TOTAL_STEPS - 1
        ? 'celebrating'
        : 'happy';

  return (
    <View className="flex-1 bg-obsidian">
      <SafeAreaView className="flex-1">
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Top Header */}
          <View className="px-5 pt-2 pb-3 border-b border-border/80">
            <View className="flex-row items-center justify-between mb-3">
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  if (step > 0 && !isFromSettings) {
                    setStep((s) => s - 1);
                  } else if (isFromSettings) {
                    router.back();
                  } else {
                    router.back();
                  }
                }}
                hitSlop={10}
                className="h-10 w-10 items-center justify-center rounded-xl border border-border bg-card active:opacity-80"
              >
                <ArrowLeft size={18} color="#253238" />
              </Pressable>

              <View className="flex-row items-center gap-2">
                <NemoAvatar mood={nemoMood} size={34} />
                <Text className="text-sm font-bold text-ink">
                  Step {step + 1} of {TOTAL_STEPS}
                </Text>
              </View>

              {/* Header Voice Orb shortcut */}
              <Animated.View style={orbPulseStyle}>
                <Pressable
                  onPress={handleVoiceOrbPress}
                  disabled={isVoiceProcessing}
                  accessibilityLabel="Voice onboarding microphone"
                  style={{
                    backgroundColor: isRecording
                      ? '#FF829E'
                      : 'rgba(0, 201, 183,0.16)',
                    borderColor: isRecording
                      ? '#FF829E'
                      : 'rgba(0, 201, 183,0.45)',
                  }}
                  className="h-10 w-10 items-center justify-center rounded-full border active:opacity-85"
                >
                  {isVoiceProcessing ? (
                    <ActivityIndicator size="small" color="#00C9B7" />
                  ) : isRecording ? (
                    <Square size={14} color="#253238" fill="#253238" />
                  ) : (
                    <Mic size={18} color="#00C9B7" />
                  )}
                </Pressable>
              </Animated.View>
            </View>

            {/* Progress Bar */}
            <View className="h-1.5 w-full overflow-hidden rounded-full bg-elevated mb-3">
              <View
                style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }}
                className="h-full rounded-full bg-teal"
              />
            </View>

            {/* Tappable Step Indicator Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {STEP_LABELS.map((label, idx) => {
                const active = idx === step;
                const done = idx < step;
                return (
                  <Pressable
                    key={label}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setStep(idx);
                    }}
                    style={{
                      backgroundColor: active
                        ? '#00C9B7'
                        : done
                          ? 'rgba(0, 201, 183,0.15)'
                          : '#F7F4EE',
                      borderColor: active
                        ? '#00C9B7'
                        : done
                          ? 'rgba(0, 201, 183,0.4)'
                          : '#E5DFD5',
                    }}
                    className="flex-row items-center gap-1.5 rounded-full border px-3 py-1.5"
                  >
                    {done && !active ? (
                      <Check size={11} color="#00C9B7" />
                    ) : null}
                    <Text
                      style={{
                        color: active ? '#253238' : done ? '#00786C' : '#64748B',
                      }}
                      className="text-[11px] font-semibold"
                    >
                      {idx + 1}. {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Main Scroll Body */}
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 20, paddingBottom: 140 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {voiceError ? (
              <View className="mb-4 flex-row items-start gap-2 rounded-[14px] border border-alert/40 bg-alert/10 p-3">
                <AlertCircle size={16} color="#E11D48" />
                <Text className="flex-1 text-xs leading-4 text-alert">
                  {voiceError}
                </Text>
                <Pressable onPress={() => setVoiceError(null)} hitSlop={8}>
                  <X size={14} color="#64748B" />
                </Pressable>
              </View>
            ) : null}

            {isRecording ? (
              <View className="mb-4 flex-row items-center gap-2.5 rounded-[14px] border border-teal/40 bg-teal/10 px-4 py-3">
                <View className="h-2.5 w-2.5 rounded-full bg-teal" />
                <Text className="flex-1 text-xs font-semibold text-ink">
                  Listening… tap stop when you&apos;re done.
                </Text>
              </View>
            ) : null}

            {/* ── STEP 1: PERSONAL INFO ──────────────────────────────────── */}
            {step === 0 ? (
              <Animated.View entering={FadeInDown.duration(300)} className="gap-5">
                <View>
                  <Text className="text-2xl font-bold text-ink">
                    Tell Nemo about you
                  </Text>
                  <Text className="text-sm text-muted mt-1">
                    Just the basics to get started.
                  </Text>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    First Name
                  </Text>
                  <TextInput
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="e.g. Alex Rivera"
                    placeholderTextColor="#64748B"
                    className="min-h-[50px] rounded-[14px] border border-border bg-card px-4 text-sm text-ink"
                  />
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Age Range
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {AGE_RANGES.map((range) => {
                      const active = ageRange === range;
                      return (
                        <Pressable
                          key={range}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setAgeRange(range);
                          }}
                          style={{
                            backgroundColor: active
                              ? 'rgba(255, 130, 158,0.18)'
                              : '#FFFFFF',
                            borderColor: active ? '#FF829E' : '#E5DFD5',
                          }}
                          className="rounded-full border px-4 py-2.5"
                        >
                          <Text
                            style={{ color: active ? '#FF829E' : '#253238' }}
                            className="text-xs font-semibold"
                          >
                            {range}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Employment Status
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {EMPLOYMENT_STATUSES.map((status) => {
                      const active = employmentStatus === status;
                      return (
                        <Pressable
                          key={status}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setEmploymentStatus(status);
                          }}
                          style={{
                            backgroundColor: active
                              ? 'rgba(0, 201, 183,0.16)'
                              : '#FFFFFF',
                            borderColor: active ? '#00C9B7' : '#E5DFD5',
                          }}
                          className="rounded-full border px-4 py-2.5"
                        >
                          <Text
                            style={{ color: active ? '#00C9B7' : '#253238' }}
                            className="text-xs font-semibold"
                          >
                            {status}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Occupation (Optional)
                  </Text>
                  <TextInput
                    value={occupation}
                    onChangeText={setOccupation}
                    placeholder="e.g. Product Designer"
                    placeholderTextColor="#64748B"
                    className="min-h-[50px] rounded-[14px] border border-border bg-card px-4 text-sm text-ink"
                  />
                </View>
              </Animated.View>
            ) : null}

            {/* ── STEP 2: INCOME ─────────────────────────────────────────── */}
            {step === 1 ? (
              <Animated.View entering={FadeInDown.duration(300)} className="gap-5">
                <View>
                  <Text className="text-2xl font-bold text-ink">
                    Your take-home income
                  </Text>
                  <Text className="text-sm text-muted mt-1">
                    Rough monthly take-home is totally fine.
                  </Text>
                </View>

                {/* Monthly / Annual toggle */}
                <View className="flex-row rounded-[14px] border border-border bg-card p-1">
                  {(['monthly', 'annual'] as const).map((period) => {
                    const active = incomePeriod === period;
                    return (
                      <Pressable
                        key={period}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setIncomePeriod(period);
                        }}
                        style={{
                          backgroundColor: active ? '#F7F4EE' : 'transparent',
                        }}
                        className="flex-1 min-h-[42px] items-center justify-center rounded-[10px]"
                      >
                        <Text
                          style={{ color: active ? '#253238' : '#64748B' }}
                          className="text-xs font-bold capitalize"
                        >
                          {period}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Primary {incomePeriod === 'monthly' ? 'Monthly' : 'Annual'} Income ({currency})
                  </Text>
                  <View className="flex-row items-center rounded-[14px] border border-border bg-card px-4 min-h-[56px]">
                    <Text className="text-xl font-bold text-teal mr-2">$</Text>
                    <TextInput
                      value={incomeInput}
                      onChangeText={setIncomeInput}
                      placeholder={incomePeriod === 'monthly' ? '5000' : '60000'}
                      placeholderTextColor="#64748B"
                      keyboardType="decimal-pad"
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="flex-1 text-2xl font-bold text-ink"
                    />
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Primary Source
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {INCOME_SOURCE_LIST.map((src) => {
                      const active = primarySource === src.id;
                      return (
                        <Pressable
                          key={src.id}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setPrimarySource(src.id);
                          }}
                          style={{
                            backgroundColor: active ? `${src.color}22` : '#FFFFFF',
                            borderColor: active ? src.color : '#E5DFD5',
                          }}
                          className="rounded-full border px-3.5 py-2"
                        >
                          <Text
                            style={{ color: active ? src.color : '#253238' }}
                            className="text-xs font-semibold"
                          >
                            {src.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Additional Monthly Income (Side hustle, freelance)
                  </Text>
                  <View className="flex-row items-center rounded-[14px] border border-border bg-card px-4 min-h-[50px]">
                    <Text className="text-base font-bold text-muted mr-2">$</Text>
                    <TextInput
                      value={additionalIncome}
                      onChangeText={setAdditionalIncome}
                      placeholder="0"
                      placeholderTextColor="#64748B"
                      keyboardType="decimal-pad"
                      className="flex-1 text-base font-semibold text-ink"
                    />
                  </View>
                </View>

                <View className="gap-2">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Pay Frequency
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {PAY_FREQUENCIES.map((freq) => {
                      const active = payFrequency === freq;
                      return (
                        <Pressable
                          key={freq}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setPayFrequency(freq);
                          }}
                          style={{
                            backgroundColor: active
                              ? 'rgba(255, 130, 158,0.18)'
                              : '#FFFFFF',
                            borderColor: active ? '#FF829E' : '#E5DFD5',
                          }}
                          className="rounded-full border px-3.5 py-2"
                        >
                          <Text
                            style={{ color: active ? '#FF829E' : '#253238' }}
                            className="text-xs font-semibold"
                          >
                            {freq}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Live summary pill */}
                <View className="flex-row items-center justify-between rounded-[16px] border border-teal/30 bg-teal/10 p-4">
                  <View>
                    <Text className="text-xs font-semibold text-muted">
                      Estimated Monthly Total
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-xl font-extrabold text-teal mt-0.5"
                    >
                      {formatCurrency(monthlyIncomeValue, currency)}
                    </Text>
                  </View>
                  <View className="rounded-full border border-gold/40 bg-gold/15 px-2.5 py-1">
                    <Text className="text-[10px] font-bold uppercase tracking-wider text-gold">
                      ESTIMATED
                    </Text>
                  </View>
                </View>
              </Animated.View>
            ) : null}

            {/* ── STEP 3: MONTHLY EXPENSES ───────────────────────────────── */}
            {step === 2 ? (
              <Animated.View entering={FadeInDown.duration(300)} className="gap-4">
                <View>
                  <Text className="text-2xl font-bold text-ink">
                    Estimate monthly spending
                  </Text>
                  <Text className="text-sm text-muted mt-1">
                    Rough monthly amounts — adjust anytime.
                  </Text>
                </View>

                {/* Live running total banner */}
                <View className="rounded-[18px] border border-border bg-card p-4">
                  <View className="flex-row items-center justify-between mb-2">
                    <View>
                      <Text className="text-xs font-semibold text-muted">
                        Monthly Estimate
                      </Text>
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-2xl font-extrabold text-ink mt-0.5"
                      >
                        {formatCurrency(totalMonthlyExpenses, currency)}
                      </Text>
                    </View>
                    <View className="items-end gap-1">
                      <View className="rounded-full border border-gold/40 bg-gold/15 px-2.5 py-0.5">
                        <Text className="text-[10px] font-bold uppercase tracking-wider text-gold">
                          ESTIMATED
                        </Text>
                      </View>
                      <Text
                        style={{
                          color:
                            expensePctOfIncome > 95
                              ? '#E11D48'
                              : expensePctOfIncome > 80
                                ? '#FBBF24'
                                : '#00C9B7',
                          fontVariant: ['tabular-nums'],
                        }}
                        className="text-xs font-bold"
                      >
                        {monthlyIncomeValue > 0
                          ? `${expensePctOfIncome}% of income`
                          : 'Set income in Step 2'}
                      </Text>
                    </View>
                  </View>
                  {monthlyIncomeValue > 0 ? (
                    <View className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                      <View
                        style={{
                          width: `${Math.min(100, expensePctOfIncome)}%`,
                          backgroundColor:
                            expensePctOfIncome > 95
                              ? '#E11D48'
                              : expensePctOfIncome > 80
                                ? '#FBBF24'
                                : '#00C9B7',
                        }}
                        className="h-full rounded-full"
                      />
                    </View>
                  ) : null}
                </View>

                {ONBOARDING_EXPENSE_IDS.map((catId) => {
                  const meta = EXPENSE_CATEGORY_LIST.find((c) => c.id === catId)!;
                  const max = catId === 'housing' ? 4000 : 1200;
                  const val = expenses[catId] ?? 0;

                  return (
                    <View
                      key={catId}
                      className="rounded-[16px] border border-border bg-card px-4 py-3"
                    >
                      <View className="flex-row items-center justify-between mb-1">
                        <View className="flex-row items-center gap-2">
                          <View
                            style={{ backgroundColor: meta.color }}
                            className="h-2.5 w-2.5 rounded-full"
                          />
                          <Text className="text-sm font-semibold text-ink">
                            {meta.label}
                          </Text>
                        </View>
                        <View className="flex-row items-center rounded-lg border border-border bg-elevated px-2.5 py-1">
                          <Text className="text-xs text-muted mr-1">$</Text>
                          <TextInput
                            value={String(val)}
                            onChangeText={(txt) => {
                              const parsed = Math.round(parseNum(txt));
                              setExpenses((prev) => ({ ...prev, [catId]: parsed }));
                            }}
                            keyboardType="number-pad"
                            style={{ fontVariant: ['tabular-nums'], minWidth: 48 }}
                            className="text-right text-sm font-bold text-ink p-0"
                          />
                        </View>
                      </View>
                      <Slider
                        minimumValue={0}
                        maximumValue={max}
                        step={catId === 'housing' ? 50 : 10}
                        value={Math.min(val, max)}
                        minimumTrackTintColor={meta.color}
                        maximumTrackTintColor="#E5DFD5"
                        thumbTintColor={meta.color}
                        onValueChange={(v) =>
                          setExpenses((prev) => ({
                            ...prev,
                            [catId]: Math.round(v),
                          }))
                        }
                      />
                    </View>
                  );
                })}
              </Animated.View>
            ) : null}

            {/* ── STEP 4: SAVINGS & DEBT ─────────────────────────────────── */}
            {step === 3 ? (
              <Animated.View entering={FadeInDown.duration(300)} className="gap-5">
                <View>
                  <Text className="text-2xl font-bold text-ink">
                    Savings & debt snapshot
                  </Text>
                  <Text className="text-sm text-muted mt-1">
                    Optional snapshot of where you stand today.
                  </Text>
                </View>

                {[
                  {
                    label: 'Current Savings Balance',
                    hint: 'Checking + high-yield savings + emergency fund',
                    value: currentSavings,
                    onChange: setCurrentSavings,
                    accent: '#00C9B7',
                    placeholder: '8500',
                  },
                  {
                    label: 'Total Existing Debt',
                    hint: 'Credit cards, student loans, auto loans',
                    value: totalDebt,
                    onChange: setTotalDebt,
                    accent: '#E11D48',
                    placeholder: '0',
                  },
                  {
                    label: 'Monthly Debt Repayments',
                    hint: 'Minimum or regular payments each month',
                    value: monthlyDebtPayment,
                    onChange: setMonthlyDebtPayment,
                    accent: '#FBBF24',
                    placeholder: '250',
                  },
                  {
                    label: 'Other Monthly Commitments',
                    hint: 'Family support, tuition, insurance, etc.',
                    value: otherCommitments,
                    onChange: setOtherCommitments,
                    accent: '#64748B',
                    placeholder: '0',
                  },
                ].map((field) => (
                  <View key={field.label} className="gap-1.5">
                    <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                      {field.label}
                    </Text>
                    <View className="flex-row items-center rounded-[14px] border border-border bg-card px-4 min-h-[54px]">
                      <Text
                        style={{ color: field.accent }}
                        className="text-lg font-bold mr-2"
                      >
                        $
                      </Text>
                      <TextInput
                        value={field.value}
                        onChangeText={field.onChange}
                        placeholder={field.placeholder}
                        placeholderTextColor="#64748B"
                        keyboardType="decimal-pad"
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="flex-1 text-lg font-bold text-ink"
                      />
                    </View>
                    <Text className="text-[11px] text-muted">{field.hint}</Text>
                  </View>
                ))}
              </Animated.View>
            ) : null}

            {/* ── STEP 5: GOALS & CHALLENGES ─────────────────────────────── */}
            {step === 4 ? (
              <Animated.View entering={FadeInDown.duration(300)} className="gap-5">
                <View>
                  <Text className="text-2xl font-bold text-ink">
                    Goals & challenges
                  </Text>
                  <Text className="text-sm text-muted mt-1">
                    Pick what matters most to you right now.
                  </Text>
                </View>

                <View className="gap-2.5">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Top Financial Goals
                  </Text>
                  <View className="flex-row flex-wrap gap-2.5">
                    {GOAL_OPTIONS.map((g) => {
                      const active = selectedGoals.includes(g.id);
                      return (
                        <Pressable
                          key={g.id}
                          onPress={() => toggleGoal(g.id)}
                          style={{
                            width: '48%',
                            backgroundColor: active
                              ? 'rgba(0, 201, 183,0.14)'
                              : '#FFFFFF',
                            borderColor: active ? '#00C9B7' : '#E5DFD5',
                          }}
                          className="rounded-[16px] border p-3.5 min-h-[82px] justify-between"
                        >
                          <View className="flex-row items-center justify-between">
                            <Text
                              style={{ color: active ? '#00C9B7' : '#253238' }}
                              className="text-xs font-bold flex-1 pr-1"
                            >
                              {g.label}
                            </Text>
                            {active ? (
                              <CheckCircle2 size={15} color="#00C9B7" />
                            ) : null}
                          </View>
                          <Text className="text-[11px] text-muted mt-1">
                            {g.subtitle}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-2.5">
                  <Text className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Current Challenges
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {CHALLENGE_OPTIONS.map((ch) => {
                      const active = selectedChallenges.includes(ch);
                      return (
                        <Pressable
                          key={ch}
                          onPress={() => toggleChallenge(ch)}
                          style={{
                            backgroundColor: active
                              ? 'rgba(255, 130, 158,0.16)'
                              : '#FFFFFF',
                            borderColor: active ? '#FF829E' : '#E5DFD5',
                          }}
                          className="rounded-full border px-3.5 py-2.5"
                        >
                          <Text
                            style={{ color: active ? '#FF829E' : '#253238' }}
                            className="text-xs font-semibold"
                          >
                            {ch}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </Animated.View>
            ) : null}

            {/* ── STEP 6: OPTIONAL PDF BANK STATEMENT ────────────────────── */}
            {step === 5 ? (
              <Animated.View entering={FadeInDown.duration(300)} className="gap-4">
                <View>
                  <View className="flex-row items-center gap-2 mb-1">
                    <Text className="text-2xl font-bold text-ink">
                      Import a bank statement
                    </Text>
                  </View>
                  <Text className="text-sm text-muted">
                    Optional — upload a PDF to import real transactions.
                  </Text>
                </View>

                {/* Privacy reassurance */}
                <View className="flex-row items-center gap-2.5 rounded-[14px] border border-teal/30 bg-teal/10 px-3.5 py-2.5">
                  <ShieldCheck size={16} color="#00C9B7" />
                  <Text className="flex-1 text-xs text-teal">
                    You review and approve every extracted transaction before it is saved.
                  </Text>
                </View>

                {/* File picker card */}
                {!selectedFile ? (
                  <Pressable
                    onPress={handlePickStatementPdf}
                    className="items-center justify-center rounded-[20px] border border-dashed border-coral/50 bg-card px-6 py-9 active:opacity-85"
                  >
                    <View className="h-14 w-14 items-center justify-center rounded-2xl bg-coral/15 mb-3">
                      <Upload size={26} color="#FF829E" />
                    </View>
                    <Text className="text-base font-bold text-ink">
                      Choose PDF Statement
                    </Text>
                    <Text className="text-xs text-muted text-center mt-1">
                      Supports digital bank & credit card PDF statements
                    </Text>
                  </Pressable>
                ) : (
                  <View className="rounded-[18px] border border-border bg-card p-4 gap-3">
                    <View className="flex-row items-center gap-3">
                      <View className="h-11 w-11 items-center justify-center rounded-xl bg-teal/15">
                        <FileText size={20} color="#00C9B7" />
                      </View>
                      <View className="flex-1">
                        <Text
                          numberOfLines={1}
                          className="text-sm font-bold text-ink"
                        >
                          {selectedFile.name}
                        </Text>
                        <Text className="text-xs text-muted">
                          {selectedFile.size
                            ? `${(selectedFile.size / 1024).toFixed(0)} KB • PDF`
                            : 'Ready to analyze'}
                        </Text>
                      </View>
                      <Pressable
                        onPress={handlePickStatementPdf}
                        hitSlop={8}
                        className="rounded-lg border border-border bg-elevated px-2.5 py-1.5"
                      >
                        <Text className="text-[11px] font-semibold text-muted">
                          Change
                        </Text>
                      </Pressable>
                    </View>

                    {!isParsingPdf && parsedTransactions.length === 0 ? (
                      <Pressable
                        onPress={handleParseStatement}
                        className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-full bg-teal active:opacity-90"
                        style={{
                          shadowColor: '#00C9B7',
                          shadowOffset: { width: 0, height: 4 },
                          shadowOpacity: 0.3,
                          shadowRadius: 8,
                          elevation: 3,
                        }}
                      >
                        <Sparkles size={16} color="#253238" />
                        <Text className="text-sm font-bold text-ink">
                          Scan Statement
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}

                {/* Animated processing stages */}
                {isParsingPdf ? (
                  <View className="rounded-[18px] border border-teal/35 bg-card p-5 items-center gap-3">
                    <NemoAvatar mood="thinking" size={76} />
                    <Text className="text-sm font-bold text-ink">
                      {PROCESSING_STAGES[parseStageIndex]}
                    </Text>
                    <View className="flex-row items-center gap-1.5">
                      {PROCESSING_STAGES.map((_, i) => (
                        <View
                          key={i}
                          style={{
                            width: i === parseStageIndex ? 22 : 8,
                            backgroundColor:
                              i <= parseStageIndex ? '#00C9B7' : '#E5DFD5',
                          }}
                          className="h-1.5 rounded-full"
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Error + Retry */}
                {parseError ? (
                  <View className="rounded-[16px] border border-alert/40 bg-alert/10 p-4 gap-3">
                    <View className="flex-row items-start gap-2">
                      <AlertCircle size={18} color="#E11D48" />
                      <Text className="flex-1 text-xs leading-5 text-alert">
                        {parseError}
                      </Text>
                    </View>
                    <Pressable
                      onPress={handleParseStatement}
                      className="flex-row items-center justify-center gap-2 rounded-xl border border-alert/40 bg-card py-2.5"
                    >
                      <RefreshCw size={14} color="#E11D48" />
                      <Text className="text-xs font-bold text-alert">Retry</Text>
                    </Pressable>
                  </View>
                ) : null}

                {/* Extracted Transaction Review List */}
                {parsedTransactions.length > 0 ? (
                  <View className="gap-3">
                    <View className="flex-row items-center justify-between">
                      <View>
                        <Text className="text-base font-bold text-ink">
                          Review Extracted ({includedCount}/{parsedTransactions.length})
                        </Text>
                        {statementPeriod ? (
                          <Text className="text-xs text-muted">
                            Period: {statementPeriod}
                          </Text>
                        ) : null}
                      </View>
                      <View className="rounded-full border border-teal/35 bg-teal/10 px-2.5 py-0.5">
                        <Text className="text-[10px] font-bold uppercase tracking-wider text-teal">
                          ACTUAL
                        </Text>
                      </View>
                    </View>

                    {statementWarnings.map((w, i) => (
                      <Text key={i} className="text-[11px] text-gold">
                        • {w}
                      </Text>
                    ))}

                    {parsedTransactions.map((tx) => (
                      <View
                        key={tx.localId}
                        style={{
                          opacity: tx.included ? 1 : 0.45,
                          borderColor: tx.included ? '#E5DFD5' : '#EFEAE0',
                        }}
                        className="rounded-[14px] border bg-card p-3 gap-2"
                      >
                        <View className="flex-row items-center gap-2.5">
                          <Pressable
                            onPress={() => {
                              void Haptics.selectionAsync();
                              setParsedTransactions((prev) =>
                                prev.map((item) =>
                                  item.localId === tx.localId
                                    ? { ...item, included: !item.included }
                                    : item,
                                ),
                              );
                            }}
                            style={{
                              backgroundColor: tx.included
                                ? '#00C9B7'
                                : 'transparent',
                              borderColor: tx.included ? '#00C9B7' : '#64748B',
                            }}
                            className="h-5 w-5 items-center justify-center rounded border"
                          >
                            {tx.included ? (
                              <Check size={13} color="#FFFCF8" strokeWidth={3} />
                            ) : null}
                          </Pressable>

                          <View className="flex-1">
                            <Text
                              numberOfLines={1}
                              className="text-sm font-semibold text-ink"
                            >
                              {tx.merchant}
                            </Text>
                            <Text className="text-[11px] text-muted">
                              {tx.date} • {tx.type.toUpperCase()}
                            </Text>
                          </View>

                          <View className="flex-row items-center rounded-lg border border-border bg-elevated px-2 py-1">
                            <Text
                              style={{
                                color: tx.type === 'income' ? '#00C9B7' : '#253238',
                              }}
                              className="text-xs font-bold mr-0.5"
                            >
                              {tx.type === 'income' ? '+$' : '$'}
                            </Text>
                            <TextInput
                              value={String(tx.amount)}
                              onChangeText={(txt) => {
                                const amt = parseNum(txt);
                                setParsedTransactions((prev) =>
                                  prev.map((item) =>
                                    item.localId === tx.localId
                                      ? { ...item, amount: amt }
                                      : item,
                                  ),
                                );
                              }}
                              keyboardType="decimal-pad"
                              style={{ fontVariant: ['tabular-nums'], minWidth: 52 }}
                              className="text-right text-xs font-bold text-ink p-0"
                            />
                          </View>
                        </View>

                        {/* Quick category chip cycler */}
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 6 }}
                        >
                          {EXPENSE_CATEGORY_LIST.slice(0, 7).map((cat) => {
                            const selectedCat =
                              tx.category.toLowerCase() === cat.id;
                            return (
                              <Pressable
                                key={cat.id}
                                onPress={() => {
                                  void Haptics.selectionAsync();
                                  setParsedTransactions((prev) =>
                                    prev.map((item) =>
                                      item.localId === tx.localId
                                        ? { ...item, category: cat.id }
                                        : item,
                                    ),
                                  );
                                }}
                                style={{
                                  backgroundColor: selectedCat
                                    ? `${cat.color}26`
                                    : '#F7F4EE',
                                  borderColor: selectedCat
                                    ? cat.color
                                    : '#E5DFD5',
                                }}
                                className="rounded-full border px-2.5 py-1"
                              >
                                <Text
                                  style={{
                                    color: selectedCat ? cat.color : '#64748B',
                                  }}
                                  className="text-[10px] font-semibold"
                                >
                                  {cat.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Animated.View>
            ) : null}
          </ScrollView>

          {/* Bottom Navigation Bar */}
          <View className="border-t border-border bg-card px-5 pt-3 pb-4 gap-2.5">
            {saveError ? (
              <View className="flex-row items-start gap-2 rounded-[14px] border border-alert/35 bg-coralBg px-3.5 py-2.5">
                <AlertCircle size={16} color="#E11D48" style={{ marginTop: 1 }} />
                <Text className="flex-1 text-xs font-semibold leading-4 text-alert">
                  {saveError}
                </Text>
                <Pressable onPress={() => setSaveError(null)} hitSlop={8}>
                  <X size={14} color="#E11D48" />
                </Pressable>
              </View>
            ) : null}

            {/* Voice Onboarding Orb CTA bar */}
            <Pressable
              onPress={handleVoiceOrbPress}
              disabled={isVoiceProcessing}
              className="flex-row items-center justify-center gap-2 rounded-full border border-teal/35 bg-mintSoft py-2.5 active:opacity-80"
            >
              {isRecording ? (
                <Square size={12} color="#E11D48" fill="#E11D48" />
              ) : (
                <Mic size={14} color="#00786C" />
              )}
              <Text
                style={{ fontFamily: 'Nunito_700Bold' }}
                className="text-xs text-tealDeep"
              >
                {isVoiceProcessing
                  ? 'Nemo is parsing your voice…'
                  : isRecording
                    ? 'Tap to stop & auto-fill'
                    : 'Or tell Nemo by voice to auto-fill'}
              </Text>
            </Pressable>

            <View className="flex-row items-center gap-3">
              {isFromSettings && step < 5 ? (
                <Pressable
                  onPress={handleSaveAndExitToSettings}
                  disabled={saving}
                  style={{
                    flex: 1,
                    minHeight: 54,
                    borderRadius: 999,
                    backgroundColor: '#00C9B7',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#00C9B7',
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.35,
                    shadowRadius: 12,
                    elevation: 5,
                  }}
                  className="active:opacity-90"
                >
                  {saving ? (
                    <ActivityIndicator color="#253238" />
                  ) : (
                    <Text
                      style={{ fontFamily: 'Nunito_800ExtraBold' }}
                      className="text-sm text-ink"
                    >
                      Save & Return to Settings
                    </Text>
                  )}
                </Pressable>
              ) : step < TOTAL_STEPS - 1 ? (
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
                  }}
                  style={{
                    flex: 1,
                    minHeight: 54,
                    borderRadius: 999,
                    backgroundColor: '#00C9B7',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    shadowColor: '#00C9B7',
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.35,
                    shadowRadius: 12,
                    elevation: 5,
                  }}
                  className="active:opacity-90"
                >
                  <Text
                    style={{ fontFamily: 'Nunito_800ExtraBold' }}
                    className="text-base text-ink"
                  >
                    Continue
                  </Text>
                  <ArrowRight size={18} color="#253238" strokeWidth={2.5} />
                </Pressable>
              ) : parsedTransactions.length > 0 ? (
                <Pressable
                  onPress={handleConfirmStatement}
                  disabled={isConfirmingPdf}
                  style={{
                    flex: 1,
                    minHeight: 54,
                    borderRadius: 999,
                    backgroundColor: '#00C9B7',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#00C9B7',
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.35,
                    shadowRadius: 12,
                    elevation: 5,
                  }}
                  className="active:opacity-90"
                >
                  {isConfirmingPdf ? (
                    <ActivityIndicator color="#253238" />
                  ) : (
                    <Text
                      style={{ fontFamily: 'Nunito_800ExtraBold' }}
                      className="text-sm text-ink"
                    >
                      Import {includedCount} Transactions & Finish
                    </Text>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => handleFinish(true)}
                  disabled={saving}
                  style={{
                    flex: 1,
                    minHeight: 54,
                    borderRadius: 999,
                    backgroundColor: '#00C9B7',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#00C9B7',
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.35,
                    shadowRadius: 12,
                    elevation: 5,
                  }}
                  className="active:opacity-90"
                >
                  {saving ? (
                    <ActivityIndicator color="#253238" />
                  ) : (
                    <Text
                      style={{ fontFamily: 'Nunito_800ExtraBold' }}
                      className="text-base text-ink"
                    >
                      Skip for now & Finish
                    </Text>
                  )}
                </Pressable>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import {
  Calculator,
  Clock,
  Send,
  Sparkles,
  Square,
  SquarePen,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import type { ChatMessage, DataSource, NemoMood } from '@nemo/shared';
import { api, getApiBaseUrl, type SendMessageResponse } from '@/lib/api';
import { formatRelativeDate, getGreeting } from '@/lib/formatters';
import { MASCOT_OPTIONS, useAppStore } from '@/store/useAppStore';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { AffordabilityModal } from '@/components/nemo/AffordabilityModal';
import {
  HistoryDrawerModal,
  type ConversationListItem,
} from '@/components/nemo/HistoryDrawerModal';
import { VoiceOrbButton } from '@/components/nemo/VoiceOrbButton';

type HighlightMetric = NonNullable<
  SendMessageResponse['assistantMessage']['highlightMetric']
>;

interface DisplayMessage extends ChatMessage {
  suggestedFollowUps?: string[];
  highlightMetric?: HighlightMetric | null;
  isFallback?: boolean;
}

const STARTER_PROMPTS = [
  'How much money do I have left this month?',
  'Log $15 for lunch today',
  'Set a $400 groceries budget',
  'Where am I spending most?',
  'How much am I spending on subscriptions?',
  'How should I split my paycheck?',
] as const;

const MOOD_STATUS_LABEL: Record<NemoMood, string> = {
  waving: 'Ready to help',
  happy: 'Feeling optimistic about your cashflow',
  thinking: 'Thinking through your numbers...',
  listening: 'Listening carefully...',
  celebrating: 'Celebrating your win!',
  concerned: 'Keeping an eye on your budget',
};

const MOOD_ACCENT: Record<NemoMood, string> = {
  waving: '#00C9B7',
  happy: '#00C9B7',
  thinking: '#7C5CE6',
  listening: '#00C9B7',
  celebrating: '#6A5200',
  concerned: '#E11D48',
};

function DataPill({ source }: { source: DataSource }) {
  const isActual = source === 'actual';
  return (
    <View
      style={[
        styles.dataPill,
        {
          backgroundColor: isActual ? '#D9FAF2' : '#FFF9E6',
          borderColor: isActual
            ? 'rgba(0, 201, 183, 0.35)'
            : 'rgba(217, 164, 0, 0.32)',
        },
      ]}
    >
      <Text
        style={[
          styles.dataPillText,
          { color: isActual ? '#00786C' : '#6A5200' },
        ]}
      >
        {isActual ? 'ACTUAL' : 'ESTIMATE'}
      </Text>
    </View>
  );
}

/** Light markdown renderer for bold **segments** and bullet lines */
function FormattedMessageText({
  text,
  isUser,
}: {
  text: string;
  isUser: boolean;
}) {
  const lines = text.split('\n');
  const baseColor = isUser ? '#253238' : '#253238';

  return (
    <View style={styles.formattedWrap}>
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <View key={lineIdx} style={{ height: 6 }} />;
        }

        const isBullet = /^[-*•]\s+/.test(trimmed);
        const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : line;
        const segments = content.split(/(\*\*[^*]+\*\*)/g);

        return (
          <View
            key={lineIdx}
            style={isBullet ? styles.bulletRow : undefined}
          >
            {isBullet ? (
              <Text style={[styles.bulletDot, { color: isUser ? '#253238' : '#00C9B7' }]}>
                •
              </Text>
            ) : null}
            <Text style={[styles.messageText, { color: baseColor, flex: isBullet ? 1 : undefined }]}>
              {segments.map((seg, segIdx) => {
                if (seg.startsWith('**') && seg.endsWith('**')) {
                  return (
                    <Text key={segIdx} style={styles.boldText}>
                      {seg.slice(2, -2)}
                    </Text>
                  );
                }
                return <Text key={segIdx}>{seg}</Text>;
              })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export default function NemoScreen() {
  const params = useLocalSearchParams<{ prompt?: string }>();
  const queryClient = useQueryClient();
  const demoUser = useAppStore((s) => s.demoUser);
  const mascotTheme = useAppStore((s) => s.mascotTheme);
  const setMascotTheme = useAppStore((s) => s.setMascotTheme);

  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [inputText, setInputText] = useState('');

  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const [currentMood, setCurrentMood] = useState<NemoMood>('waving');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingSpeechId, setLoadingSpeechId] = useState<string | null>(null);

  const [showAffordability, setShowAffordability] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'error' | 'info' } | null>(
    null,
  );

  const listRef = useRef<FlatList<DisplayMessage>>(null);
  const soundRef = useRef<AudioPlayer | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consumedPromptRef = useRef<string | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'error' | 'info' = 'info') => {
      setToast({ message, tone });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 4000);
    },
    [],
  );

  const stopSpeech = useCallback(async () => {
    const activePlayer = soundRef.current;
    soundRef.current = null;
    setSpeakingMessageId(null);
    if (activePlayer) {
      try {
        activePlayer.pause();
        activePlayer.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      void stopSpeech();
    };
  }, [stopSpeech]);

  const scrollToBottom = useCallback((animated = true) => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated });
    });
  }, []);

  const loadConversations = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await api.getConversations();
      setConversations(res.conversations ?? []);
      return res.conversations ?? [];
    } catch {
      return [];
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const loadMessages = useCallback(
    async (conversationId: string) => {
      setLoadingMessages(true);
      try {
        const res = await api.getMessages(conversationId);
        const loaded = (res.messages ?? []) as DisplayMessage[];
        setMessages(loaded);
        const lastAssistant = [...loaded]
          .reverse()
          .find((m) => m.role === 'assistant' && m.mood);
        setCurrentMood(lastAssistant?.mood ?? 'happy');
        setTimeout(() => scrollToBottom(false), 120);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load messages.';
        showToast(message, 'error');
      } finally {
        setLoadingMessages(false);
      }
    },
    [scrollToBottom, showToast],
  );

  // Initial load: fetch conversations silently so History drawer is instant
  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const ensureConversation = useCallback(
    async (seedTitle?: string): Promise<string> => {
      if (activeConversationId) return activeConversationId;
      const title = seedTitle
        ? seedTitle.trim().slice(0, 46)
        : 'New Conversation';
      const created = await api.createConversation(title);
      setActiveConversationId(created.id);
      setConversations((prev) => [
        created,
        ...prev.filter((c) => c.id !== created.id),
      ]);
      return created.id;
    },
    [activeConversationId],
  );

  const playMessageSpeech = useCallback(
    async (message: DisplayMessage) => {
      if (speakingMessageId === message.id) {
        await stopSpeech();
        void Haptics.selectionAsync();
        return;
      }

      await stopSpeech();
      setLoadingSpeechId(message.id);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      try {
        const res = await api.synthesizeSpeech({
          text: message.content.replace(/\*\*/g, '').slice(0, 1500),
        });
        if (!res?.audioUrl && !res?.audioBase64) {
          showToast('Voice playback is unavailable right now.', 'info');
          return;
        }

        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });

        const playbackUri =
          Platform.OS !== 'web' && res.audioUrl
            ? `${getApiBaseUrl()}${res.audioUrl}`
            : `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`;
        const player = createAudioPlayer({ uri: playbackUri });

        soundRef.current = player;
        setSpeakingMessageId(message.id);

        player.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish) {
            void stopSpeech();
          }
        });
        player.play();
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Voice reply unavailable right now.';
        showToast(msg, 'info');
      } finally {
        setLoadingSpeechId(null);
      }
    },
    [showToast, speakingMessageId, stopSpeech],
  );

  const handleSend = useCallback(
    async (rawText?: string) => {
      const content = (rawText ?? inputText).trim();
      if (!content || isSending) return;

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setInputText('');
      setIsSending(true);
      setCurrentMood('thinking');

      const tempId = `temp-user-${Date.now()}`;
      const optimisticUser: DisplayMessage = {
        id: tempId,
        conversationId: activeConversationId ?? 'pending',
        userId: 'me',
        role: 'user',
        content,
        mood: null,
        citedDataSource: null,
        createdAt: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, optimisticUser]);
      setTimeout(() => scrollToBottom(true), 60);

      try {
        const convId = await ensureConversation(content);
        const res = await api.sendMessage(convId, content);

        const nextAssistant: DisplayMessage = {
          ...res.assistantMessage,
          suggestedFollowUps: res.assistantMessage.suggestedFollowUps,
          highlightMetric: res.assistantMessage.highlightMetric,
          isFallback: res.assistantMessage.isFallback,
        };

        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempId),
          res.userMessage,
          nextAssistant,
        ]);

        const nextMood = nextAssistant.mood ?? 'happy';
        setCurrentMood(nextMood);
        setTimeout(() => scrollToBottom(true), 100);
        void loadConversations();

        if (res.executedActions && res.executedActions.length > 0) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          void queryClient.invalidateQueries({ queryKey: ['transactions'] });
          void queryClient.invalidateQueries({ queryKey: ['budgets'] });
          void queryClient.invalidateQueries({ queryKey: ['goals'] });
          void queryClient.invalidateQueries({ queryKey: ['profile'] });
        }

        if (autoSpeak) {
          void playMessageSpeech(nextAssistant);
        }
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInputText(content);
        setCurrentMood('concerned');
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Nemo had trouble responding. Please try again.';
        showToast(msg, 'error');
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } finally {
        setIsSending(false);
      }
    },
    [
      activeConversationId,
      autoSpeak,
      ensureConversation,
      inputText,
      isSending,
      loadConversations,
      playMessageSpeech,
      scrollToBottom,
      showToast,
    ],
  );

  // Consume optional ?prompt= navigation param from Dashboard insights
  useEffect(() => {
    const promptText =
      typeof params.prompt === 'string' ? params.prompt.trim() : '';
    if (promptText && consumedPromptRef.current !== promptText) {
      consumedPromptRef.current = promptText;
      setInputText(promptText);
    }
  }, [params.prompt]);

  const handleNewChat = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void stopSpeech();
    setActiveConversationId(null);
    setMessages([]);
    setCurrentMood('waving');
    setShowHistory(false);
  }, [stopSpeech]);

  const handleSelectConversation = useCallback(
    (conv: ConversationListItem) => {
      void stopSpeech();
      setActiveConversationId(conv.id);
      setShowHistory(false);
      void loadMessages(conv.id);
    },
    [loadMessages, stopSpeech],
  );

  const handleDeleteConversation = useCallback(
    async (convId: string) => {
      try {
        await api.deleteConversation(convId);
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (activeConversationId === convId) {
          setActiveConversationId(null);
          setMessages([]);
          setCurrentMood('waving');
        }
        showToast('Conversation deleted.', 'info');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete conversation.';
        showToast(msg, 'error');
      }
    },
    [activeConversationId, showToast],
  );

  const handleTranscribed = useCallback(
    (transcript: string) => {
      setInputText(transcript);
      void handleSend(transcript);
    },
    [handleSend],
  );

  const liveMood: NemoMood = isRecording
    ? 'listening'
    : isTranscribing || isSending
      ? 'thinking'
      : currentMood;

  const statusCaption = isRecording
    ? 'Listening...'
    : isTranscribing
      ? 'Transcribing your voice...'
      : isSending
        ? 'Thinking through your numbers...'
        : speakingMessageId
          ? 'Speaking reply...'
          : MOOD_STATUS_LABEL[liveMood];

  const lastAssistantId = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant')?.id;

  const greeting = getGreeting(demoUser?.name);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Compact Living Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <NemoAvatar
            mood={liveMood}
            size={42}
            isSpeaking={Boolean(speakingMessageId)}
          />
          <View style={styles.headerMeta}>
            <View style={styles.headerNameRow}>
              <Text style={styles.headerName}>Nemo</Text>
            </View>
            <Text style={styles.headerStatus} numberOfLines={1}>
              {statusCaption}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              if (autoSpeak && speakingMessageId) void stopSpeech();
              setAutoSpeak((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityLabel={autoSpeak ? 'Mute voice replies' : 'Enable voice replies'}
            style={[
              styles.iconBtn,
              autoSpeak && styles.iconBtnActiveTeal,
            ]}
            hitSlop={4}
          >
            {autoSpeak ? (
              <Volume2 size={18} color="#00C9B7" />
            ) : (
              <VolumeX size={18} color="#64748B" />
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setShowAffordability(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Open Can I Afford This simulator"
            style={[styles.iconBtn, styles.affordBtn]}
            hitSlop={4}
          >
            <Calculator size={18} color="#FF829E" />
          </Pressable>

          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              setShowHistory(true);
              void loadConversations();
            }}
            accessibilityRole="button"
            accessibilityLabel="Open chat history"
            style={styles.iconBtn}
            hitSlop={4}
          >
            <Clock size={18} color="#64748B" />
          </Pressable>

          <Pressable
            onPress={handleNewChat}
            accessibilityRole="button"
            accessibilityLabel="Start new chat"
            style={styles.iconBtn}
            hitSlop={4}
          >
            <SquarePen size={18} color="#64748B" />
          </Pressable>
        </View>
      </View>

      {/* Non-blocking Toast Banner */}
      {toast ? (
        <Animated.View
          entering={FadeInDown.duration(180)}
          style={[
            styles.toast,
            toast.tone === 'error' ? styles.toastError : styles.toastInfo,
          ]}
        >
          <Text
            style={[
              styles.toastText,
              toast.tone === 'error' ? styles.toastTextError : styles.toastTextInfo,
            ]}
          >
            {toast.message}
          </Text>
          <Pressable onPress={() => setToast(null)} hitSlop={8}>
            <X size={15} color="#64748B" />
          </Pressable>
        </Animated.View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        {loadingMessages ? (
          <View style={styles.loadingCenter}>
            <NemoAvatar mood="thinking" size={82} showLabel />
            <Text style={styles.loadingLabel}>Loading conversation...</Text>
          </View>
        ) : messages.length === 0 ? (
          /* Expressive Welcome State */
          <ScrollView
            contentContainerStyle={styles.welcomeScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Animated.View
              entering={FadeInUp.springify().damping(18).stiffness(160)}
              style={styles.welcomeHero}
            >
              <NemoAvatar
                mood={isRecording ? 'listening' : isTranscribing ? 'thinking' : 'waving'}
                size={156}
                showLabel
              />
              {/* 4-Mascot Live 3D Switcher Pills */}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
                {MASCOT_OPTIONS.map((opt) => {
                  const active = mascotTheme === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setMascotTheme(opt.id);
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: active ? opt.bg : '#FFFFFF',
                        borderWidth: 1,
                        borderColor: active ? opt.primary : '#E5DFD5',
                      }}
                    >
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: opt.primary,
                        }}
                      />
                      <Text
                        style={{
                          fontFamily: active ? 'Nunito_800ExtraBold' : 'Nunito_600SemiBold',
                          fontSize: 11,
                          color: active ? opt.accentText : '#64748B',
                        }}
                      >
                        {opt.name.split(' ')[0]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.welcomeGreeting}>{greeting}</Text>
              <Text style={styles.welcomeSubtitle}>
                Need any help? Ask anything, or tell me to log expenses, set budgets, or add goals.
              </Text>

              {/* Can I Afford This Hero CTA */}
              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setShowAffordability(true);
                }}
                style={({ pressed }) => [
                  styles.simulatorBanner,
                  pressed && { opacity: 0.9 },
                ]}
              >
                <View style={styles.simulatorIconWrap}>
                  <Calculator size={18} color="#FF829E" />
                </View>
                <View style={styles.simulatorBannerText}>
                  <Text style={styles.simulatorBannerTitle}>
                    Can I Afford This?
                  </Text>
                  <Text style={styles.simulatorBannerSub}>
                    Simulate any purchase impact before you spend
                  </Text>
                </View>
                <Text style={styles.simulatorArrow}>Try →</Text>
              </Pressable>
            </Animated.View>

            <View style={styles.promptsSection}>
              <Text style={styles.promptsHeading}>QUICK QUESTIONS</Text>
              <View style={styles.promptsGrid}>
                {STARTER_PROMPTS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => void handleSend(prompt)}
                    style={({ pressed }) => [
                      styles.starterChip,
                      pressed && styles.starterChipPressed,
                    ]}
                  >
                    <Text style={styles.starterChipText}>{prompt}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </ScrollView>
        ) : (
          /* Rich Chat Message List */
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.chatList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollToBottom(true)}
            renderItem={({ item }) => {
              const isUser = item.role === 'user';
              const isLatestAssistant = !isUser && item.id === lastAssistantId;
              const isPlaying = speakingMessageId === item.id;
              const isLoadingTts = loadingSpeechId === item.id;
              const moodKey: NemoMood = item.mood ?? 'happy';
              const accent = MOOD_ACCENT[moodKey] ?? '#00C9B7';

              if (isUser) {
                return (
                  <Animated.View
                    entering={FadeInDown.duration(180)}
                    style={styles.userRow}
                  >
                    <View style={styles.userBubble}>
                      <FormattedMessageText text={item.content} isUser />
                    </View>
                    <Text style={styles.timestampRight}>
                      {formatRelativeDate(item.createdAt)}
                    </Text>
                  </Animated.View>
                );
              }

              return (
                <Animated.View
                  entering={FadeInDown.duration(220)}
                  style={styles.assistantRow}
                >
                  <View style={styles.assistantHeader}>
                    <NemoAvatar
                      mood={moodKey}
                      size={26}
                      isSpeaking={isPlaying}
                    />
                    <Text style={[styles.assistantName, { color: accent }]}>
                      Nemo
                    </Text>
                    <Text style={styles.timestampInline}>
                      {formatRelativeDate(item.createdAt)}
                    </Text>
                  </View>

                  <View style={styles.assistantBubble}>
                    <FormattedMessageText text={item.content} isUser={false} />

                    {/* Optional Highlight Metric Card */}
                    {item.highlightMetric ? (
                      <View style={styles.highlightCard}>
                        <View style={styles.highlightTop}>
                          <Text style={styles.highlightLabel}>
                            {item.highlightMetric.label}
                          </Text>
                          {item.highlightMetric.dataSource ? (
                            <DataPill source={item.highlightMetric.dataSource} />
                          ) : null}
                        </View>
                        <Text style={styles.highlightValue}>
                          {item.highlightMetric.value}
                        </Text>
                        {item.highlightMetric.sublabel ? (
                          <Text style={styles.highlightSub}>
                            {item.highlightMetric.sublabel}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Message Actions Footer */}
                    <View style={styles.assistantFooter}>
                      <Pressable
                        onPress={() => void playMessageSpeech(item)}
                        disabled={isLoadingTts}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isPlaying ? 'Stop voice playback' : 'Play Nemo reply'
                        }
                        style={[
                          styles.speakBtn,
                          isPlaying && styles.speakBtnActive,
                        ]}
                      >
                        {isLoadingTts ? (
                          <ActivityIndicator size="small" color="#00C9B7" />
                        ) : isPlaying ? (
                          <Square size={11} color="#FF829E" fill="#FF829E" />
                        ) : (
                          <Volume2 size={13} color="#00C9B7" />
                        )}
                        <Text
                          style={[
                            styles.speakBtnText,
                            isPlaying && { color: '#FF829E' },
                          ]}
                        >
                          {isPlaying ? 'Stop' : 'Listen'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Suggested Follow-Up Chips under latest Nemo message */}
                  {isLatestAssistant &&
                  item.suggestedFollowUps &&
                  item.suggestedFollowUps.length > 0 &&
                  !isSending ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.followUpRow}
                    >
                      {item.suggestedFollowUps.map((followUp) => (
                        <Pressable
                          key={followUp}
                          onPress={() => void handleSend(followUp)}
                          style={({ pressed }) => [
                            styles.followUpChip,
                            pressed && { opacity: 0.8 },
                          ]}
                        >
                          <Text style={styles.followUpText}>{followUp}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}
                </Animated.View>
              );
            }}
            ListFooterComponent={
              isSending ? (
                <Animated.View
                  entering={FadeInDown.duration(180)}
                  style={styles.thinkingBubble}
                >
                  <NemoAvatar mood="thinking" size={38} />
                  <View style={styles.thinkingTextWrap}>
                    <Text style={styles.thinkingTitle}>
                      Nemo is analyzing your finances...
                    </Text>
                    <Text style={styles.thinkingSub}>
                      Checking your real balances, budgets & goals
                    </Text>
                  </View>
                </Animated.View>
              ) : undefined
            }
          />
        )}

        {/* Sticky Bottom Composer Bar */}
        <View style={styles.composerBar}>
          <View style={styles.composerInputWrap}>
            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder={
                isRecording
                  ? 'Recording your voice...'
                  : 'Ask Nemo about your money...'
              }
              placeholderTextColor="#64748B"
              multiline
              maxLength={2000}
              editable={!isRecording && !isTranscribing}
              style={styles.composerInput}
              returnKeyType="send"
              submitBehavior="blurAndSubmit"
              onSubmitEditing={() => void handleSend()}
            />
          </View>

          <View style={styles.composerActions}>
            <VoiceOrbButton
              onTranscribed={handleTranscribed}
              onRecordingChange={setIsRecording}
              onTranscribingChange={setIsTranscribing}
              onError={(msg) => showToast(msg, 'error')}
              disabled={isSending}
              size={44}
            />

            <Pressable
              onPress={() => void handleSend()}
              disabled={!inputText.trim() || isSending || isRecording}
              accessibilityRole="button"
              accessibilityLabel="Send message"
              style={({ pressed }) => [
                styles.sendBtn,
                (!inputText.trim() || isSending || isRecording) &&
                  styles.sendBtnDisabled,
                pressed && { opacity: 0.88 },
              ]}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#253238" />
              ) : (
                <Send size={18} color="#253238" />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Modals */}
      <AffordabilityModal
        visible={showAffordability}
        onClose={() => setShowAffordability(false)}
        onAskNemo={(prompt) => {
          void handleSend(prompt);
        }}
      />

      <HistoryDrawerModal
        visible={showHistory}
        conversations={conversations}
        activeConversationId={activeConversationId}
        loading={loadingHistory}
        onClose={() => setShowHistory(false)}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewChat}
        onDeleteConversation={(id) => void handleDeleteConversation(id)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFCF8',
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E5DFD5',
    backgroundColor: '#FFFCF8',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  headerMeta: {
    flex: 1,
    minWidth: 0,
  },
  headerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerName: {
    color: '#253238',
    fontSize: 17,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
  },
  aiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9999,
    backgroundColor: '#D9FAF2',
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.35)',
  },
  aiPillText: {
    color: '#00786C',
    fontSize: 9,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  headerStatus: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_500Medium',
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DFD5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActiveTeal: {
    backgroundColor: 'rgba(0, 201, 183, 0.14)',
    borderColor: 'rgba(0, 201, 183, 0.45)',
  },
  affordBtn: {
    backgroundColor: 'rgba(255, 130, 158, 0.12)',
    borderColor: 'rgba(255, 130, 158, 0.42)',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  toastError: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  toastInfo: {
    backgroundColor: 'rgba(0, 201, 183, 0.10)',
    borderColor: 'rgba(0, 201, 183, 0.30)',
  },
  toastText: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  toastTextError: {
    color: '#E11D48',
  },
  toastTextInfo: {
    color: '#00C9B7',
  },
  loadingCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingLabel: {
    color: '#64748B',
    fontSize: 14,
  },
  welcomeScroll: {
    paddingHorizontal: 16,
    paddingTop: 22,
    paddingBottom: 24,
    gap: 22,
  },
  welcomeHero: {
    alignItems: 'center',
    gap: 10,
  },
  welcomeGreeting: {
    color: '#253238',
    fontSize: 24,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 4,
  },
  welcomeSubtitle: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  simulatorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    marginTop: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(255, 130, 158, 0.38)',
  },
  simulatorIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 130, 158, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  simulatorBannerText: {
    flex: 1,
  },
  simulatorBannerTitle: {
    color: '#253238',
    fontSize: 14,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  simulatorBannerSub: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  simulatorArrow: {
    color: '#FF829E',
    fontSize: 13,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  promptsSection: {
    gap: 10,
  },
  promptsHeading: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    letterSpacing: 0.7,
    paddingHorizontal: 2,
  },
  promptsGrid: {
    gap: 8,
  },
  starterChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    minHeight: 46,
    justifyContent: 'center',
  },
  starterChipPressed: {
    backgroundColor: '#F7F4EE',
    borderColor: 'rgba(0, 201, 183, 0.45)',
  },
  starterChipText: {
    color: '#253238',
    fontSize: 13,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  chatList: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
    gap: 16,
  },
  userRow: {
    alignItems: 'flex-end',
    gap: 4,
  },
  userBubble: {
    maxWidth: '82%',
    backgroundColor: '#00C9B7',
    borderRadius: 18,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#00C9B7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 3,
  },
  timestampRight: {
    color: '#64748B',
    fontSize: 10,
    marginRight: 4,
  },
  assistantRow: {
    alignItems: 'flex-start',
    gap: 6,
  },
  assistantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 2,
  },
  assistantName: {
    fontSize: 12,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  timestampInline: {
    color: '#64748B',
    fontSize: 10,
  },
  assistantBubble: {
    maxWidth: '92%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    shadowColor: '#253238',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  formattedWrap: {
    gap: 2,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingLeft: 2,
  },
  bulletDot: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  boldText: {
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    color: '#253238',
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
  highlightCard: {
    backgroundColor: '#F7F4EE',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.30)',
    gap: 4,
  },
  highlightTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  highlightLabel: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  highlightValue: {
    color: '#00C9B7',
    fontSize: 22,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  highlightSub: {
    color: '#64748B',
    fontSize: 12,
  },
  assistantFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(26, 35, 58, 0.9)',
  },
  speakBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    backgroundColor: 'rgba(0, 201, 183, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.25)',
    minHeight: 30,
  },
  speakBtnActive: {
    backgroundColor: 'rgba(255, 130, 158, 0.12)',
    borderColor: 'rgba(255, 130, 158, 0.42)',
  },
  speakBtnText: {
    color: '#00C9B7',
    fontSize: 11,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  fallbackTag: {
    color: '#64748B',
    fontSize: 10,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  followUpRow: {
    gap: 8,
    paddingTop: 2,
    paddingRight: 8,
  },
  followUpChip: {
    backgroundColor: '#F7F4EE',
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.35)',
  },
  followUpText: {
    color: '#00C9B7',
    fontSize: 12,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  thinkingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
    alignSelf: 'flex-start',
    maxWidth: '90%',
  },
  thinkingTextWrap: {
    flexShrink: 1,
    gap: 2,
  },
  thinkingTitle: {
    color: '#253238',
    fontSize: 13,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  thinkingSub: {
    color: '#64748B',
    fontSize: 11,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 12 : 10,
    backgroundColor: '#FFFCF8',
    borderTopWidth: 1,
    borderTopColor: '#E5DFD5',
  },
  composerInputWrap: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 23,
    borderWidth: 1,
    borderColor: '#E5DFD5',
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    minHeight: 46,
    maxHeight: 112,
    justifyContent: 'center',
  },
  composerInput: {
    color: '#253238',
    fontSize: 14,
    lineHeight: 20,
    maxHeight: 92,
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  composerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#00C9B7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.42,
  },
});

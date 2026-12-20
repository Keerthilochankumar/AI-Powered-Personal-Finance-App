import React from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  Clock,
  MessageCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import type { Conversation } from '@nemo/shared';
import { formatRelativeDate } from '@/lib/formatters';

export type ConversationListItem = Conversation & {
  lastMessage?: string | null;
  preview?: string | null;
  messageCount?: number | null;
};

export interface HistoryDrawerModalProps {
  visible: boolean;
  conversations: ConversationListItem[];
  activeConversationId: string | null;
  loading?: boolean;
  onClose: () => void;
  onSelectConversation: (conversation: ConversationListItem) => void;
  onNewConversation: () => void;
  onDeleteConversation: (conversationId: string) => void;
}

export function HistoryDrawerModal({
  visible,
  conversations,
  activeConversationId,
  loading = false,
  onClose,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
}: HistoryDrawerModalProps) {
  const confirmDelete = (conv: ConversationListItem) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(
      'Delete Conversation',
      `Remove "${conv.title}" and all of its messages?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Success,
            );
            onDeleteConversation(conv.id);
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
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTap} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Clock size={18} color="#00C9B7" />
              <Text style={styles.headerTitle}>Chat History</Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{conversations.length}</Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close history drawer"
              style={styles.closeBtn}
            >
              <X size={20} color="#64748B" />
            </Pressable>
          </View>

          <View style={styles.newBtnWrap}>
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onNewConversation();
              }}
              accessibilityRole="button"
              accessibilityLabel="Start new conversation"
              style={({ pressed }) => [
                styles.newBtn,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Plus size={18} color="#253238" />
              <Text style={styles.newBtnText}>New Conversation</Text>
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="small" color="#00C9B7" />
              <Text style={styles.emptySubtitle}>Loading conversations...</Text>
            </View>
          ) : (
            <FlatList
              data={conversations}
              keyExtractor={(item) => item.id}
              contentContainerStyle={
                conversations.length === 0 ? styles.emptyContainer : styles.listContent
              }
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.centered}>
                  <View style={styles.emptyIconCircle}>
                    <MessageCircle size={26} color="#00C9B7" />
                  </View>
                  <Text style={styles.emptyTitle}>No past chats yet</Text>
                  <Text style={styles.emptySubtitle}>
                    Start a conversation with Nemo to save it here.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const isActive = item.id === activeConversationId;
                const snippet =
                  item.lastMessage ??
                  item.preview ??
                  'Tap to resume this conversation';
                const count =
                  typeof item.messageCount === 'number'
                    ? item.messageCount
                    : null;

                return (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onSelectConversation(item);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Open conversation ${item.title}`}
                    style={({ pressed }) => [
                      styles.itemCard,
                      isActive && styles.itemCardActive,
                      pressed && { opacity: 0.88 },
                    ]}
                  >
                    <View
                      style={[
                        styles.itemIcon,
                        isActive && styles.itemIconActive,
                      ]}
                    >
                      <MessageCircle
                        size={18}
                        color={isActive ? '#FF829E' : '#00C9B7'}
                      />
                    </View>

                    <View style={styles.itemBody}>
                      <View style={styles.itemTitleRow}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={styles.itemDate}>
                          {formatRelativeDate(item.updatedAt || item.createdAt)}
                        </Text>
                      </View>
                      <Text style={styles.itemSnippet} numberOfLines={1}>
                        {snippet}
                      </Text>
                      <View style={styles.itemMetaRow}>
                        {isActive ? (
                          <View style={styles.activePill}>
                            <Text style={styles.activePillText}>CURRENT</Text>
                          </View>
                        ) : null}
                        {count !== null ? (
                          <Text style={styles.itemMeta}>
                            {count} {count === 1 ? 'message' : 'messages'}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        confirmDelete(item);
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete conversation ${item.title}`}
                      style={styles.deleteBtn}
                    >
                      <Trash2 size={17} color="#E11D48" />
                    </Pressable>
                  </Pressable>
                );
              }}
            />
          )}
        </View>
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
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: '#E5DFD5',
    maxHeight: '80%',
    minHeight: '42%',
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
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
  countPill: {
    backgroundColor: '#F7F4EE',
    borderWidth: 1,
    borderColor: '#E5DFD5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  countPillText: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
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
  newBtnWrap: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#FF829E',
  },
  newBtnText: {
    color: '#253238',
    fontSize: 15,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  emptyContainer: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 8,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0, 201, 183, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(0, 201, 183, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    color: '#253238',
    fontSize: 16,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  emptySubtitle: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F7F4EE',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5DFD5',
  },
  itemCardActive: {
    borderColor: 'rgba(255, 130, 158, 0.55)',
    backgroundColor: 'rgba(255, 130, 158, 0.08)',
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 201, 183, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemIconActive: {
    backgroundColor: 'rgba(255, 130, 158, 0.16)',
  },
  itemBody: {
    flex: 1,
    gap: 3,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitle: {
    flex: 1,
    color: '#253238',
    fontSize: 14,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
  },
  itemDate: {
    color: '#64748B',
    fontSize: 11,
  },
  itemSnippet: {
    color: '#64748B',
    fontSize: 12,
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  activePill: {
    backgroundColor: 'rgba(255, 130, 158, 0.18)',
    borderRadius: 9999,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  activePillText: {
    color: '#FF829E',
    fontSize: 9,
    fontFamily: 'Nunito_800ExtraBold',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  itemMeta: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_500Medium',
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  deleteBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
  },
});

export default HistoryDrawerModal;

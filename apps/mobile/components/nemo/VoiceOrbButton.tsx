import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Mic, Square } from 'lucide-react-native';
import { api } from '@/lib/api';

export interface VoiceOrbButtonProps {
  onTranscribed: (transcript: string) => void;
  onRecordingChange?: (isRecording: boolean) => void;
  onTranscribingChange?: (isTranscribing: boolean) => void;
  onError?: (message: string) => void;
  disabled?: boolean;
  size?: number;
  showLabel?: boolean;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function PulseRing({
  size,
  color,
  delay,
}: {
  size: number;
  color: string;
  delay: number;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withRepeat(
        withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(progress);
  }, [delay, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: (1 - progress.value) * 0.65,
    transform: [{ scale: 1 + progress.value * 0.6 }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: color,
        },
        animatedStyle,
      ]}
    />
  );
}

export function VoiceOrbButton({
  onTranscribed,
  onRecordingChange,
  onTranscribingChange,
  onError,
  disabled = false,
  size = 46,
  showLabel = false,
}: VoiceOrbButtonProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRecordingRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reportError = useCallback(
    (msg: string) => {
      setInlineError(msg);
      onError?.(msg);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    },
    [onError],
  );

  // Clean up dangling recording on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      if (isRecordingRef.current) {
        isRecordingRef.current = false;
        void recorder.stop().catch(() => {});
      }
    };
  }, [clearTimer, recorder]);

  // Clear inline error after a few seconds
  useEffect(() => {
    if (!inlineError) return;
    const id = setTimeout(() => setInlineError(null), 4500);
    return () => clearTimeout(id);
  }, [inlineError]);

  const startRecording = useCallback(async () => {
    setInlineError(null);

    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        reportError('Microphone permission is required to talk to Nemo.');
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
      setElapsedSeconds(0);
      onRecordingChange?.(true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Microphone unavailable on this device.';
      reportError(message);
      isRecordingRef.current = false;
      setIsRecording(false);
      onRecordingChange?.(false);
    }
  }, [onRecordingChange, recorder, reportError]);

  const stopAndTranscribe = useCallback(async () => {
    clearTimer();
    const wasRecording = isRecordingRef.current;
    isRecordingRef.current = false;
    setIsRecording(false);
    onRecordingChange?.(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (!wasRecording) return;

    let uri: string | null = null;
    try {
      await recorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      uri = recorder.uri;
    } catch {
      reportError('Could not finish recording. Please try again.');
      return;
    }

    if (!uri) {
      reportError('No audio captured. Please try speaking again.');
      return;
    }

    setIsTranscribing(true);
    onTranscribingChange?.(true);

    try {
      const extension =
        Platform.OS === 'web'
          ? 'webm'
          : uri.toLowerCase().endsWith('.wav')
            ? 'wav'
            : uri.toLowerCase().endsWith('.mp3')
              ? 'mp3'
              : 'm4a';
      const mimeType =
        extension === 'webm'
          ? 'audio/webm'
          : extension === 'wav'
            ? 'audio/wav'
            : extension === 'mp3'
              ? 'audio/mpeg'
              : 'audio/mp4';
      const fileName = `nemo-voice-${Date.now()}.${extension}`;

      const result = await api.transcribeAudio({
        uri,
        mimeType,
        type: mimeType,
        name: fileName,
      });
      const transcript = result?.transcript?.trim();
      if (!transcript) {
        reportError("Nemo didn't catch any speech. Try speaking a bit closer.");
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onTranscribed(transcript);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Voice transcription is unavailable right now.';
      reportError(message);
    } finally {
      setIsTranscribing(false);
      onTranscribingChange?.(false);
      setElapsedSeconds(0);
    }
  }, [clearTimer, onRecordingChange, onTranscribingChange, onTranscribed, recorder, reportError]);

  const handlePress = useCallback(() => {
    if (disabled || isTranscribing) return;
    if (isRecording) {
      void stopAndTranscribe();
    } else {
      void startRecording();
    }
  }, [disabled, isRecording, isTranscribing, startRecording, stopAndTranscribe]);

  const iconSize = Math.max(18, Math.round(size * 0.44));

  return (
    <View style={styles.wrapper}>
      <View style={[styles.orbContainer, { width: size, height: size }]}>
        {isRecording ? (
          <>
            <PulseRing size={size} color="#FF829E" delay={0} />
            <PulseRing size={size} color="#00C9B7" delay={420} />
          </>
        ) : null}

        <Pressable
          onPress={handlePress}
          disabled={disabled || isTranscribing}
          accessibilityRole="button"
          accessibilityLabel={
            isTranscribing
              ? 'Transcribing voice message'
              : isRecording
                ? 'Stop recording and transcribe'
                : 'Start voice input'
          }
          style={({ pressed }) => [
            styles.button,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: isRecording
                ? '#FF829E'
                : isTranscribing
                  ? '#F7F4EE'
                  : 'rgba(0, 201, 183, 0.14)',
              borderColor: isRecording
                ? '#FF829E'
                : isTranscribing
                  ? '#00C9B7'
                  : 'rgba(0, 201, 183, 0.42)',
              opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {isTranscribing ? (
            <ActivityIndicator size="small" color="#00C9B7" />
          ) : isRecording ? (
            <Square size={iconSize * 0.78} color="#253238" fill="#253238" />
          ) : (
            <Mic size={iconSize} color="#00C9B7" />
          )}
        </Pressable>
      </View>

      {isRecording ? (
        <View style={styles.timerPill}>
          <View style={styles.recDot} />
          <Text style={styles.timerText}>{formatDuration(elapsedSeconds)}</Text>
        </View>
      ) : showLabel && !inlineError ? (
        <Text style={styles.caption}>
          {isTranscribing ? 'Transcribing...' : 'Tap to speak'}
        </Text>
      ) : null}

      {inlineError && showLabel ? (
        <Text style={styles.errorText} numberOfLines={2}>
          {inlineError}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  timerPill: {
    position: 'absolute',
    top: -28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    backgroundColor: '#F7F4EE',
    borderWidth: 1,
    borderColor: 'rgba(255, 130, 158, 0.55)',
  },
  recDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FF829E',
  },
  timerText: {
    color: '#253238',
    fontSize: 11,
    fontFamily: 'Nunito_700Bold',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  caption: {
    marginTop: 4,
    color: '#64748B',
    fontSize: 11,
    fontFamily: 'Nunito_600SemiBold',
    fontWeight: '600',
  },
  errorText: {
    marginTop: 4,
    color: '#E11D48',
    fontSize: 11,
    fontFamily: 'Nunito_500Medium',
    fontWeight: '500',
    textAlign: 'center',
    maxWidth: 200,
  },
});

export default VoiceOrbButton;

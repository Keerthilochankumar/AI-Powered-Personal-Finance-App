import React, { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import type { NemoMood } from '@nemo/shared';
import { useAppStore, type MascotTheme } from '@/store/useAppStore';
import { Nemo3DCanvas } from './Nemo3DCanvas';

export interface NemoAvatarProps {
  mood?: NemoMood;
  theme?: MascotTheme;
  size?: number;
  showLabel?: boolean;
  isSpeaking?: boolean;
  enable3D?: boolean;
  interactive?: boolean;
  style?: ViewStyle;
}

const MOOD_META: Record<NemoMood, { label: string; accent: string; ringBg: string }> = {
  waving: { label: 'Hi there!', accent: '#00C9B7', ringBg: '#E6FAF7' },
  happy: { label: 'Looking good', accent: '#00C9B7', ringBg: '#E6FAF7' },
  thinking: { label: 'Thinking...', accent: '#9B7BFF', ringBg: '#F3EFFF' },
  listening: { label: 'Listening...', accent: '#00C9B7', ringBg: '#D9FAF2' },
  celebrating: { label: 'Woohoo!', accent: '#F5B82E', ringBg: '#FFF9E6' },
  concerned: { label: 'Heads up', accent: '#FF829E', ringBg: '#FFF0F3' },
};

const SVG_THEMES: Record<
  MascotTheme,
  {
    hi: string;
    mid: string;
    deep: string;
    limbHi: string;
    limbDeep: string;
    cheek: string;
    rayHi: string;
    rayDeep: string;
    ringBg: string;
  }
> = {
  mint: {
    hi: '#FFFFFF',
    mid: '#F1F6FA',
    deep: '#CEDBE8',
    limbHi: '#F9FCFF',
    limbDeep: '#BDCDDD',
    cheek: '#6ADAC2',
    rayHi: '#FFC94D',
    rayDeep: '#F5A623',
    ringBg: '#EEF4F8',
  },
  clownfish: {
    hi: '#FFD6C9',
    mid: '#FF8364',
    deep: '#D64D2C',
    limbHi: '#FFD0C2',
    limbDeep: '#C94425',
    cheek: '#FFD0C6',
    rayHi: '#FFE066',
    rayDeep: '#F5A623',
    ringBg: '#FFF0EC',
  },
  lavender: {
    hi: '#F6F2FF',
    mid: '#D7CAFF',
    deep: '#8E73E8',
    limbHi: '#EFEAFF',
    limbDeep: '#8469DC',
    cheek: '#FFD966',
    rayHi: '#FFE066',
    rayDeep: '#F5A623',
    ringBg: '#F3EFFF',
  },
  gold: {
    hi: '#FFFBEF',
    mid: '#FFE799',
    deep: '#E0A426',
    limbHi: '#FFF6D6',
    limbDeep: '#CE9118',
    cheek: '#FF8FA8',
    rayHi: '#00E5CC',
    rayDeep: '#00A896',
    ringBg: '#FFF9E6',
  },
};

function ListeningRing({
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
        withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(progress);
  }, [delay, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: (1 - progress.value) * 0.55,
    transform: [{ scale: 1 + progress.value * 0.34 }],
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

function NemoMiniSVG({
  mood,
  theme,
  size,
  interactive = true,
}: {
  mood: NemoMood;
  theme: MascotTheme;
  size: number;
  interactive?: boolean;
}) {
  const pal = SVG_THEMES[theme];
  const eyeScaleY = useSharedValue(1);
  const floatY = useSharedValue(0);
  const tilt = useSharedValue(0);
  const bounce = useSharedValue(1);

  useEffect(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-Math.max(1.5, size * 0.03), {
          duration: mood === 'celebrating' ? 520 : 1700,
          easing: Easing.inOut(Easing.sin),
        }),
        withTiming(Math.max(1.5, size * 0.025), {
          duration: mood === 'celebrating' ? 520 : 1700,
          easing: Easing.inOut(Easing.sin),
        }),
      ),
      -1,
      true,
    );

    if (mood === 'waving') {
      tilt.value = withRepeat(
        withSequence(
          withTiming(-6, { duration: 480 }),
          withTiming(5, { duration: 480 }),
        ),
        -1,
        true,
      );
    } else if (mood === 'thinking') {
      tilt.value = withTiming(7, { duration: 300 });
    } else if (mood === 'concerned') {
      tilt.value = withTiming(-6, { duration: 300 });
    } else {
      tilt.value = withTiming(0, { duration: 300 });
    }

    const blinkLoop = setInterval(() => {
      eyeScaleY.value = withSequence(
        withTiming(0.15, { duration: 90 }),
        withTiming(1, { duration: 120 }),
      );
    }, 3400);

    return () => {
      clearInterval(blinkLoop);
      cancelAnimation(floatY);
      cancelAnimation(tilt);
    };
  }, [eyeScaleY, floatY, mood, size, tilt]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: floatY.value },
      { rotate: `${tilt.value}deg` },
      { scale: bounce.value },
    ],
  }));

  const mouthPath =
    mood === 'celebrating'
      ? 'M54 63.5 Q60 71.5 66 63.5'
      : mood === 'thinking'
        ? 'M56.5 65.5 Q60 66.5 63.5 65'
        : mood === 'concerned'
          ? 'M55.5 67.5 Q60 63.5 64.5 67.5'
          : 'M55.2 63.5 Q60 69.5 64.8 63.5';

  const gradId = `nemo_mini_${theme}_${mood}`;
  const limbGradId = `nemo_mini_limb_${theme}_${mood}`;
  const cheekGradId = `nemo_mini_cheek_${theme}_${mood}`;
  const eyeGradId = `nemo_mini_eye_${theme}_${mood}`;
  const rayGradId = `nemo_mini_ray_${theme}_${mood}`;

  const bodyPath =
    'M 60 25 C 40 25 26 40 24.5 60 C 23 79 34 94 60 94 C 86 94 97 79 95.5 60 C 94 40 80 25 60 25 Z';

  const svgContent = (
    <Animated.View
      pointerEvents={interactive ? 'auto' : 'none'}
      style={[{ width: size, height: size }, animStyle]}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120">
          <Defs>
            <RadialGradient id={gradId} cx="38%" cy="26%" r="76%">
              <Stop offset="0%" stopColor={pal.hi} />
              <Stop offset="56%" stopColor={pal.mid} />
              <Stop offset="100%" stopColor={pal.deep} />
            </RadialGradient>
            <LinearGradient id={limbGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor={pal.limbHi} />
              <Stop offset="100%" stopColor={pal.limbDeep} />
            </LinearGradient>
            <RadialGradient id={cheekGradId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={pal.cheek} stopOpacity="0.82" />
              <Stop offset="100%" stopColor={pal.cheek} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id={eyeGradId} cx="35%" cy="30%" r="72%">
              <Stop offset="0%" stopColor="#32415C" />
              <Stop offset="100%" stopColor="#0E1420" />
            </RadialGradient>
            <LinearGradient id={rayGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={pal.rayHi} />
              <Stop offset="100%" stopColor={pal.rayDeep} />
            </LinearGradient>
          </Defs>

          {/* Stubby rounded feet */}
          <Path d="M 35.5 85 L 35.5 94.5 C 35.5 99.5 50.5 99.5 50.5 94.5 L 50.5 85 Z" fill={`url(#${limbGradId})`} />
          <Path d="M 69.5 85 L 69.5 94.5 C 69.5 99.5 84.5 99.5 84.5 94.5 L 84.5 85 Z" fill={`url(#${limbGradId})`} />

          {/* Left tucked arm */}
          <G transform="translate(25, 71)">
            <Path d="M 4 -4 C -5 -3 -10 5 -6 10 C -3 13 3 11 7 5 Z" fill={`url(#${limbGradId})`} />
          </G>

          {/* Plump cloud body */}
          <Path d={bodyPath} fill={`url(#${gradId})`} />

          {/* Raised waving right arm + 3 golden-yellow rays */}
          <G transform="translate(88.5, 62.5)">
            <Path d="M -2 6 C 4 8 13 4 14 -6 C 14.8 -14 10 -19 5.5 -16.5 C 2 -14.5 2 -5 -1 0 Z" fill={`url(#${limbGradId})`} />
            <G transform="translate(11.5, -23)">
              <Path d="M -5 1 L -6.8 -7.8 C -7 -9.2 -4.6 -9.8 -4.2 -8.2 L -2.3 0.6 C -2.1 1.8 -4.7 2.2 -5 1 Z" fill={`url(#${rayGradId})`} />
              <Path d="M -0.4 2.2 L 3.8 -5.8 C 4.5 -7.1 6.8 -5.9 6.0 -4.5 L 1.8 3.4 C 1.1 4.5 -1.1 3.3 -0.4 2.2 Z" fill={`url(#${rayGradId})`} />
              <Path d="M 3.2 5.4 L 11.4 3.4 C 12.8 3.0 13.4 5.5 11.9 5.9 L 3.7 7.9 C 2.4 8.2 1.9 5.7 3.2 5.4 Z" fill={`url(#${rayGradId})`} />
            </G>
          </G>

          {/* Top-left satin sheen */}
          <Ellipse cx="44" cy="37" rx="11" ry="5.2" fill="#FFFFFF" opacity="0.5" transform="rotate(-26 44 37)" />

          {/* Soft feathered mint-aqua cheeks */}
          <Ellipse cx="34" cy="67" rx="9.2" ry="6.2" fill={`url(#${cheekGradId})`} />
          <Ellipse cx="86" cy="67" rx="9.2" ry="6.2" fill={`url(#${cheekGradId})`} />

          {/* Small curved eyebrows */}
          <Path
            d={mood === 'concerned' ? 'M41 49 L49 46' : mood === 'thinking' ? 'M41 48 Q45.5 45.5 50 47.5' : 'M41.3 47.9 Q45.5 44.1 49.7 47.3'}
            fill="none"
            stroke="#222C3C"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <Path
            d={mood === 'concerned' ? 'M71 46 L79 49' : mood === 'thinking' ? 'M70 46 Q74.5 41.5 79 44.5' : 'M70.3 47.3 Q74.5 44.1 78.7 47.9'}
            fill="none"
            stroke="#222C3C"
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {/* Big glossy dark-navy eyes with dual catchlights */}
          <Ellipse cx="45.5" cy="58.5" rx="7.3" ry="7.8" fill={`url(#${eyeGradId})`} />
          <Circle cx="43.2" cy="56" r="2.35" fill="#FFFFFF" />
          <Circle cx="47.6" cy="60.9" r="1.05" fill="#FFFFFF" opacity="0.92" />

          <Ellipse cx="74.5" cy="58.5" rx="7.3" ry="7.8" fill={`url(#${eyeGradId})`} />
          <Circle cx="72.2" cy="56" r="2.35" fill="#FFFFFF" />
          <Circle cx="76.6" cy="60.9" r="1.05" fill="#FFFFFF" opacity="0.92" />

          {/* Sweet U-smile */}
          <Path
            d={mouthPath}
            fill="none"
            stroke="#222C3C"
            strokeWidth="2.9"
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
  );

  if (!interactive) {
    return svgContent;
  }

  return (
    <Pressable
      onPress={() => {
        bounce.value = withSequence(
          withSpring(1.12, { damping: 6 }),
          withSpring(1, { damping: 9 }),
        );
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
    >
      {svgContent}
    </Pressable>
  );
}

export function NemoAvatar({
  mood = 'happy',
  theme,
  size = 88,
  showLabel = false,
  isSpeaking = false,
  enable3D = true,
  interactive = true,
  style,
}: NemoAvatarProps) {
  const storeTheme = useAppStore((s) => s.mascotTheme);
  const activeTheme = theme ?? storeTheme;
  const meta = MOOD_META[mood] ?? MOOD_META.happy;
  const svgTheme = SVG_THEMES[activeTheme];
  const shouldUse3D = enable3D && size >= 72;
  const ringPadding = Math.max(4, Math.round(size * 0.055));
  const outerSize = size + ringPadding * 2;
  const canvasSize = shouldUse3D ? Math.round(size * 1.08) : size;

  const showRings = mood === 'listening' || isSpeaking;

  return (
    <View style={[styles.wrapper, style]}>
      <View
        style={[
          styles.stage,
          { width: outerSize, height: outerSize },
        ]}
      >
        {showRings && !shouldUse3D ? (
          <>
            <ListeningRing size={outerSize} color="#00C9B7" delay={0} />
            <ListeningRing size={outerSize} color="#B69CFF" delay={650} />
          </>
        ) : null}

        <View
          style={[
            styles.ring,
            {
              width: outerSize,
              height: outerSize,
              borderRadius: outerSize / 2,
              backgroundColor: shouldUse3D
                ? activeTheme === 'mint'
                  ? '#EEF4F8'
                  : '#FFFFFF'
                : svgTheme.ringBg,
              borderColor:
                shouldUse3D && activeTheme === 'mint' ? '#E2EAF0' : '#FFFFFF',
              shadowColor: meta.accent,
            },
          ]}
        >
          {shouldUse3D ? (
            <Nemo3DCanvas
              mood={mood}
              theme={activeTheme}
              size={canvasSize}
              isSpeaking={isSpeaking}
              interactive={interactive}
            />
          ) : (
            <NemoMiniSVG
              mood={mood}
              theme={activeTheme}
              size={size}
              interactive={interactive}
            />
          )}
        </View>
      </View>

      {showLabel ? (
        <View
          style={[
            styles.labelPill,
            {
              borderColor: '#E5DFD5',
              backgroundColor: '#FFFFFF',
            },
          ]}
        >
          <View style={[styles.labelDot, { backgroundColor: meta.accent }]} />
          <Text style={styles.labelText}>{meta.label}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.34,
    shadowRadius: 20,
    elevation: 7,
  },
  canvasHolder: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  fallbackCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelPill: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 9999,
    borderWidth: 1,
    shadowColor: '#253238',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  labelDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  labelText: {
    fontSize: 11,
    fontFamily: 'Nunito_800ExtraBold',
    color: '#253238',
    letterSpacing: 0.2,
  },
});

export default NemoAvatar;

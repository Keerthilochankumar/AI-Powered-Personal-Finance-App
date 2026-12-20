import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import type { NemoMood } from '@nemo/shared';
import type { MascotTheme } from '@/store/useAppStore';

export interface Nemo3DCanvasProps {
  mood: NemoMood;
  theme?: MascotTheme;
  size: number;
  isSpeaking?: boolean;
  interactive?: boolean;
  onReady?: () => void;
}

interface ThemePalette {
  hi: string;
  mid: string;
  deep: string;
  rim: string;
  belly: string;
  limbHi: string;
  limbMid: string;
  limbDeep: string;
  cheek: string;
  rayHi: string;
  rayDeep: string;
  accent: string;
  shadow: string;
}

const THEME_PALETTES: Record<MascotTheme, ThemePalette> = {
  mint: {
    hi: '#FFFFFF',
    mid: '#F1F6FA',
    deep: '#CEDBE8',
    rim: '#B8CADC',
    belly: '#FFFFFF',
    limbHi: '#F9FCFF',
    limbMid: '#E3EDF6',
    limbDeep: '#BDCDDD',
    cheek: '#6ADAC2',
    rayHi: '#FFC94D',
    rayDeep: '#F5A623',
    accent: '#00C9B7',
    shadow: '#8DA4BA',
  },
  clownfish: {
    hi: '#FFD6C9',
    mid: '#FF8364',
    deep: '#D64D2C',
    rim: '#A33218',
    belly: '#FFF1EC',
    limbHi: '#FFD0C2',
    limbMid: '#FF7B5A',
    limbDeep: '#C94425',
    cheek: '#FFD0C6',
    rayHi: '#FFE066',
    rayDeep: '#F5A623',
    accent: '#00C9B7',
    shadow: '#A64632',
  },
  lavender: {
    hi: '#F6F2FF',
    mid: '#D7CAFF',
    deep: '#8E73E8',
    rim: '#6D52C4',
    belly: '#FFFFFF',
    limbHi: '#EFEAFF',
    limbMid: '#C6B5FA',
    limbDeep: '#8469DC',
    cheek: '#FFD966',
    rayHi: '#FFE066',
    rayDeep: '#F5A623',
    accent: '#9B7BFF',
    shadow: '#7B67B0',
  },
  gold: {
    hi: '#FFFBEF',
    mid: '#FFE799',
    deep: '#E0A426',
    rim: '#C48B14',
    belly: '#FFFFFF',
    limbHi: '#FFF6D6',
    limbMid: '#F5D06B',
    limbDeep: '#CE9118',
    cheek: '#FF8FA8',
    rayHi: '#00E5CC',
    rayDeep: '#00A896',
    accent: '#F5B82E',
    shadow: '#A88948',
  },
};

interface OrbitParticle {
  id: string;
  x: number;
  y: number;
  z: number;
  r: number;
  color: string;
  kind: 'sphere' | 'gem';
  rot: number;
  opacity: number;
}

interface FrameState {
  elapsed: number;
  yaw: number;
  pitch: number;
  tiltDeg: number;
  posY: number;
  scaleX: number;
  scaleY: number;
  eyeScaleY: number;
  leftFinDeg: number;
  rightFinDeg: number;
  sproutDeg: number;
  browLiftL: number;
  browLiftR: number;
  browRotL: number;
  browRotR: number;
  speakOpen: number;
  haloOpacity: number;
  haloScale: number;
  happyEyeMix: number;
  cheekGlow: number;
  heartOpacity: number;
  heartY: number;
  listenRings: Array<{ r: number; opacity: number; color: string }>;
  particles: OrbitParticle[];
}

const INITIAL_FRAME: FrameState = {
  elapsed: 0,
  yaw: 0,
  pitch: 0,
  tiltDeg: 0,
  posY: 0,
  scaleX: 1,
  scaleY: 1,
  eyeScaleY: 1,
  leftFinDeg: 4,
  rightFinDeg: -4,
  sproutDeg: 0,
  browLiftL: 0,
  browLiftR: 0,
  browRotL: 0,
  browRotR: 0,
  speakOpen: 0,
  haloOpacity: 0,
  haloScale: 1,
  happyEyeMix: 0,
  cheekGlow: 0.9,
  heartOpacity: 0,
  heartY: 0,
  listenRings: [],
  particles: [],
};

const THINK_COLORS = ['#B69CFF', '#00E5CC', '#FFD966'];
const GEM_COLORS = ['#FFD966', '#FF829E', '#00E5CC', '#B69CFF'];

/**
 * Real-time 3D-projected sculpted interactive mascot rendered with SVG +
 * spherical kinematics (crash-free on Expo Go Android, iOS, APK & Web —
 * zero expo-gl native dependency!).
 */
export function Nemo3DCanvas({
  mood,
  theme = 'mint',
  size,
  isSpeaking = false,
  interactive = true,
  onReady,
}: Nemo3DCanvasProps) {
  const pal = THEME_PALETTES[theme];
  const moodRef = useRef<NemoMood>(mood);
  const speakingRef = useRef<boolean>(isSpeaking);
  const onReadyRef = useRef(onReady);
  const mountedRef = useRef(true);
  const rafRef = useRef<number | null>(null);

  const targetYaw = useRef(0);
  const targetPitch = useRef(0);
  const pokeImpulse = useRef(0);
  const blinkTimer = useRef(2.2);
  const blinkAmount = useRef(0);

  const curYaw = useRef(0);
  const curPitch = useRef(0);
  const curTilt = useRef(0);
  const curPosY = useRef(0);
  const curBrowLiftL = useRef(0);
  const curBrowLiftR = useRef(0);
  const curBrowRotL = useRef(0);
  const curBrowRotR = useRef(0);
  const curHalo = useRef(0);

  const [frame, setFrame] = useState<FrameState>(INITIAL_FRAME);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    speakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => interactive,
        onMoveShouldSetPanResponder: () => interactive,
        onPanResponderGrant: () => {
          pokeImpulse.current = 1.0;
          blinkTimer.current = 0.04;
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
        onPanResponderMove: (_evt, gesture) => {
          const nx = Math.max(-1, Math.min(1, gesture.dx / (size * 0.55)));
          const ny = Math.max(-1, Math.min(1, gesture.dy / (size * 0.55)));
          targetYaw.current = nx * 0.55;
          targetPitch.current = ny * 0.42;
        },
        onPanResponderRelease: () => {
          targetYaw.current = 0;
          targetPitch.current = 0;
        },
        onPanResponderTerminate: () => {
          targetYaw.current = 0;
          targetPitch.current = 0;
        },
      }),
    [interactive, size],
  );

  useEffect(() => {
    mountedRef.current = true;
    onReadyRef.current?.();

    let lastTime = Date.now();
    let elapsed = 0;
    let lastEmit = 0;

    const tick = () => {
      if (!mountedRef.current) return;
      rafRef.current = requestAnimationFrame(tick);

      const now = Date.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const activeMood = moodRef.current;
      const speaking = speakingRef.current;

      // Squishy tap/poke spring impulse
      pokeImpulse.current = Math.max(0, pokeImpulse.current - dt * 2.7);
      const bounce =
        Math.sin(pokeImpulse.current * Math.PI * 2.6) * pokeImpulse.current * 0.14;

      // Natural blinking
      blinkTimer.current -= dt;
      if (blinkTimer.current <= 0) {
        blinkAmount.current = 1;
        blinkTimer.current = 2.6 + Math.random() * 2.2;
      }
      blinkAmount.current = Math.max(0, blinkAmount.current - dt * 8.5);
      const eyeScaleY = Math.max(0.14, 1 - blinkAmount.current * 0.88);

      // Base mood kinematics (signature raised waving right arm pose by default)
      let goalPosY = Math.sin(elapsed * 2.2) * 2.8;
      let goalTilt = Math.sin(elapsed * 1.4) * 2.2;
      let goalYaw = Math.sin(elapsed * 1.05) * 0.08;
      let goalPitch = Math.sin(elapsed * 0.85) * 0.04;
      let leftFinDeg = 4 + Math.sin(elapsed * 2.3) * 4;
      let rightFinDeg = -4 + Math.sin(elapsed * 3.4) * 7 + bounce * 36;
      let scaleX = 1 + bounce * 0.9;
      let scaleY = 1 - bounce * 0.65;
      let browLiftL = 0;
      let browLiftR = 0;
      let browRotL = 0;
      let browRotR = 0;

      if (activeMood === 'waving') {
        rightFinDeg = -6 + Math.sin(elapsed * 9.0) * 14;
        goalTilt = -2.4 + Math.sin(elapsed * 2.2) * 2.2;
      } else if (activeMood === 'happy') {
        goalPosY = -Math.abs(Math.sin(elapsed * 3.0)) * 3.8;
        scaleX = 1 + Math.sin(elapsed * 3.0) * 0.022 + bounce * 0.9;
        scaleY = 1 - Math.sin(elapsed * 3.0) * 0.02 - bounce * 0.65;
        rightFinDeg = -3 + Math.sin(elapsed * 4.2) * 8 + bounce * 36;
      } else if (activeMood === 'thinking') {
        goalTilt = 6.5 + Math.sin(elapsed * 1.2) * 1.5;
        goalPitch = -0.12;
        browLiftL = 1;
        browLiftR = -3.8;
        browRotR = -10;
        rightFinDeg = -18;
        leftFinDeg = -6;
      } else if (activeMood === 'listening') {
        goalPitch = 0.07;
        goalPosY = Math.sin(elapsed * 3.2) * 2.2;
        browLiftL = -2.0;
        browLiftR = -2.0;
        leftFinDeg = 6 + Math.sin(elapsed * 4.0) * 4;
        rightFinDeg = -2 + Math.sin(elapsed * 4.5) * 6;
      } else if (activeMood === 'celebrating') {
        goalPosY = -Math.abs(Math.sin(elapsed * 5.8)) * 8.5;
        goalYaw = Math.sin(elapsed * 4.0) * 0.22;
        leftFinDeg = 32 + Math.sin(elapsed * 10.5) * 14;
        rightFinDeg = -8 + Math.sin(elapsed * 11) * 16;
        scaleX = 1 + Math.sin(elapsed * 5.8) * 0.042 + bounce * 0.9;
        scaleY = 1 - Math.sin(elapsed * 5.8) * 0.038 - bounce * 0.65;
        browLiftL = -3.0;
        browLiftR = -3.0;
      } else if (activeMood === 'concerned') {
        goalTilt = -4.5 + Math.sin(elapsed * 1.1) * 1.4;
        goalPosY = Math.sin(elapsed * 1.3) * 1.6;
        browRotL = -15;
        browRotR = 15;
        browLiftL = -1;
        browLiftR = -1;
        leftFinDeg = 10;
        rightFinDeg = 20;
      }

      goalYaw += targetYaw.current;
      goalPitch += targetPitch.current;

      const lerp = 1 - Math.exp(-dt * 9);
      curYaw.current += (goalYaw - curYaw.current) * lerp;
      curPitch.current += (goalPitch - curPitch.current) * lerp;
      curTilt.current += (goalTilt - curTilt.current) * lerp;
      curPosY.current += (goalPosY - curPosY.current) * lerp;
      curBrowLiftL.current += (browLiftL - curBrowLiftL.current) * lerp;
      curBrowLiftR.current += (browLiftR - curBrowLiftR.current) * lerp;
      curBrowRotL.current += (browRotL - curBrowRotL.current) * lerp;
      curBrowRotR.current += (browRotR - curBrowRotR.current) * lerp;
      curHalo.current += ((activeMood === 'concerned' ? 0.52 : 0) - curHalo.current) * lerp;

      // Build depth-sorted 3D orbiting particles
      const particles: OrbitParticle[] = [];

      // Ambient floating sparkle dust (always subtle & alive)
      for (let i = 0; i < 4; i++) {
        const a = elapsed * 0.72 + (i * Math.PI) / 2;
        const z = Math.sin(a);
        particles.push({
          id: `dust-${i}`,
          x: 60 + Math.cos(a) * 47,
          y: 58 + Math.sin(elapsed * 1.45 + i * 1.8) * 18,
          z,
          r: 2.2 + (z + 1) * 0.65,
          color: i % 2 === 0 ? '#00E5CC' : '#FFD966',
          kind: 'sphere',
          rot: 0,
          opacity: 0.35 + (z + 1) * 0.22,
        });
      }

      if (activeMood === 'thinking') {
        THINK_COLORS.forEach((color, idx) => {
          const a = elapsed * 1.75 + (idx * Math.PI * 2) / 3;
          const z = Math.sin(a);
          particles.push({
            id: `think-${idx}`,
            x: 60 + Math.cos(a) * 46,
            y: 34 + Math.sin(a * 2) * 7,
            z,
            r: 4.1 + (z + 1) * 1.3,
            color,
            kind: 'sphere',
            rot: 0,
            opacity: 0.62 + (z + 1) * 0.19,
          });
        });
      } else if (activeMood === 'celebrating') {
        for (let idx = 0; idx < 8; idx++) {
          const a = elapsed * 2.15 + (idx * Math.PI * 2) / 8;
          const z = Math.sin(a);
          const radius = 44 + Math.sin(elapsed * 3.8 + idx) * 6;
          particles.push({
            id: `gem-${idx}`,
            x: 60 + Math.cos(a) * radius,
            y: 56 + Math.sin(elapsed * 2.9 + idx * 1.3) * 24,
            z,
            r: 3.6 + (z + 1) * 1.2,
            color: GEM_COLORS[idx % GEM_COLORS.length] ?? '#FFD966',
            kind: 'gem',
            rot: (elapsed * 140 + idx * 45) % 360,
            opacity: 0.72 + (z + 1) * 0.14,
          });
        }
      }

      // Listening / Speaking expanding 3D ripple rings
      const listenRings =
        activeMood === 'listening' || speaking
          ? [0, 0.5].map((offset, idx) => {
              const phase = (elapsed * 0.85 + offset) % 1;
              return {
                r: 36 + phase * 22,
                opacity: (1 - phase) * 0.58,
                color: idx === 0 ? '#00C9B7' : '#B69CFF',
              };
            })
          : [];

      // Cap React commits to ~60fps for ultra-smooth welcoming motion
      if (now - lastEmit >= 16) {
        lastEmit = now;
        const showHappyEyes =
          activeMood === 'celebrating' || pokeImpulse.current > 0.25;
        const heartPhase = (elapsed * 0.45) % 1;
        const showHeart =
          activeMood === 'waving' || pokeImpulse.current > 0.15;
        setFrame({
          elapsed,
          yaw: curYaw.current,
          pitch: curPitch.current,
          tiltDeg: curTilt.current,
          posY: curPosY.current - bounce * 18,
          scaleX,
          scaleY,
          eyeScaleY,
          leftFinDeg,
          rightFinDeg,
          sproutDeg: -curTilt.current * 0.7 + Math.sin(elapsed * 3.1) * 5,
          browLiftL: curBrowLiftL.current,
          browLiftR: curBrowLiftR.current,
          browRotL: curBrowRotL.current,
          browRotR: curBrowRotR.current,
          speakOpen: speaking ? Math.abs(Math.sin(elapsed * 14)) : 0,
          haloOpacity: curHalo.current,
          haloScale: 1 + Math.sin(elapsed * 2.1) * 0.04,
          happyEyeMix: showHappyEyes ? 1 : 0,
          cheekGlow:
            0.78 +
            Math.sin(elapsed * 2.6) * 0.1 +
            (pokeImpulse.current > 0.1 ? 0.12 : 0),
          heartOpacity: showHeart
            ? pokeImpulse.current > 0.15
              ? Math.min(0.95, pokeImpulse.current * 1.1)
              : Math.sin(heartPhase * Math.PI) * 0.72
            : 0,
          heartY: pokeImpulse.current > 0.15
            ? (1 - pokeImpulse.current) * 18
            : heartPhase * 22,
          listenRings,
          particles,
        });
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  // 3D curved-sphere projections
  const sinY = Math.sin(frame.yaw);
  const sinP = Math.sin(frame.pitch);
  const faceX = sinY * 12;
  const faceY = sinP * 9;
  const armDepthL = Math.max(0.82, 1 - sinY * 0.16);
  const armDepthR = Math.max(0.82, 1 + sinY * 0.16);
  const gradCx = `${38 - sinY * 11}%`;
  const gradCy = `${26 - sinP * 10}%`;

  const shadowScale = Math.max(0.68, 1 + frame.posY * 0.022);
  const shadowOpacity = Math.max(0.08, 0.2 + frame.posY * 0.008);

  const rayPulse =
    mood === 'waving' || mood === 'celebrating'
      ? 0.96 + Math.sin(frame.elapsed * 9.5) * 0.11
      : 0.95 + Math.sin(frame.elapsed * 3.2) * 0.06;
  const rayOpacity =
    mood === 'concerned'
      ? 0.35
      : mood === 'waving' || mood === 'celebrating'
        ? 0.98
        : 0.88 + Math.sin(frame.elapsed * 3.2) * 0.1;

  // Sweet small U-smile centered between the big glossy eyes
  const mouthPath =
    mood === 'celebrating'
      ? `M ${54 + faceX} ${63.5 + faceY} Q ${60 + faceX} ${72 + faceY} ${66 + faceX} ${63.5 + faceY}`
      : mood === 'thinking'
        ? `M ${56.5 + faceX} ${65.5 + faceY} Q ${60 + faceX} ${66.5 + faceY} ${63.5 + faceX} ${65 + faceY}`
        : mood === 'concerned'
          ? `M ${55.5 + faceX} ${67.5 + faceY} Q ${60 + faceX} ${63.5 + faceY} ${64.5 + faceX} ${67.5 + faceY}`
          : `M ${55.2 + faceX} ${63.5 + faceY} Q ${60 + faceX} ${69.6 + frame.speakOpen * 4 + faceY} ${64.8 + faceX} ${63.5 + faceY}`;

  const backParticles = frame.particles.filter((p) => p.z < 0);
  const frontParticles = frame.particles.filter((p) => p.z >= 0);

  const renderParticle = (p: OrbitParticle) =>
    p.kind === 'gem' ? (
      <G
        key={p.id}
        transform={`translate(${p.x}, ${p.y}) rotate(${p.rot})`}
        opacity={p.opacity}
      >
        <Polygon
          points={`0,${-p.r} ${p.r * 0.78},0 0,${p.r} ${-p.r * 0.78},0`}
          fill={p.color}
        />
      </G>
    ) : (
      <Circle
        key={p.id}
        cx={p.x}
        cy={p.y}
        r={p.r}
        fill={p.color}
        opacity={p.opacity}
      />
    );

  const gradId = `nemo_cloud_${theme}`;
  const rimId = `nemo_cloud_rim_${theme}`;
  const limbGradId = `nemo_limb_${theme}`;
  const cheekGradId = `nemo_cheek_${theme}`;
  const eyeGradId = `nemo_eye_${theme}`;
  const rayGradId = `nemo_ray_${theme}`;

  // Plump marshmallow/pear-shaped cloud body matching reference silhouette
  const bodyPath =
    'M 60 25 C 40 25 26 40 24.5 60 C 23 79 34 94 60 94 C 86 94 97 79 95.5 60 C 94 40 80 25 60 25 Z';

  return (
    <View
      style={[styles.container, { width: size, height: size }]}
      {...(interactive ? panResponder.panHandlers : {})}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Defs>
          <RadialGradient id={gradId} cx={gradCx} cy={gradCy} r="76%">
            <Stop offset="0%" stopColor={pal.hi} />
            <Stop offset="56%" stopColor={pal.mid} />
            <Stop offset="100%" stopColor={pal.deep} />
          </RadialGradient>
          <RadialGradient id={rimId} cx="72%" cy="88%" r="60%">
            <Stop offset="0%" stopColor={pal.rim} stopOpacity="0.42" />
            <Stop offset="100%" stopColor={pal.rim} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id={limbGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={pal.limbHi} />
            <Stop offset="55%" stopColor={pal.limbMid} />
            <Stop offset="100%" stopColor={pal.limbDeep} />
          </LinearGradient>
          <RadialGradient id={cheekGradId} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={pal.cheek} stopOpacity="0.82" />
            <Stop offset="58%" stopColor={pal.cheek} stopOpacity="0.42" />
            <Stop offset="100%" stopColor={pal.cheek} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={eyeGradId} cx="35%" cy="30%" r="72%">
            <Stop offset="0%" stopColor="#32415C" />
            <Stop offset="55%" stopColor="#1B2536" />
            <Stop offset="100%" stopColor="#0E1420" />
          </RadialGradient>
          <LinearGradient id={rayGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={pal.rayHi} />
            <Stop offset="100%" stopColor={pal.rayDeep} />
          </LinearGradient>
        </Defs>

        {/* Listening / Speaking expanding 3D ripple rings */}
        {frame.listenRings.map((ring, idx) => (
          <Circle
            key={`ring-${idx}`}
            cx={60}
            cy={60}
            r={ring.r}
            fill="none"
            stroke={ring.color}
            strokeWidth={2.5}
            opacity={ring.opacity}
          />
        ))}

        {/* Concerned warm-amber comforting halo */}
        {frame.haloOpacity > 0.02 ? (
          <Circle
            cx={60}
            cy={60}
            r={44 * frame.haloScale}
            fill="none"
            stroke="#FFD966"
            strokeWidth={3.2}
            opacity={frame.haloOpacity}
          />
        ) : null}

        {/* Orbiting 3D particles BEHIND Nemo */}
        {backParticles.map(renderParticle)}

        {/* Dynamic soft floor shadow + subtle foot contact shadows */}
        <Ellipse
          cx={60}
          cy={102.5}
          rx={27 * shadowScale}
          ry={4.6 * shadowScale}
          fill={pal.shadow}
          opacity={shadowOpacity}
        />
        <Ellipse
          cx={43}
          cy={101.5}
          rx={7.2 * shadowScale}
          ry={2.4 * shadowScale}
          fill={pal.shadow}
          opacity={shadowOpacity * 1.1}
        />
        <Ellipse
          cx={77}
          cy={101.5}
          rx={7.2 * shadowScale}
          ry={2.4 * shadowScale}
          fill={pal.shadow}
          opacity={shadowOpacity * 1.1}
        />

        {/* Root sculpted character with live 3D hover/tilt/squish */}
        <G
          transform={`translate(60, ${62 + frame.posY}) rotate(${frame.tiltDeg}) scale(${frame.scaleX}, ${frame.scaleY}) translate(-60, -62)`}
        >
          {/* Two stubby rounded feet */}
          <Path
            d="M 35.5 85 L 35.5 94.5 C 35.5 99.5 50.5 99.5 50.5 94.5 L 50.5 85 Z"
            fill={`url(#${limbGradId})`}
          />
          <Path
            d="M 69.5 85 L 69.5 94.5 C 69.5 99.5 84.5 99.5 84.5 94.5 L 84.5 85 Z"
            fill={`url(#${limbGradId})`}
          />

          {/* Left stubby tucked arm */}
          <G transform={`translate(25, 71) rotate(${frame.leftFinDeg}) scale(${armDepthL}, 1)`}>
            <Path
              d="M 4 -4 C -5 -3 -10 5 -6 10 C -3 13 3 11 7 5 Z"
              fill={`url(#${limbGradId})`}
            />
          </G>

          {/* Main 3D plump cloud-white marshmallow body */}
          <Path d={bodyPath} fill={`url(#${gradId})`} />
          <Path d={bodyPath} fill={`url(#${rimId})`} />

          {/* Right chubby raised waving arm */}
          <G transform={`translate(88.5, 62.5) rotate(${frame.rightFinDeg}) scale(${armDepthR}, 1)`}>
            <Path
              d="M -2 6 C 4 8 13 4 14 -6 C 14.8 -14 10 -19 5.5 -16.5 C 2 -14.5 2 -5 -1 0 Z"
              fill={`url(#${limbGradId})`}
            />
            <Ellipse
              cx={9.2}
              cy={-11}
              rx={2.8}
              ry={4.8}
              fill={pal.hi}
              opacity={0.55}
              transform="rotate(8 9.2 -11)"
            />

            {/* 3 Golden-yellow waving motion rays above raised hand */}
            <G
              transform={`translate(11.5, -23) scale(${rayPulse})`}
              opacity={rayOpacity}
            >
              <Path
                d="M -5 1 L -6.8 -7.8 C -7 -9.2 -4.6 -9.8 -4.2 -8.2 L -2.3 0.6 C -2.1 1.8 -4.7 2.2 -5 1 Z"
                fill={`url(#${rayGradId})`}
              />
              <Path
                d="M -0.4 2.2 L 3.8 -5.8 C 4.5 -7.1 6.8 -5.9 6.0 -4.5 L 1.8 3.4 C 1.1 4.5 -1.1 3.3 -0.4 2.2 Z"
                fill={`url(#${rayGradId})`}
              />
              <Path
                d="M 3.2 5.4 L 11.4 3.4 C 12.8 3.0 13.4 5.5 11.9 5.9 L 3.7 7.9 C 2.4 8.2 1.9 5.7 3.2 5.4 Z"
                fill={`url(#${rayGradId})`}
              />
            </G>
          </G>

          {/* Soft top-left satin highlight for 3D pillowy feel */}
          <Ellipse
            cx={44 - sinY * 6}
            cy={37 - sinP * 5}
            rx={11}
            ry={5.2}
            fill="#FFFFFF"
            opacity={0.52}
            transform={`rotate(-26 ${44 - sinY * 6} ${37 - sinP * 5})`}
          />

          {/* Soft feathered mint-aqua radial cheeks */}
          <Ellipse
            cx={34 + faceX}
            cy={67 + faceY}
            rx={9.2}
            ry={6.2}
            fill={`url(#${cheekGradId})`}
            opacity={frame.cheekGlow}
          />
          <Ellipse
            cx={86 + faceX}
            cy={67 + faceY}
            rx={9.2}
            ry={6.2}
            fill={`url(#${cheekGradId})`}
            opacity={frame.cheekGlow}
          />

          {/* Small curved eyebrows */}
          <G transform={`translate(${45.5 + faceX}, ${46.5 + frame.browLiftL + faceY}) rotate(${frame.browRotL})`}>
            <Path
              d="M -4.2 1.4 Q 0 -2.4 4.2 0.8"
              fill="none"
              stroke="#222C3C"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </G>
          <G transform={`translate(${74.5 + faceX}, ${46.5 + frame.browLiftR + faceY}) rotate(${frame.browRotR})`}>
            <Path
              d="M -4.2 0.8 Q 0 -2.4 4.2 1.4"
              fill="none"
              stroke="#222C3C"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </G>

          {/* Big glossy dark-navy 3D eyes — happy arcs when celebrating or poked */}
          {frame.happyEyeMix > 0.5 ? (
            <>
              <Path
                d={`M ${38.5 + faceX} ${60.5 + faceY} Q ${45.5 + faceX} ${50 + faceY} ${52.5 + faceX} ${60.5 + faceY}`}
                fill="none"
                stroke="#1E293B"
                strokeWidth={3.8}
                strokeLinecap="round"
              />
              <Path
                d={`M ${67.5 + faceX} ${60.5 + faceY} Q ${74.5 + faceX} ${50 + faceY} ${81.5 + faceX} ${60.5 + faceY}`}
                fill="none"
                stroke="#1E293B"
                strokeWidth={3.8}
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <G transform={`translate(${45.5 + faceX}, ${58.5 + faceY}) scale(1, ${frame.eyeScaleY})`}>
                <Ellipse cx={0} cy={0} rx={7.3} ry={7.8} fill={`url(#${eyeGradId})`} />
                <Circle cx={-2.3} cy={-2.5} r={2.35} fill="#FFFFFF" />
                <Circle cx={2.1} cy={2.4} r={1.05} fill="#FFFFFF" opacity={0.92} />
              </G>
              <G transform={`translate(${74.5 + faceX}, ${58.5 + faceY}) scale(1, ${frame.eyeScaleY})`}>
                <Ellipse cx={0} cy={0} rx={7.3} ry={7.8} fill={`url(#${eyeGradId})`} />
                <Circle cx={-2.3} cy={-2.5} r={2.35} fill="#FFFFFF" />
                <Circle cx={2.1} cy={2.4} r={1.05} fill="#FFFFFF" opacity={0.92} />
              </G>
            </>
          )}

          {/* Small sweet U-shaped smile */}
          <Path
            d={mouthPath}
            fill="none"
            stroke="#222C3C"
            strokeWidth={mood === 'celebrating' ? 3.2 : 2.8}
            strokeLinecap="round"
          />
        </G>

        {/* Floating welcoming heart sparkle when waving or poked */}
        {frame.heartOpacity > 0.04 ? (
          <G
            transform={`translate(${90 + Math.sin(frame.elapsed * 3) * 3}, ${28 - frame.heartY}) scale(0.85)`}
            opacity={frame.heartOpacity}
          >
            <Path
              d="M0 3 C0 -2 -7 -2 -7 2.5 C-7 6 0 10 0 10 C0 10 7 6 7 2.5 C7 -2 0 -2 0 3 Z"
              fill="#FF829E"
            />
          </G>
        ) : null}

        {/* Orbiting 3D particles IN FRONT of Nemo */}
        {frontParticles.map(renderParticle)}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
});

export default Nemo3DCanvas;

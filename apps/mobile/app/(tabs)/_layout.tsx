import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';
import {
  ArrowLeftRight,
  Home,
  PieChart,
  Settings,
  Sparkles,
} from 'lucide-react-native';
import { NemoAvatar } from '@/components/nemo/NemoAvatar';
import { isClerkConfigured } from '@/lib/auth';
import { useAppStore } from '@/store/useAppStore';

type TabRouteName = 'index' | 'finances' | 'nemo' | 'budgets' | 'settings';

const TAB_CONFIG: Record<
  TabRouteName,
  { label: string; icon: typeof Home }
> = {
  index: { label: 'Home', icon: Home },
  finances: { label: 'Money', icon: ArrowLeftRight },
  nemo: { label: 'Ask Nemo', icon: Sparkles },
  budgets: { label: 'Plan', icon: PieChart },
  settings: { label: 'Profile', icon: Settings },
};

function CustomTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 10);

  return (
    <View
      style={[
        styles.bar,
        { paddingBottom: bottomPadding },
      ]}
    >
      {state.routes.map((route, index) => {
        const name = route.name as TabRouteName;
        const meta = TAB_CONFIG[name];
        if (!meta) return null;

        const isFocused = state.index === index;

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            void Haptics.impactAsync(
              name === 'nemo'
                ? Haptics.ImpactFeedbackStyle.Medium
                : Haptics.ImpactFeedbackStyle.Light,
            );
            navigateToTab(route.key);
          }
        };

        if (name === 'nemo') {
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Ask Nemo AI Companion"
              style={styles.nemoSlot}
            >
              <View
                pointerEvents="none"
                style={[
                  styles.nemoOrbOuter,
                  isFocused && styles.nemoOrbOuterActive,
                ]}
              >
                <NemoAvatar
                  mood={isFocused ? 'happy' : 'waving'}
                  size={58}
                  enable3D={false}
                  interactive={false}
                />
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  {
                    color: isFocused ? '#00786C' : '#253238',
                    fontFamily: 'Nunito_800ExtraBold',
                    marginTop: 3,
                  },
                ]}
              >
                Ask Nemo
              </Text>
            </Pressable>
          );
        }

        const Icon = meta.icon;
        const tint = isFocused ? '#00786C' : '#64748B';

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={meta.label}
            style={styles.tabItem}
          >
            <View
              style={[
                styles.iconPill,
                isFocused && { backgroundColor: '#D9FAF2' },
              ]}
            >
              <Icon size={20} color={tint} strokeWidth={isFocused ? 2.4 : 1.9} />
            </View>
            <Text
              style={[
                styles.tabLabel,
                {
                  color: isFocused ? '#00786C' : '#64748B',
                  fontFamily: isFocused ? 'Nunito_800ExtraBold' : 'Nunito_600SemiBold',
                },
              ]}
            >
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ClerkTabsAuthGuard({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const queryClient = useQueryClient();
  const shouldRedirect = isLoaded && !isSignedIn && !isDemoMode;

  useEffect(() => {
    if (shouldRedirect) {
      void queryClient.cancelQueries().then(() => queryClient.clear());
    }
  }, [shouldRedirect, queryClient]);

  if (shouldRedirect) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  return <>{children}</>;
}

export default function TabsLayout() {
  const tabs = (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: '#FFFCF8' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="finances" options={{ title: 'Money' }} />
      <Tabs.Screen name="nemo" options={{ title: 'Nemo' }} />
      <Tabs.Screen name="budgets" options={{ title: 'Plan' }} />
      <Tabs.Screen name="settings" options={{ title: 'Profile' }} />
    </Tabs>
  );

  if (isClerkConfigured()) {
    return <ClerkTabsAuthGuard>{tabs}</ClerkTabsAuthGuard>;
  }

  return tabs;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5DFD5',
    paddingTop: 8,
    paddingHorizontal: 8,
    shadowColor: '#253238',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    minHeight: 46,
  },
  iconPill: {
    height: 30,
    width: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 11,
  },
  nemoSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -32,
    width: 88,
  },
  nemoOrbOuter: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
    borderColor: '#E5DFD5',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00C9B7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 14,
    elevation: 9,
  },
  nemoOrbOuterActive: {
    borderColor: '#00C9B7',
    shadowOpacity: 0.55,
  },
});

import { create } from 'zustand';

export type MascotTheme = 'mint' | 'clownfish' | 'lavender' | 'gold';

export interface MascotOption {
  id: MascotTheme;
  name: string;
  tagline: string;
  primary: string;
  bg: string;
  accentText: string;
}

export const MASCOT_OPTIONS: MascotOption[] = [
  {
    id: 'mint',
    name: 'Cloud Nemo',
    tagline: 'Soft cloud & mint buddy',
    primary: '#00C9B7',
    bg: '#D9FAF2',
    accentText: '#00786C',
  },
  {
    id: 'clownfish',
    name: 'Coral Nemo',
    tagline: 'Playful reef swimmer',
    primary: '#FF6B4A',
    bg: '#FFF0EC',
    accentText: '#B4381E',
  },
  {
    id: 'lavender',
    name: 'Luna Owl',
    tagline: 'Wise night planner',
    primary: '#9B7BFF',
    bg: '#F3EFFF',
    accentText: '#4C2E9C',
  },
  {
    id: 'gold',
    name: 'Sunny Coin',
    tagline: 'Cheerful saver spark',
    primary: '#F5B82E',
    bg: '#FFF9E6',
    accentText: '#6A5200',
  },
];

export interface DemoUser {
  id: string;
  name: string;
  email: string;
}

export const DEFAULT_DEMO_USER: DemoUser = {
  id: 'demo-user-001',
  name: 'Alex Rivera',
  email: 'demo@nemo.finance',
};

export type ClerkTokenGetter = () => Promise<string | null>;

interface AppState {
  isDemoMode: boolean;
  demoUser: DemoUser | null;
  hasCompletedOnboarding: boolean;
  currency: string;
  mascotTheme: MascotTheme;
  clerkTokenGetter: ClerkTokenGetter | null;
  setDemoMode: (enabled?: boolean, user?: DemoUser) => void;
  signOutDemo: () => void;
  setOnboardingComplete: (completed: boolean) => void;
  setCurrency: (currency: string) => void;
  setMascotTheme: (theme: MascotTheme) => void;
  setClerkTokenGetter: (getter: ClerkTokenGetter | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  isDemoMode: false,
  demoUser: null,
  hasCompletedOnboarding: false,
  currency: 'USD',
  mascotTheme: 'mint',
  clerkTokenGetter: null,

  setDemoMode: (enabled = true, user = DEFAULT_DEMO_USER) =>
    set({
      isDemoMode: enabled,
      demoUser: enabled ? user : null,
      // Demo account comes pre-seeded with completed onboarding
      hasCompletedOnboarding: enabled ? true : false,
    }),

  signOutDemo: () =>
    set({
      isDemoMode: false,
      demoUser: null,
      hasCompletedOnboarding: false,
    }),

  setOnboardingComplete: (completed: boolean) =>
    set({ hasCompletedOnboarding: completed }),

  setCurrency: (currency: string) =>
    set({ currency: currency || 'USD' }),

  setMascotTheme: (mascotTheme: MascotTheme) =>
    set({ mascotTheme }),

  setClerkTokenGetter: (getter: ClerkTokenGetter | null) =>
    set({ clerkTokenGetter: getter }),
}));

import type { QueryClient } from '@tanstack/react-query';
import type { Router } from 'expo-router';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export interface CompleteClerkAuthOptions {
  getToken: () => Promise<string | null>;
  queryClient: QueryClient;
  router: Router;
  defaultToOnboarding: boolean;
}

/**
 * Shared post-authentication transition for Clerk Sign-In & Sign-Up.
 * 1. Immediately exits Demo Mode and wires the fresh token getter synchronously.
 * 2. Cancels and clears React Query cache so prior account/demo data never leaks.
 * 3. Polls briefly until Clerk exposes a live JWT so the first API call never 401s.
 * 4. Routes to /(tabs) only when onboardingCompleted is true; otherwise /(onboarding).
 */
export async function completeClerkAuthNavigation({
  getToken,
  queryClient,
  router,
  defaultToOnboarding,
}: CompleteClerkAuthOptions): Promise<void> {
  const store = useAppStore.getState();
  store.setDemoMode(false);
  store.setClerkTokenGetter(() => getToken());

  await queryClient.cancelQueries();
  queryClient.clear();

  let token: string | null = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      token = await getToken();
      if (token) break;
    } catch {
      // Keep polling briefly while Clerk finalizes the session
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  let onboardingCompleted: boolean | null = null;
  if (token) {
    try {
      const profile = await api.getProfile();
      onboardingCompleted = Boolean(profile?.onboardingCompleted);
    } catch {
      onboardingCompleted = null;
    }
  }

  const shouldEnterTabs =
    onboardingCompleted !== null ? onboardingCompleted : !defaultToOnboarding;

  if (shouldEnterTabs) {
    store.setOnboardingComplete(true);
    void queryClient.prefetchQuery({
      queryKey: ['dashboard'],
      queryFn: () => api.getDashboard(),
      staleTime: 60_000,
    });
    router.replace('/(tabs)');
  } else {
    store.setOnboardingComplete(false);
    router.replace('/(onboarding)');
  }
}

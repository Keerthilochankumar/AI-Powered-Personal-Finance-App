import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import type { NotificationPreferences } from '@nemo/shared';

const isSupported = Platform.OS === 'ios' || Platform.OS === 'android';

export type NotificationRoute =
  | '/(tabs)/budgets'
  | '/(tabs)/finances'
  | '/(tabs)/nemo'
  | '/(tabs)';

const VALID_ROUTES = new Set<NotificationRoute>([
  '/(tabs)/budgets',
  '/(tabs)/finances',
  '/(tabs)/nemo',
  '/(tabs)',
]);

if (isSupported) {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // No-op if simulator/runtime does not support handler setup
  }
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (!isSupported) return false;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('nemo-default', {
        name: 'Nemo Alerts & Check-ins',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200, 120, 200],
        lightColor: '#FF6B4A',
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;

    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function syncScheduledNotifications(
  prefs: Partial<NotificationPreferences>,
): Promise<void> {
  if (!isSupported) return;

  try {
    const granted = await requestNotificationPermissions();
    if (!granted) return;

    await Notifications.cancelAllScheduledNotificationsAsync();

    // 1. Monthly Budget Check-in
    if (prefs.budgetAlerts !== false) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Monthly Budget Check-in',
          body: 'See how your spending compares to your category limits this month.',
          data: { targetRoute: '/(tabs)/budgets' as NotificationRoute },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
          day: 1,
          hour: 10,
          minute: 0,
        },
      });
    }

    // 2. Savings Goal Nudge
    if (prefs.goalMilestones !== false) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Savings Goal Nudge',
          body: 'Small contributions add up fast. Check your progress with Nemo.',
          data: { targetRoute: '/(tabs)/budgets' as NotificationRoute },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: 4, // Wednesday
          hour: 18,
          minute: 0,
        },
      });
    }

    // 3. Spending Limit Alert (daily safe-to-spend check-in)
    if (prefs.safeToSpendAlerts !== false) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Spending Limit Alert',
          body: 'Review today’s Safe-to-Spend allowance and recent transactions.',
          data: { targetRoute: '/(tabs)/finances' as NotificationRoute },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: 6, // Friday
          hour: 12,
          minute: 30,
        },
      });
    }

    // 4. Monthly Financial Summary
    if (prefs.weeklyDigest !== false) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Monthly Financial Summary',
          body: 'Your Nemo summary is ready — ask Nemo for tailored insights.',
          data: { targetRoute: '/(tabs)/nemo' as NotificationRoute },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
          day: 28,
          hour: 9,
          minute: 0,
        },
      });
    }
  } catch {
    // Gracefully ignore scheduling errors on unsupported simulators
  }
}

export async function sendTestNotification(
  title: string,
  body: string,
  targetRoute: NotificationRoute = '/(tabs)/nemo',
): Promise<boolean> {
  if (!isSupported) return false;

  try {
    const granted = await requestNotificationPermissions();
    if (!granted) return false;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { targetRoute },
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 1,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export function useNotificationDeepLinkListener(): void {
  const router = useRouter();

  useEffect(() => {
    if (!isSupported) return;

    let subscription: Notifications.EventSubscription | undefined;
    try {
      subscription = Notifications.addNotificationResponseReceivedListener(
        (response) => {
          const data = response.notification.request.content.data;
          const candidate =
            data && typeof data === 'object' && 'targetRoute' in data
              ? String((data as Record<string, unknown>).targetRoute)
              : '';

          if (VALID_ROUTES.has(candidate as NotificationRoute)) {
            router.push(candidate as NotificationRoute);
          }
        },
      );
    } catch {
      // No-op on unsupported environments
    }

    return () => {
      try {
        subscription?.remove();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [router]);
}

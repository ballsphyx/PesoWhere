import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { Db } from '@/db/types';
import { addDays, type DateString } from '@/lib/dates';
import { listItems } from '@/services/recurring';
import { planReminders } from '@/services/reminders';
import { getSetting } from '@/services/settings';

const CHANNEL = 'bills';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Returns false when the user has blocked notifications. */
export async function allowReminders(): Promise<boolean> {
  // eslint-disable-next-line import/namespace -- the rule can't see through the package's re-exports
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Bills due', importance: Notifications.AndroidImportance.DEFAULT });
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function replaceAll(db: Db, today: DateString) {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (getSetting(db, 'reminders_enabled') !== 'yes') return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  for (const { title, body, date, itemId } of planReminders(listItems(db, today, { openOnly: true, to: addDays(today, 62) }), new Date())) {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { itemId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
    });
  }
}

let running: Promise<void> | null = null;
let queued: (() => Promise<void>) | null = null;

/** Rebuilds all reminders. Changes made while it runs cause one more run at the end. */
export function syncReminders(db: Db, today: DateString): void {
  if (Platform.OS === 'web') return;
  queued = () => replaceAll(db, today);
  running ??= (async () => {
    while (queued) {
      const job = queued;
      queued = null;
      await job().catch((error) => console.warn('Reminders were not updated', error));
    }
    running = null;
  })();
}

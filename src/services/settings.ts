import { eq } from 'drizzle-orm';

import { settings } from '@/db/schema';
import type { Db } from '@/db/types';

export type SettingKey = 'seeded' | 'old_defaults_tidied' | 'last_backup_at' | 'lock_enabled' | 'reminders_enabled' | 'backup_snoozed_until';

export function getSetting(db: Db, key: SettingKey): string | null {
  return db.select().from(settings).where(eq(settings.key, key)).get()?.value ?? null;
}

export function setSetting(db: Db, key: SettingKey, value: string): void {
  db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
}

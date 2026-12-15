import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { backupDatabaseSync, openDatabaseAsync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import * as schema from './schema';
import type { Db } from './types';
import migrations from '../../drizzle/migrations';

import { today } from '@/lib/dates';
import { seedDefaults, tidyOldDefaults } from '@/services/ledger';
import { syncSchedule } from '@/services/recurring';

export const BEFORE_UPDATE_COPY = 'before-update.db';

/** Both are set by `prepareDatabase`, which finishes before any screen is shown. */
export let sqlite: SQLiteDatabase;
export let db: Db;

export const latestMigration = Math.max(...migrations.journal.entries.map((entry) => entry.when));

/** Copies the whole database to another file on the phone. */
export function copyDatabaseTo(name: string): void {
  const copy = openDatabaseSync(name, { useNewConnection: true });
  try {
    backupDatabaseSync({ sourceDatabase: sqlite, destDatabase: copy });
  } finally {
    copy.closeSync();
  }
}

function installedMigration(): number | null {
  const table = sqlite.getFirstSync("select 1 from sqlite_master where name = '__drizzle_migrations'");
  if (!table) return null;
  return sqlite.getFirstSync<{ version: number | null }>('select max(created_at) as version from __drizzle_migrations')?.version ?? null;
}

/** Runs at launch, and again after a restore. Safe to repeat. */
export async function prepareDatabase(): Promise<void> {
  if (!sqlite) {
    sqlite = await openDatabaseAsync('pesowhere.db');
    db = drizzle(sqlite, { schema }) as unknown as Db;
  }
  const installed = installedMigration();
  if (installed !== null && installed < latestMigration) copyDatabaseTo(BEFORE_UPDATE_COPY);
  await migrate(db as never, migrations);
  sqlite.execSync('PRAGMA foreign_keys = ON');
  seedDefaults(db);
  tidyOldDefaults(db);
  syncSchedule(db, today());
}

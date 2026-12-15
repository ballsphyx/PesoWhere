import { listTransactions } from './ledger';
import { getSetting } from './settings';

import type { Db } from '@/db/types';
import { daysBetween, toDateString, type DateString } from '@/lib/dates';
import { AppError } from '@/lib/validation';

export const BACKUP_EVERY_DAYS = 14;
const REQUIRED_TABLES = ['accounts', 'categories', 'transactions', 'budgets', 'recurring_rules', 'scheduled_items', 'settings'];

/** Runs a query against the file being checked. */
export type Reader = (sql: string) => Record<string, unknown>[];

/** Throws unless the file is an undamaged PesoWhere database this version can open. */
export function validateBackup(read: Reader, latestMigration: number): void {
  let tables: unknown[];
  let integrity: unknown;
  try {
    tables = read("select name from sqlite_master where type = 'table'").map((row) => row.name);
    integrity = read('pragma integrity_check')[0]?.integrity_check;
  } catch {
    throw new AppError('That file isn’t a PesoWhere backup');
  }
  if (REQUIRED_TABLES.some((table) => !tables.includes(table)) || !tables.includes('__drizzle_migrations')) {
    throw new AppError('That file isn’t a PesoWhere backup');
  }
  if (integrity !== 'ok') throw new AppError('That backup is damaged. Try an older one.');
  const version = Number(read('select max(created_at) as version from __drizzle_migrations')[0]?.version ?? 0);
  if (version > latestMigration) throw new AppError('That backup was made by a newer version of PesoWhere. Update the app first.');
}

export function backupFileName(now: Date): string {
  const time = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, '0')).join('');
  return `pesowhere-${toDateString(now)}-${time}.db`;
}

export function isBackupDue(db: Db, today: DateString): boolean {
  if (listTransactions(db, { limit: 1 }).length === 0) return false;
  const snoozed = getSetting(db, 'backup_snoozed_until');
  if (snoozed && today < snoozed) return false;
  const last = getSetting(db, 'last_backup_at');
  return !last || daysBetween(last, today) >= BACKUP_EVERY_DAYS;
}

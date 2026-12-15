import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import { backupDatabaseSync, deserializeDatabaseSync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { copyDatabaseTo, db, latestMigration, prepareDatabase, sqlite } from '@/db/client';
import { toDateString } from '@/lib/dates';
import { AppError } from '@/lib/validation';
import { backupFileName, validateBackup } from '@/services/backup';
import { exportCsv } from '@/services/reports';

const BEFORE_RESTORE_COPY = 'before-restore.db';

async function share(name: string, content: Uint8Array | string, mimeType: string, dialogTitle: string) {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(content);
  await shareAsync(file.uri, { mimeType, dialogTitle });
}

/** Opens the share sheet. Android doesn't report whether the file was actually saved. */
export async function shareBackup(): Promise<void> {
  await share(backupFileName(new Date()), await sqlite.serializeAsync(), 'application/octet-stream', 'Save backup');
}

export async function shareCsv(): Promise<void> {
  // The leading mark makes spreadsheets read the peso sign and ñ correctly.
  await share(`pesowhere-${toDateString(new Date())}.csv`, `﻿${exportCsv(db)}`, 'text/csv', 'Export transactions');
}

export async function pickBackup(): Promise<Uint8Array | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (picked.canceled) return null;
  return new File(picked.assets[0].uri).bytes();
}

async function replaceWith(source: SQLiteDatabase) {
  backupDatabaseSync({ sourceDatabase: source, destDatabase: sqlite });
  await prepareDatabase();
}

/** Checks the file, keeps a copy of the current data, then replaces it. */
export async function restoreBackup(bytes: Uint8Array): Promise<void> {
  let source: SQLiteDatabase;
  try {
    source = deserializeDatabaseSync(bytes);
  } catch {
    throw new AppError('That file isn’t a PesoWhere backup');
  }
  try {
    validateBackup((query) => source.getAllSync(query), latestMigration);
    copyDatabaseTo(BEFORE_RESTORE_COPY);
    try {
      await replaceWith(source);
    } catch (error) {
      await undoRestore();
      throw error;
    }
  } finally {
    source.closeSync();
  }
}

export const canUndoRestore = (): boolean => new File(sqlite.databasePath.replace(/^(?!file:)/, 'file://').replace(/[^/]+$/, BEFORE_RESTORE_COPY)).exists;

export async function undoRestore(): Promise<void> {
  const copy = openDatabaseSync(BEFORE_RESTORE_COPY, { useNewConnection: true });
  try {
    await replaceWith(copy);
  } finally {
    copy.closeSync();
  }
}

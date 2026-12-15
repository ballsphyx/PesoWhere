import Database from 'better-sqlite3';

import { backupFileName, isBackupDue, validateBackup, type Reader } from '@/services/backup';
import { setSetting } from '@/services/settings';

import { createSeededDb, createTestDb } from '../helpers/db';

const reader = (db: Database.Database): Reader => (sql) => db.prepare(sql).all() as Record<string, unknown>[];
const LATEST = 9999999999999;

describe('validateBackup', () => {
  it('accepts a real backup, and the copy opens with the same data', () => {
    const { sqlite } = createSeededDb();
    const copy = new Database(sqlite.serialize());
    expect(() => validateBackup(reader(copy), LATEST)).not.toThrow();
    expect(copy.prepare('select count(*) n from accounts').get()).toEqual({ n: 3 });
  });

  it('rejects another app’s database', () => {
    const other = new Database(':memory:');
    other.exec('create table songs (id integer)');
    expect(() => validateBackup(reader(other), LATEST)).toThrow('isn’t a PesoWhere backup');
  });

  it('rejects something that is not a database', () => {
    const broken: Reader = () => {
      throw new Error('file is not a database');
    };
    expect(() => validateBackup(broken, LATEST)).toThrow('isn’t a PesoWhere backup');
  });

  it('rejects damaged files', () => {
    const { sqlite } = createSeededDb();
    const damaged: Reader = (sql) => (sql.includes('integrity_check') ? [{ integrity_check: 'row 3 missing' }] : reader(sqlite)(sql));
    expect(() => validateBackup(damaged, LATEST)).toThrow('damaged');
  });

  it('rejects a backup from a newer version of the app', () => {
    const { sqlite } = createSeededDb();
    expect(() => validateBackup(reader(sqlite), 1)).toThrow('newer version');
  });
});

describe('backup reminder', () => {
  it('stays quiet until there is something to lose', () => {
    expect(isBackupDue(createTestDb().db, '2026-12-15')).toBe(false);
  });

  it('asks when never backed up, or after 14 days', () => {
    const { db, sqlite } = createSeededDb();
    sqlite.exec(`insert into transactions (date, amount, from_account_id, created_at, updated_at) values ('2026-12-01', 1, 1, 'x', 'x')`);
    expect(isBackupDue(db, '2026-12-15')).toBe(true);
    setSetting(db, 'last_backup_at', '2026-12-15');
    expect(isBackupDue(db, '2026-12-28')).toBe(false);
    expect(isBackupDue(db, '2026-12-29')).toBe(true);
  });

  it('can be put off', () => {
    const { db, sqlite } = createSeededDb();
    sqlite.exec(`insert into transactions (date, amount, from_account_id, created_at, updated_at) values ('2026-12-01', 1, 1, 'x', 'x')`);
    setSetting(db, 'backup_snoozed_until', '2026-12-18');
    expect(isBackupDue(db, '2026-12-17')).toBe(false);
    expect(isBackupDue(db, '2026-12-18')).toBe(true);
  });
});

it('names files so they sort by date', () => {
  expect(backupFileName(new Date(2026, 11, 5, 9, 7))).toBe('pesowhere-2026-12-05-0907.db');
});

import { pickBackup, restoreBackup, shareBackup, shareCsv } from '@/device/backup';

/** Records the order things happen in, with file writes finishing late, as on a phone. */
const log: string[] = [];
const mockLog = log;
const mockLate = (entry: string) => new Promise<void>((resolve) => setTimeout(() => { mockLog.push(entry); resolve(); }, 5));
let mockSourceTables: string[] = [];

jest.mock('expo-file-system', () => ({
  Paths: { cache: '/cache' },
  File: class {
    uri: string;
    exists = false;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    create = () => void mockLog.push('created');
    write = () => mockLate('written');
    bytes = async () => new Uint8Array([1, 2, 3]);
  },
}));
jest.mock('expo-sharing', () => ({ shareAsync: async () => void mockLog.push('shared') }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })) }));
jest.mock('expo-sqlite', () => ({
  backupDatabaseSync: () => void mockLog.push('replaced'),
  openDatabaseSync: () => ({ closeSync: jest.fn() }),
  deserializeDatabaseSync: () => ({
    closeSync: () => void mockLog.push('closed'),
    getAllSync: (sql: string) => {
      if (sql.includes('integrity_check')) return [{ integrity_check: 'ok' }];
      if (sql.includes('sqlite_master')) return mockSourceTables.map((name) => ({ name }));
      return [{ version: 1 }];
    },
  }),
}));
jest.mock('@/db/client', () => ({
  sqlite: { serializeAsync: async () => new Uint8Array([1]), databasePath: '/data/SQLite/pesowhere.db' },
  db: {},
  latestMigration: 5,
  copyDatabaseTo: (name: string) => void mockLog.push(`copied to ${name}`),
  prepareDatabase: async () => void mockLog.push('prepared'),
}));
jest.mock('@/services/reports', () => ({ exportCsv: () => 'Date' }));

beforeEach(() => {
  log.length = 0;
  mockSourceTables = ['accounts', 'categories', 'transactions', 'budgets', 'recurring_rules', 'scheduled_items', 'settings', '__drizzle_migrations'];
});

it.each([['backup', shareBackup], ['CSV', shareCsv]])('finishes writing the %s before sharing it', async (_, share) => {
  await share();
  expect(log).toEqual(['created', 'written', 'shared']);
});

it('returns nothing when the file picker is closed', async () => {
  expect(await pickBackup()).toBeNull();
});

it('keeps a copy of the current data before replacing it', async () => {
  await restoreBackup(new Uint8Array([1]));
  expect(log).toEqual(['copied to before-restore.db', 'replaced', 'prepared', 'closed']);
});

it('leaves current data alone when the file is something else', async () => {
  mockSourceTables = ['songs'];
  await expect(restoreBackup(new Uint8Array([1]))).rejects.toThrow('isn’t a PesoWhere backup');
  expect(log).toEqual(['closed']);
});

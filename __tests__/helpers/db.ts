import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

import type { Db } from '@/db/types';
import * as schema from '@/db/schema';
import { createAccount, createCategory } from '@/services/ledger';

export function createTestDb() {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: './drizzle' });
  return { db: db as unknown as Db, sqlite };
}

/** A database with a wallet, a bank account, a savings account and three categories. */
export function createSeededDb() {
  const { db, sqlite } = createTestDb();
  const opened = { openedOn: '2026-01-01' };
  const cash = createAccount(db, { name: 'Cash', type: 'cash', openingBalance: 500000, ...opened });
  const bank = createAccount(db, { name: 'BPI', type: 'bank', openingBalance: 2000000, ...opened });
  const savings = createAccount(db, { name: 'Emergency', type: 'savings', openingBalance: 0, ...opened });
  const food = createCategory(db, { name: 'Food', kind: 'expense', icon: 'food', color: 'orange' });
  const bills = createCategory(db, { name: 'Bills', kind: 'expense', icon: 'bills', color: 'blue' });
  const salary = createCategory(db, { name: 'Salary', kind: 'income', icon: 'salary', color: 'green' });
  return { db, sqlite, cash, bank, savings, food, bills, salary };
}

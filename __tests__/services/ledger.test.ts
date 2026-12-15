import {
  archiveAccount,
  archiveCategory,
  createAccount,
  createCategory,
  createTransaction,
  deleteTransaction,
  getAccount,
  getTransaction,
  listAccounts,
  listCategories,
  listCategoriesByUse,
  listTransactions,
  netWorth,
  restoreAccount,
  seedDefaults,
  updateAccount,
  updateCategory,
  updateTransaction,
} from '@/services/ledger';

import { createSeededDb, createTestDb } from '../helpers/db';

const on = (date: string) => ({ date, note: null });

describe('accounts', () => {
  it('starts at its opening balance', () => {
    const { db, cash } = createSeededDb();
    expect(getAccount(db, cash.id)?.balance).toBe(500000);
  });

  it('rejects a blank name, bad date or fractional centavos', () => {
    const { db } = createTestDb();
    const base = { name: 'Cash', type: 'cash' as const, openingBalance: 0, openedOn: '2026-01-01' };
    expect(() => createAccount(db, { ...base, name: '  ' })).toThrow('Enter a name');
    expect(() => createAccount(db, { ...base, openedOn: '2026-02-30' })).toThrow('valid date');
    expect(() => createAccount(db, { ...base, openingBalance: 10.5 })).toThrow();
    expect(listAccounts(db)).toHaveLength(0);
  });

  it('rejects duplicate names, ignoring case, but allows an unchanged name on edit', () => {
    const { db, cash } = createSeededDb();
    expect(() =>
      createAccount(db, { name: 'cash', type: 'cash', openingBalance: 0, openedOn: '2026-01-01' }),
    ).toThrow('already have');
    updateAccount(db, cash.id, { name: 'Cash', openingBalance: 100 });
    expect(getAccount(db, cash.id)?.balance).toBe(100);
  });

  it('archives only empty accounts, and can restore them', () => {
    const { db, cash, savings } = createSeededDb();
    expect(() => archiveAccount(db, cash.id)).toThrow('₱5,000.00');
    archiveAccount(db, savings.id);
    expect(listAccounts(db).map((a) => a.name)).toEqual(['Cash', 'BPI']);
    restoreAccount(db, savings.id);
    expect(listAccounts(db)).toHaveLength(3);
  });
});

describe('transactions and balances', () => {
  it('moves money for an expense, income and transfer', () => {
    const { db, cash, bank, savings, food, salary } = createSeededDb();
    createTransaction(db, { type: 'expense', amount: 15000, fromAccountId: cash.id, categoryId: food.id, ...on('2026-12-01') });
    createTransaction(db, { type: 'income', amount: 3000000, toAccountId: bank.id, categoryId: salary.id, ...on('2026-12-01') });
    createTransaction(db, { type: 'transfer', amount: 100000, fromAccountId: bank.id, toAccountId: savings.id, ...on('2026-12-02') });
    expect(getAccount(db, cash.id)?.balance).toBe(485000);
    expect(getAccount(db, bank.id)?.balance).toBe(4900000);
    expect(getAccount(db, savings.id)?.balance).toBe(100000);
    expect(netWorth(db)).toBe(485000 + 4900000 + 100000);
  });

  it('does not change net worth on a transfer', () => {
    const { db, cash, bank } = createSeededDb();
    const before = netWorth(db);
    createTransaction(db, { type: 'transfer', amount: 100000, fromAccountId: bank.id, toAccountId: cash.id, ...on('2026-12-02') });
    expect(netWorth(db)).toBe(before);
  });

  it('rejects bad input and saves nothing', () => {
    const { db, cash, food, salary } = createSeededDb();
    const good = { type: 'expense' as const, amount: 100, fromAccountId: cash.id, categoryId: food.id, ...on('2026-12-01') };
    expect(() => createTransaction(db, { ...good, amount: 0 })).toThrow('more than zero');
    expect(() => createTransaction(db, { ...good, amount: -1 })).toThrow('more than zero');
    expect(() => createTransaction(db, { ...good, amount: 1.5 })).toThrow();
    expect(() => createTransaction(db, { ...good, date: 'today' })).toThrow('valid date');
    expect(() => createTransaction(db, { ...good, categoryId: salary.id })).toThrow('expense category');
    expect(() => createTransaction(db, { ...good, categoryId: 999 })).toThrow('expense category');
    expect(() => createTransaction(db, { ...good, fromAccountId: 999 })).toThrow('Choose an account');
    expect(() =>
      createTransaction(db, { type: 'transfer', amount: 1, fromAccountId: cash.id, toAccountId: cash.id, ...on('2026-12-01') }),
    ).toThrow('two different accounts');
    expect(listTransactions(db)).toHaveLength(0);
  });

  it('rejects new transactions in an archived account or category', () => {
    const { db, cash, savings, food } = createSeededDb();
    archiveAccount(db, savings.id);
    expect(() =>
      createTransaction(db, { type: 'transfer', amount: 1, fromAccountId: cash.id, toAccountId: savings.id, ...on('2026-12-01') }),
    ).toThrow('archived');
    archiveCategory(db, food.id);
    expect(() =>
      createTransaction(db, { type: 'expense', amount: 1, fromAccountId: cash.id, categoryId: food.id, ...on('2026-12-01') }),
    ).toThrow('archived');
  });

  it('updates balances when a transaction is edited or deleted', () => {
    const { db, cash, bank, food } = createSeededDb();
    const tx = createTransaction(db, { type: 'expense', amount: 10000, fromAccountId: cash.id, categoryId: food.id, ...on('2026-12-01') });
    updateTransaction(db, tx.id, { type: 'expense', amount: 25000, fromAccountId: bank.id, categoryId: food.id, ...on('2026-12-03') });
    expect(getAccount(db, cash.id)?.balance).toBe(500000);
    expect(getAccount(db, bank.id)?.balance).toBe(1975000);
    expect(getTransaction(db, tx.id)?.date).toBe('2026-12-03');
    deleteTransaction(db, tx.id);
    expect(getAccount(db, bank.id)?.balance).toBe(2000000);
    expect(() => deleteTransaction(db, tx.id)).toThrow('no longer exists');
    expect(() =>
      updateTransaction(db, tx.id, { type: 'expense', amount: 1, fromAccountId: cash.id, categoryId: food.id, ...on('2026-12-01') }),
    ).toThrow('no longer exists');
  });

  it('can still edit the note of a transaction whose category was archived', () => {
    const { db, cash, food } = createSeededDb();
    const tx = createTransaction(db, { type: 'expense', amount: 10000, fromAccountId: cash.id, categoryId: food.id, ...on('2026-12-01') });
    archiveCategory(db, food.id);
    updateTransaction(db, tx.id, { type: 'expense', amount: 10000, fromAccountId: cash.id, categoryId: food.id, date: '2026-12-01', note: 'Jollibee' });
    expect(getTransaction(db, tx.id)?.note).toBe('Jollibee');
  });
});

describe('listing transactions', () => {
  const setup = () => {
    const s = createSeededDb();
    createTransaction(s.db, { type: 'expense', amount: 100, fromAccountId: s.cash.id, categoryId: s.food.id, date: '2026-12-01', note: 'Jollibee 100%' });
    createTransaction(s.db, { type: 'expense', amount: 200, fromAccountId: s.bank.id, categoryId: s.bills.id, date: '2026-12-05', note: null });
    createTransaction(s.db, { type: 'income', amount: 300, toAccountId: s.bank.id, categoryId: s.salary.id, date: '2026-12-03', note: null });
    createTransaction(s.db, { type: 'transfer', amount: 400, fromAccountId: s.bank.id, toAccountId: s.cash.id, date: '2026-12-03', note: null });
    return s;
  };
  const amounts = (rows: { amount: number }[]) => rows.map((r) => r.amount);

  it('returns newest first with names attached', () => {
    const { db } = setup();
    const rows = listTransactions(db);
    expect(amounts(rows)).toEqual([200, 400, 300, 100]);
    expect(rows[0]).toMatchObject({ type: 'expense', fromAccountName: 'BPI', categoryName: 'Bills' });
    expect(rows[1]).toMatchObject({ type: 'transfer', fromAccountName: 'BPI', toAccountName: 'Cash' });
  });

  it('filters by type, account, category and date', () => {
    const { db, cash, food } = setup();
    expect(amounts(listTransactions(db, { type: 'transfer' }))).toEqual([400]);
    expect(amounts(listTransactions(db, { accountId: cash.id }))).toEqual([400, 100]);
    expect(amounts(listTransactions(db, { categoryId: food.id }))).toEqual([100]);
    expect(amounts(listTransactions(db, { from: '2026-12-02', to: '2026-12-03' }))).toEqual([400, 300]);
    expect(amounts(listTransactions(db, { limit: 2 }))).toEqual([200, 400]);
  });

  it('searches notes, categories and accounts, treating % literally', () => {
    const { db } = setup();
    expect(amounts(listTransactions(db, { search: 'jolli' }))).toEqual([100]);
    expect(amounts(listTransactions(db, { search: 'salary' }))).toEqual([300]);
    expect(amounts(listTransactions(db, { search: '%' }))).toEqual([100]);
    expect(listTransactions(db, { search: 'zzz' })).toEqual([]);
  });
});

describe('categories', () => {
  it('can put the most used recently first, keeping unused ones', () => {
    const { db, cash, food, bills } = createSeededDb();
    const spend = (categoryId: number, date: string) => createTransaction(db, { type: 'expense', amount: 1, fromAccountId: cash.id, categoryId, ...on(date) });
    const names = () => listCategoriesByUse(db, 'expense', '2026-12-15').map((c) => c.name);
    expect(names()).toEqual(['Bills', 'Food']);
    spend(food.id, '2026-12-01');
    expect(names()).toEqual(['Food', 'Bills']);
    // Old habits stop counting after 90 days.
    ['2026-01-01', '2026-01-02', '2026-01-03'].forEach((d) => spend(bills.id, d));
    expect(names()).toEqual(['Food', 'Bills']);
  });

  it('seeds defaults once', () => {
    const { db } = createTestDb();
    seedDefaults(db);
    const count = listCategories(db).length;
    expect(count).toBeGreaterThan(8);
    seedDefaults(db);
    expect(listCategories(db)).toHaveLength(count);
  });

  it('does not bring back defaults the user archived', () => {
    const { db } = createTestDb();
    seedDefaults(db);
    listCategories(db).forEach((c) => archiveCategory(db, c.id));
    seedDefaults(db);
    expect(listCategories(db)).toHaveLength(0);
  });

  it('rejects duplicates within a kind, but allows the same name across kinds', () => {
    const { db, food } = createSeededDb();
    expect(() => createCategory(db, { name: 'FOOD', kind: 'expense', icon: 'food', color: 'red' })).toThrow('already have');
    expect(() => createCategory(db, { name: '', kind: 'expense', icon: 'food', color: 'red' })).toThrow('Enter a name');
    createCategory(db, { name: 'Food', kind: 'income', icon: 'food', color: 'red' });
    updateCategory(db, food.id, { name: 'Groceries', icon: 'food', color: 'green' });
    expect(listCategories(db, 'expense').map((c) => c.name)).toEqual(['Bills', 'Groceries']);
  });
});

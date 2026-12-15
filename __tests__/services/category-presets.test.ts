import { noteColors } from '@/components/theme';
import { categoryIcons } from '@/components/ui/icon';
import { categories, type Category } from '@/db/schema';
import { budgetSummary, getBudgetInput, saveBudget } from '@/services/budgets';
import { CATEGORY_PRESETS, DEFAULT_CATEGORIES, OLD_DEFAULT_CATEGORIES } from '@/services/category-presets';
import {
  archiveCategory, createAccount, createCategory, createTransaction, listAccounts, listCategories, listPresets, listTransactions, seedDefaults, tidyOldDefaults, updateCategory,
} from '@/services/ledger';
import { createRule } from '@/services/recurring';
import { spendingByCategory } from '@/services/reports';
import { getSetting, setSetting } from '@/services/settings';

import { createSeededDb, createTestDb } from '../helpers/db';
import { TODAY } from '../helpers/render';

const names = (list: { name: string }[]) => list.map((c) => c.name);

/** A database as the first version of the app left it. */
function createOldDb() {
  const { db } = createTestDb();
  db.insert(categories).values(OLD_DEFAULT_CATEGORIES).run();
  setSetting(db, 'seeded', 'yes');
  const cash = createAccount(db, { name: 'Cash', type: 'cash', openingBalance: 500000, openedOn: '2026-01-01' });
  const find = (name: string) => listCategories(db).find((c) => c.name === name) as Category;
  return { db, cash, find };
}

describe('starter categories', () => {
  it('are only Entertainment, Food, Transport and Salary', () => {
    const { db } = createTestDb();
    seedDefaults(db);
    expect(names(listCategories(db, 'expense'))).toEqual(['Entertainment', 'Food', 'Transport']);
    expect(names(listCategories(db, 'income'))).toEqual(['Salary']);
  });

  it('are not touched by the cleanup on a new install', () => {
    const { db } = createTestDb();
    seedDefaults(db);
    createCategory(db, OLD_DEFAULT_CATEGORIES.find((c) => c.name === 'Rent')!);
    tidyOldDefaults(db);
    expect(names(listCategories(db, 'expense'))).toEqual(['Entertainment', 'Food', 'Rent', 'Transport']);
  });
});

describe('presets', () => {
  const all = [...CATEGORY_PRESETS, ...DEFAULT_CATEGORIES, ...OLD_DEFAULT_CATEGORIES];

  it.each(all.map((c) => [`${c.kind} ${c.name}`, c] as const))('%s uses an icon and colour that exist', (_, preset) => {
    expect(Object.keys(categoryIcons)).toContain(preset.icon);
    expect(Object.keys(noteColors)).toContain(preset.color);
  });

  it('have unique names within each kind', () => {
    const keys = CATEGORY_PRESETS.map((c) => `${c.kind} ${c.name.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('hide the ones already in use, ignoring capitals, and the ones archived', () => {
    const { db } = createTestDb();
    const before = names(listPresets(db, 'expense'));
    expect(before).toEqual(expect.arrayContaining(['Groceries', 'Bills', 'Rent']));
    createCategory(db, { name: 'groceries', kind: 'expense', icon: 'food', color: 'red' });
    archiveCategory(db, createCategory(db, { name: 'Rent', kind: 'expense', icon: 'home', color: 'red' }).id);
    expect(names(listPresets(db, 'expense'))).toEqual(before.filter((n) => n !== 'Groceries' && n !== 'Rent'));
  });

  it('keep income and expenses apart', () => {
    const { db } = createTestDb();
    createCategory(db, { name: 'Gifts', kind: 'expense', icon: 'gift', color: 'red' });
    expect(names(listPresets(db, 'income'))).toContain('Gifts');
    expect(names(listPresets(db, 'income'))).not.toContain('Groceries');
    expect(listPresets(db, 'income').every((p) => p.kind === 'income')).toBe(true);
  });
});

describe('removing old starter categories', () => {
  it('leaves the short list when nothing was used', () => {
    const { db } = createOldDb();
    tidyOldDefaults(db);
    expect(names(listCategories(db))).toEqual(['Entertainment', 'Food', 'Salary', 'Transport']);
  });

  it('keeps categories used by a transaction, a bill or a budget, with every total unchanged', () => {
    const { db, cash, find } = createOldDb();
    createTransaction(db, { type: 'expense', amount: 12000, fromAccountId: cash.id, categoryId: find('Groceries').id, date: '2026-12-10' });
    createRule(db, { type: 'expense', name: 'Meralco', amount: 200000, fromAccountId: cash.id, categoryId: find('Bills').id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
    const id = saveBudget(db, { name: 'Dec', startDate: '2026-12-01', endDate: '2026-12-31', expectedIncome: 0, lines: [{ categoryId: find('Health').id, plannedAmount: 5000 }] });
    const totals = () => [listAccounts(db), listTransactions(db), budgetSummary(db, id), getBudgetInput(db, id), spendingByCategory(db, '2026-12-01', '2026-12-31')];
    const before = totals();
    tidyOldDefaults(db);
    expect(names(listCategories(db))).toEqual(['Bills', 'Entertainment', 'Food', 'Groceries', 'Health', 'Salary', 'Transport']);
    expect(totals()).toEqual(before);
  });

  it.each([['name', { name: 'Upa' }], ['icon', { icon: 'other' }], ['colour', { color: 'red' }]])('keeps one whose %s was changed', (_, change) => {
    const { db, find } = createOldDb();
    const rent = find('Rent');
    updateCategory(db, rent.id, { name: rent.name, icon: rent.icon, color: rent.color, ...change });
    tidyOldDefaults(db);
    expect(listCategories(db).some((c) => c.id === rent.id)).toBe(true);
  });

  it('keeps archived ones and ones the user made', () => {
    const { db, find } = createOldDb();
    archiveCategory(db, find('Rent').id);
    createCategory(db, { name: 'Ukulele', kind: 'expense', icon: 'fun', color: 'blue' });
    tidyOldDefaults(db);
    expect(names(listCategories(db, undefined, { archived: true }))).toEqual(['Rent']);
    expect(names(listCategories(db))).toContain('Ukulele');
  });

  it('keeps a used Fun instead of adding Entertainment', () => {
    const { db, cash, find } = createOldDb();
    createTransaction(db, { type: 'expense', amount: 1, fromAccountId: cash.id, categoryId: find('Fun').id, date: '2026-12-10' });
    tidyOldDefaults(db);
    expect(names(listCategories(db, 'expense'))).toEqual(['Food', 'Fun', 'Transport']);
  });

  it('does not add a second Entertainment', () => {
    const { db } = createOldDb();
    createCategory(db, { name: 'entertainment', kind: 'expense', icon: 'fun', color: 'blue' });
    tidyOldDefaults(db);
    expect(names(listCategories(db, 'expense'))).toEqual(['entertainment', 'Food', 'Transport']);
  });

  it('runs once, so a preset added later is kept', () => {
    const { db } = createOldDb();
    tidyOldDefaults(db);
    expect(getSetting(db, 'old_defaults_tidied')).toBe('yes');
    createCategory(db, OLD_DEFAULT_CATEGORIES.find((c) => c.name === 'Rent')!);
    seedDefaults(db);
    tidyOldDefaults(db);
    expect(names(listCategories(db, 'expense'))).toContain('Rent');
  });

  it('leaves user-made lists alone', () => {
    const { db } = createSeededDb();
    const before = listCategories(db);
    tidyOldDefaults(db);
    expect(listCategories(db)).toEqual(before);
  });
});

it('keeps every icon key already stored in the database', () => {
  const stored = ['food', 'groceries', 'transport', 'bills', 'home', 'phone', 'health', 'shopping', 'fun', 'family', 'fees', 'other', 'salary', 'work', 'gift', 'school', 'pet', 'travel', 'coffee', 'car'];
  expect(Object.keys(categoryIcons)).toEqual(expect.arrayContaining(stored));
});

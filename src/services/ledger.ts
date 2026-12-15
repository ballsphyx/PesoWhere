import { and, asc, desc, eq, gte, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';

import {
  ACCOUNT_TYPES,
  accounts,
  budgetLines,
  categories,
  recurringRules,
  scheduledItems,
  transactions,
  type Account,
  type AccountType,
  type Category,
  type Transaction,
} from '@/db/schema';
import type { Db } from '@/db/types';
import { addDays } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { AppError, centavos, check, dateField, idField, nameField, noteField, positiveAmount } from '@/lib/validation';

import { CATEGORY_PRESETS, DEFAULT_CATEGORIES, OLD_DEFAULT_CATEGORIES, type CategoryPreset } from './category-presets';
import { getSetting, setSetting } from './settings';

export const SPENDABLE_TYPES: readonly AccountType[] = ['cash', 'bank', 'ewallet'];
export const DEBT_TYPES: readonly AccountType[] = ['payable', 'receivable'];
export const isSpendable = (type: AccountType) => SPENDABLE_TYPES.includes(type);

export type AccountWithBalance = Account & { balance: number };
export type TransactionType = 'expense' | 'income' | 'transfer';

const now = () => new Date().toISOString();
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------------------------------------------------------------- accounts

const accountInput = z.object({
  name: nameField,
  type: z.enum(ACCOUNT_TYPES),
  openingBalance: centavos,
  openedOn: dateField,
});

const balanceSql = sql<number>`${accounts.openingBalance}
  + coalesce((select sum(t.amount) from transactions t where t.to_account_id = ${sql.raw('"accounts"."id"')}), 0)
  - coalesce((select sum(t.amount) from transactions t where t.from_account_id = ${sql.raw('"accounts"."id"')}), 0)`;

const accountColumns = {
  id: accounts.id,
  name: accounts.name,
  type: accounts.type,
  openingBalance: accounts.openingBalance,
  openedOn: accounts.openedOn,
  archivedAt: accounts.archivedAt,
  balance: balanceSql,
};

export function listAccounts(db: Db, options: { archived?: boolean; types?: readonly AccountType[] } = {}): AccountWithBalance[] {
  return db
    .select(accountColumns)
    .from(accounts)
    .orderBy(asc(accounts.id))
    .all()
    .filter((a) => (a.archivedAt !== null) === (options.archived ?? false))
    .filter((a) => !options.types || options.types.includes(a.type));
}

export function getAccount(db: Db, id: number): AccountWithBalance | undefined {
  return db.select(accountColumns).from(accounts).where(eq(accounts.id, id)).get();
}

function assertAccountNameFree(db: Db, name: string, exceptId?: number) {
  const taken = db.select().from(accounts).all().some((a) => a.id !== exceptId && !a.archivedAt && sameName(a.name, name));
  if (taken) throw new AppError(`You already have an account called ${name.trim()}`, 'name');
}

export function createAccount(db: Db, input: z.input<typeof accountInput>): Account {
  const data = check(accountInput, input);
  assertAccountNameFree(db, data.name);
  return db.insert(accounts).values(data).returning().get();
}

export function updateAccount(db: Db, id: number, input: { name?: string; openingBalance?: number }): void {
  const data = check(accountInput.pick({ name: true, openingBalance: true }).partial(), input);
  if (data.name !== undefined) assertAccountNameFree(db, data.name, id);
  db.update(accounts).set(data).where(eq(accounts.id, id)).run();
}

export function archiveAccount(db: Db, id: number): void {
  const account = getAccount(db, id);
  if (!account) throw new AppError('That account no longer exists');
  if (account.balance !== 0) {
    throw new AppError(`${account.name} still has ${formatMoney(account.balance)}. Move it to another account first.`);
  }
  const rule = db
    .select({ name: recurringRules.name })
    .from(recurringRules)
    .where(
      and(
        or(eq(recurringRules.fromAccountId, id), eq(recurringRules.toAccountId, id)),
        // Still running: open-ended, or with an unpaid item left.
        or(
          and(isNull(recurringRules.endDate), isNull(recurringRules.maxOccurrences)),
          sql`exists (select 1 from scheduled_items s where s.rule_id = ${recurringRules.id} and s.skipped_at is null
            and s.expected_amount > coalesce((select sum(t.amount) from transactions t where t.scheduled_item_id = s.id), 0))`,
        ),
      ),
    )
    .get();
  if (rule) throw new AppError(`${rule.name} still uses ${account.name}. Change or end that bill first.`);
  db.update(accounts).set({ archivedAt: now() }).where(eq(accounts.id, id)).run();
}

export function restoreAccount(db: Db, id: number): void {
  const account = getAccount(db, id);
  if (!account) throw new AppError('That account no longer exists');
  assertAccountNameFree(db, account.name, id);
  db.update(accounts).set({ archivedAt: null }).where(eq(accounts.id, id)).run();
}

export function netWorth(db: Db): number {
  return db.select({ balance: balanceSql }).from(accounts).all().reduce((sum, a) => sum + a.balance, 0);
}

// -------------------------------------------------------------- categories

const categoryInput = z.object({
  name: nameField,
  kind: z.enum(['income', 'expense']),
  icon: z.string().min(1),
  color: z.string().min(1),
});

export function listCategories(db: Db, kind?: Category['kind'], options: { archived?: boolean } = {}): Category[] {
  return db
    .select()
    .from(categories)
    .orderBy(sql`lower(${categories.name})`)
    .all()
    .filter((c) => (c.archivedAt !== null) === (options.archived ?? false) && (!kind || c.kind === kind));
}

/** Most used in the last 90 days first, then by name. */
export function listCategoriesByUse(db: Db, kind: Category['kind'], today: string): Category[] {
  const uses = new Map<number | null, number>();
  for (const { categoryId } of db.select().from(transactions).where(gte(transactions.date, addDays(today, -90))).all()) {
    uses.set(categoryId, (uses.get(categoryId) ?? 0) + 1);
  }
  return listCategories(db, kind).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
}

function assertCategoryNameFree(db: Db, name: string, kind: Category['kind'], exceptId?: number) {
  if (listCategories(db, kind).some((c) => c.id !== exceptId && sameName(c.name, name))) {
    throw new AppError(`You already have a category called ${name.trim()}`, 'name');
  }
}

export function createCategory(db: Db, input: z.input<typeof categoryInput>): Category {
  const data = check(categoryInput, input);
  assertCategoryNameFree(db, data.name, data.kind);
  return db.insert(categories).values(data).returning().get();
}

export function updateCategory(db: Db, id: number, input: Pick<Category, 'name' | 'icon' | 'color'>): void {
  const data = check(categoryInput.omit({ kind: true }), input);
  const category = db.select().from(categories).where(eq(categories.id, id)).get();
  if (!category) throw new AppError('That category no longer exists');
  assertCategoryNameFree(db, data.name, category.kind, id);
  db.update(categories).set(data).where(eq(categories.id, id)).run();
}

export function archiveCategory(db: Db, id: number): void {
  db.update(categories).set({ archivedAt: now() }).where(eq(categories.id, id)).run();
}

export function restoreCategory(db: Db, id: number): void {
  const category = db.select().from(categories).where(eq(categories.id, id)).get();
  if (!category) throw new AppError('That category no longer exists');
  assertCategoryNameFree(db, category.name, category.kind, id);
  db.update(categories).set({ archivedAt: null }).where(eq(categories.id, id)).run();
}

/** Presets not in use yet. Archived ones count as in use: restoring them keeps their history together. */
export function listPresets(db: Db, kind: Category['kind']): CategoryPreset[] {
  const taken = [...listCategories(db, kind), ...listCategories(db, kind, { archived: true })];
  return CATEGORY_PRESETS.filter((preset) => preset.kind === kind && !taken.some((c) => sameName(c.name, preset.name)));
}

/** Adds the starter categories on first launch only. */
export function seedDefaults(db: Db): void {
  if (getSetting(db, 'seeded')) return;
  db.transaction((tx) => {
    tx.insert(categories).values(DEFAULT_CATEGORIES).run();
    setSetting(tx, 'seeded', 'yes');
    setSetting(tx, 'old_defaults_tidied', 'yes');
  });
}

/**
 * The first version started with 16 categories. Removes those never used or edited, once.
 * An unused "Fun" becomes the new "Entertainment".
 */
export function tidyOldDefaults(db: Db): void {
  if (getSetting(db, 'old_defaults_tidied')) return;
  const isOneOf = (list: CategoryPreset[], c: Category) =>
    list.some((d) => d.kind === c.kind && d.name === c.name && d.icon === c.icon && d.color === c.color);
  db.transaction((tx) => {
    const used = new Set(
      [transactions, recurringRules, budgetLines].flatMap((table) => tx.select({ id: table.categoryId }).from(table).all().map((row) => row.id)),
    );
    const unused = listCategories(tx).filter((c) => !used.has(c.id) && isOneOf(OLD_DEFAULT_CATEGORIES, c) && !isOneOf(DEFAULT_CATEGORIES, c));
    for (const { id } of unused) tx.delete(categories).where(eq(categories.id, id)).run();

    const entertainment = DEFAULT_CATEGORIES.find((c) => c.name === 'Entertainment')!;
    const free = listPresets(tx, 'expense').includes(entertainment);
    if (free && unused.some((c) => c.name === 'Fun')) tx.insert(categories).values(entertainment).run();
    setSetting(tx, 'old_defaults_tidied', 'yes');
  });
}

// ------------------------------------------------------------ transactions

const shared = { amount: positiveAmount, date: dateField, note: noteField };
const account = idField('Choose an account');

const transactionInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('expense'), fromAccountId: account, categoryId: idField('Choose a category'), ...shared }),
  z.object({ type: z.literal('income'), toAccountId: account, categoryId: idField('Choose a category'), ...shared }),
  z.object({ type: z.literal('transfer'), fromAccountId: account, toAccountId: account, ...shared }),
]);

export type TransactionInput = z.input<typeof transactionInput>;

export function typeOf(t: Pick<Transaction, 'fromAccountId' | 'toAccountId'>): TransactionType {
  if (t.fromAccountId && t.toAccountId) return 'transfer';
  return t.fromAccountId ? 'expense' : 'income';
}

/** Validates input and returns the row to store. `previous` lets edits keep archived choices. */
function toRow(db: Db, input: TransactionInput, previous?: Transaction, allowArchived = false) {
  const data = check(transactionInput, input);
  const row = {
    date: data.date,
    amount: data.amount,
    note: data.note,
    fromAccountId: data.type === 'income' ? null : data.fromAccountId,
    toAccountId: data.type === 'expense' ? null : data.toAccountId,
    categoryId: data.type === 'transfer' ? null : data.categoryId,
  };
  if (row.fromAccountId !== null && row.fromAccountId === row.toAccountId) {
    throw new AppError('Choose two different accounts', 'toAccountId');
  }
  for (const id of [row.fromAccountId, row.toAccountId]) {
    if (id === null) continue;
    const found = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!found) throw new AppError('Choose an account');
    const unchanged = previous?.fromAccountId === id || previous?.toAccountId === id;
    if (found.archivedAt && !unchanged && !allowArchived) throw new AppError(`${found.name} is archived. Choose another account.`);
  }
  if (data.type !== 'transfer') {
    const found = db.select().from(categories).where(eq(categories.id, data.categoryId)).get();
    if (!found || found.kind !== data.type) {
      throw new AppError(`Choose an ${data.type} category`, 'categoryId');
    }
    if (found.archivedAt && previous?.categoryId !== found.id && !allowArchived) {
      throw new AppError(`${found.name} is archived. Choose another category.`, 'categoryId');
    }
  }
  return row;
}

/**
 * `scheduledItemId` links a payment to the bill it settles. Those may use a category or
 * account archived after the bill was set up, so that a due bill can always be paid.
 */
export function createTransaction(db: Db, input: TransactionInput, scheduledItemId: number | null = null): Transaction {
  const row = toRow(db, input, undefined, scheduledItemId !== null);
  const timestamp = now();
  return db
    .insert(transactions)
    .values({ ...row, scheduledItemId, createdAt: timestamp, updatedAt: timestamp })
    .returning()
    .get();
}

function requireTransaction(db: Db, id: number): Transaction {
  const found = db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!found) throw new AppError('That transaction no longer exists');
  return found;
}

export function updateTransaction(db: Db, id: number, input: TransactionInput): void {
  const row = toRow(db, input, requireTransaction(db, id));
  db.update(transactions).set({ ...row, updatedAt: now() }).where(eq(transactions.id, id)).run();
}

export function deleteTransaction(db: Db, id: number): void {
  const transaction = requireTransaction(db, id);
  db.transaction((tx) => {
    tx.delete(transactions).where(eq(transactions.id, id)).run();
    if (!transaction.scheduledItemId) return;
    // Otherwise an automatic bill would post the same transaction again at the next launch.
    const item = tx
      .select({ autoPost: recurringRules.autoPost })
      .from(scheduledItems)
      .innerJoin(recurringRules, eq(recurringRules.id, scheduledItems.ruleId))
      .where(eq(scheduledItems.id, transaction.scheduledItemId))
      .get();
    if (item?.autoPost) {
      tx.update(scheduledItems).set({ skippedAt: now() }).where(eq(scheduledItems.id, transaction.scheduledItemId)).run();
    }
  });
}

const fromAccount = alias(accounts, 'from_account');
const toAccount = alias(accounts, 'to_account');

function selectTransactions(db: Db) {
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      amount: transactions.amount,
      note: transactions.note,
      fromAccountId: transactions.fromAccountId,
      toAccountId: transactions.toAccountId,
      categoryId: transactions.categoryId,
      scheduledItemId: transactions.scheduledItemId,
      fromAccountName: fromAccount.name,
      fromAccountType: fromAccount.type,
      toAccountName: toAccount.name,
      toAccountType: toAccount.type,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      scheduledName: recurringRules.name,
    })
    .from(transactions)
    .leftJoin(fromAccount, eq(fromAccount.id, transactions.fromAccountId))
    .leftJoin(toAccount, eq(toAccount.id, transactions.toAccountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(scheduledItems, eq(scheduledItems.id, transactions.scheduledItemId))
    .leftJoin(recurringRules, eq(recurringRules.id, scheduledItems.ruleId));
}

const withType = <T extends Pick<Transaction, 'fromAccountId' | 'toAccountId'>>(row: T) => ({ ...row, type: typeOf(row) });

export type TransactionFilter = {
  type?: TransactionType;
  accountId?: number;
  categoryId?: number;
  from?: string;
  to?: string;
  search?: string;
  limit?: number;
};

export function listTransactions(db: Db, filter: TransactionFilter = {}) {
  const where: (SQL | undefined)[] = [];
  if (filter.type === 'expense') where.push(isNull(transactions.toAccountId));
  if (filter.type === 'income') where.push(isNull(transactions.fromAccountId));
  if (filter.type === 'transfer') where.push(sql`${transactions.fromAccountId} is not null and ${transactions.toAccountId} is not null`);
  if (filter.accountId) {
    where.push(or(eq(transactions.fromAccountId, filter.accountId), eq(transactions.toAccountId, filter.accountId)));
  }
  if (filter.categoryId) where.push(eq(transactions.categoryId, filter.categoryId));
  if (filter.from) where.push(gte(transactions.date, filter.from));
  if (filter.to) where.push(lte(transactions.date, filter.to));
  const term = filter.search?.trim().toLowerCase();
  if (term) {
    const matches = (column: unknown) => sql`instr(lower(coalesce(${column}, '')), ${term}) > 0`;
    where.push(
      or(
        matches(transactions.note),
        matches(categories.name),
        matches(fromAccount.name),
        matches(toAccount.name),
        matches(recurringRules.name),
      ),
    );
  }
  return selectTransactions(db)
    .where(and(...where))
    .orderBy(desc(transactions.date), desc(transactions.id))
    .limit(filter.limit ?? -1)
    .all()
    .map(withType);
}

export type TransactionRow = ReturnType<typeof listTransactions>[number];

export function getTransaction(db: Db, id: number): TransactionRow | undefined {
  const row = selectTransactions(db).where(eq(transactions.id, id)).get();
  return row && withType(row);
}

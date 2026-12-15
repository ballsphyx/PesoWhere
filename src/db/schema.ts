import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';

export const ACCOUNT_TYPES = ['cash', 'bank', 'ewallet', 'savings', 'credit_card', 'payable', 'receivable'] as const;
export const FREQUENCIES = ['daily', 'weekly', 'semimonthly', 'monthly', 'yearly'] as const;

export const accounts = sqliteTable('accounts', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  type: text({ enum: ACCOUNT_TYPES }).notNull(),
  openingBalance: integer('opening_balance').notNull().default(0),
  openedOn: text('opened_on').notNull(),
  archivedAt: text('archived_at'),
});

export const categories = sqliteTable('categories', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  kind: text({ enum: ['income', 'expense'] }).notNull(),
  icon: text().notNull(),
  color: text().notNull(),
  archivedAt: text('archived_at'),
});

export const recurringRules = sqliteTable(
  'recurring_rules',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    amount: integer().notNull(),
    fromAccountId: integer('from_account_id').references(() => accounts.id),
    toAccountId: integer('to_account_id').references(() => accounts.id),
    categoryId: integer('category_id').references(() => categories.id),
    frequency: text({ enum: FREQUENCIES }).notNull(),
    interval: integer().notNull().default(1),
    anchorDate: text('anchor_date').notNull(),
    endDate: text('end_date'),
    maxOccurrences: integer('max_occurrences'),
    autoPost: integer('auto_post', { mode: 'boolean' }).notNull().default(false),
    pausedAt: text('paused_at'),
  },
  (t) => [
    check('rule_amount_positive', sql`${t.amount} > 0`),
    check('rule_interval_positive', sql`${t.interval} > 0`),
    check('rule_has_account', sql`${t.fromAccountId} IS NOT NULL OR ${t.toAccountId} IS NOT NULL`),
  ],
);

export const scheduledItems = sqliteTable(
  'scheduled_items',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    ruleId: integer('rule_id')
      .notNull()
      .references(() => recurringRules.id, { onDelete: 'cascade' }),
    dueDate: text('due_date').notNull(),
    expectedAmount: integer('expected_amount').notNull(),
    skippedAt: text('skipped_at'),
  },
  (t) => [unique('scheduled_rule_day').on(t.ruleId, t.dueDate), index('scheduled_due').on(t.dueDate)],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    date: text().notNull(),
    amount: integer().notNull(),
    fromAccountId: integer('from_account_id').references(() => accounts.id),
    toAccountId: integer('to_account_id').references(() => accounts.id),
    categoryId: integer('category_id').references(() => categories.id),
    scheduledItemId: integer('scheduled_item_id').references(() => scheduledItems.id, { onDelete: 'set null' }),
    note: text(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    check('tx_amount_positive', sql`${t.amount} > 0`),
    check('tx_has_account', sql`${t.fromAccountId} IS NOT NULL OR ${t.toAccountId} IS NOT NULL`),
    check('tx_accounts_differ', sql`${t.fromAccountId} IS NULL OR ${t.toAccountId} IS NULL OR ${t.fromAccountId} <> ${t.toAccountId}`),
    index('tx_date').on(t.date),
    index('tx_category').on(t.categoryId),
    index('tx_from').on(t.fromAccountId),
    index('tx_to').on(t.toAccountId),
    index('tx_scheduled').on(t.scheduledItemId),
  ],
);

export const debts = sqliteTable('debts', {
  accountId: integer('account_id')
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  kind: text({ enum: ['installment', 'personal_loan'] }).notNull(),
  direction: text({ enum: ['i_owe', 'owed_to_me'] }).notNull(),
  counterparty: text().notNull(),
  totalPayable: integer('total_payable').notNull(),
  /** Payments made before the debt was added to the app, for "4 of 12" progress. */
  priorPayments: integer('prior_payments').notNull().default(0),
  startDate: text('start_date').notNull(),
  ruleId: integer('rule_id').references(() => recurringRules.id, { onDelete: 'set null' }),
  notes: text(),
});

export const savingsGoals = sqliteTable('savings_goals', {
  id: integer().primaryKey({ autoIncrement: true }),
  accountId: integer('account_id')
    .notNull()
    .unique()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  targetAmount: integer('target_amount').notNull(),
  targetDate: text('target_date'),
});

export const budgets = sqliteTable(
  'budgets',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    expectedIncome: integer('expected_income').notNull().default(0),
  },
  (t) => [check('budget_dates', sql`${t.endDate} >= ${t.startDate}`)],
);

export const budgetLines = sqliteTable(
  'budget_lines',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    budgetId: integer('budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    categoryId: integer('category_id').references(() => categories.id),
    accountId: integer('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
    plannedAmount: integer('planned_amount').notNull(),
  },
  (t) => [
    check('line_one_target', sql`(${t.categoryId} IS NULL) <> (${t.accountId} IS NULL)`),
    unique('line_category').on(t.budgetId, t.categoryId),
    unique('line_account').on(t.budgetId, t.accountId),
  ],
);

export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type Frequency = (typeof FREQUENCIES)[number];
export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type RecurringRule = typeof recurringRules.$inferSelect;
export type ScheduledItem = typeof scheduledItems.$inferSelect;
export type Debt = typeof debts.$inferSelect;
export type SavingsGoal = typeof savingsGoals.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type BudgetLine = typeof budgetLines.$inferSelect;

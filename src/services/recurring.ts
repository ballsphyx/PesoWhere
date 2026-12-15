import { and, asc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';

import {
  accounts,
  categories,
  debts,
  FREQUENCIES,
  recurringRules,
  scheduledItems,
  type Debt,
  type Frequency,
  type RecurringRule,
} from '@/db/schema';
import type { Db } from '@/db/types';
import { addDays, addMonths, clampedDate, dateParts, daysBetween, type DateString } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { AppError, check, dateField, idField, nameField, positiveAmount } from '@/lib/validation';

import { createTransaction, getAccount, typeOf, type TransactionInput } from './ledger';

/** How far ahead open-ended bills are generated. */
export const HORIZON_DAYS = 62;

// ------------------------------------------------------------- occurrences

type Pattern = Pick<RecurringRule, 'frequency' | 'interval' | 'anchorDate' | 'endDate'>;

function occurrenceAt(pattern: Pattern, index: number): DateString {
  const { anchorDate, interval } = pattern;
  switch (pattern.frequency) {
    case 'daily':
      return addDays(anchorDate, index * interval);
    case 'weekly':
      return addDays(anchorDate, index * interval * 7);
    case 'monthly':
      return addMonths(anchorDate, index * interval);
    case 'yearly':
      return addMonths(anchorDate, index * interval * 12);
    case 'semimonthly': {
      // Two days about half a month apart: 15 and 30, or 5 and 20. The 31st pairs with the 15th.
      const { year, month, day } = dateParts(anchorDate);
      const early = day <= 15 ? day : day >= 30 ? 15 : day - 15;
      const late = day <= 15 ? day + 15 : day;
      const slot = index + (day <= 15 ? 0 : 1);
      const monthIndex = year * 12 + (month - 1) + Math.floor(slot / 2);
      return clampedDate(Math.floor(monthIndex / 12), (monthIndex % 12) + 1, slot % 2 === 0 ? early : late);
    }
  }
}

/** Due dates after `after`, up to `until` and/or `max` results. Always counted from the anchor, so they never drift. */
export function occurrences(
  pattern: Pattern,
  { after, until, max }: { after?: DateString; until: DateString | null; max?: number },
): DateString[] {
  const last = [until, pattern.endDate].filter((d): d is string => !!d).sort()[0];
  if (!last && max === undefined) throw new Error('occurrences needs an end date or a limit');
  const result: DateString[] = [];
  for (let i = 0; max === undefined || result.length < max; i++) {
    const date = occurrenceAt(pattern, i);
    if (last && date > last) break;
    if (!after || date > after) result.push(date);
  }
  return result;
}

// ------------------------------------------------------------------- items

const fromAccount = alias(accounts, 'from_account');
const toAccount = alias(accounts, 'to_account');
const paidSql = sql<number>`coalesce((select sum(t.amount) from transactions t where t.scheduled_item_id = ${scheduledItems.id}), 0)`;

export type ItemStatus = 'paid' | 'partial' | 'pending' | 'overdue' | 'skipped';
export type ItemFilter = { ruleId?: number; itemId?: number; from?: DateString; to?: DateString; openOnly?: boolean };

export function listItems(db: Db, today: DateString, filter: ItemFilter = {}) {
  const where: SQL[] = [];
  if (filter.ruleId) where.push(eq(scheduledItems.ruleId, filter.ruleId));
  if (filter.itemId) where.push(eq(scheduledItems.id, filter.itemId));
  if (filter.from) where.push(gte(scheduledItems.dueDate, filter.from));
  if (filter.to) where.push(lte(scheduledItems.dueDate, filter.to));
  return db
    .select({
      id: scheduledItems.id,
      ruleId: scheduledItems.ruleId,
      dueDate: scheduledItems.dueDate,
      expectedAmount: scheduledItems.expectedAmount,
      skippedAt: scheduledItems.skippedAt,
      paid: paidSql,
      name: recurringRules.name,
      fromAccountId: recurringRules.fromAccountId,
      fromAccountType: fromAccount.type,
      toAccountId: recurringRules.toAccountId,
      toAccountType: toAccount.type,
      categoryId: recurringRules.categoryId,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      autoPost: recurringRules.autoPost,
      debtAccountId: debts.accountId,
      debtKind: debts.kind,
      priorPayments: debts.priorPayments,
    })
    .from(scheduledItems)
    .innerJoin(recurringRules, eq(recurringRules.id, scheduledItems.ruleId))
    .leftJoin(fromAccount, eq(fromAccount.id, recurringRules.fromAccountId))
    .leftJoin(toAccount, eq(toAccount.id, recurringRules.toAccountId))
    .leftJoin(categories, eq(categories.id, recurringRules.categoryId))
    .leftJoin(debts, eq(debts.ruleId, recurringRules.id))
    .where(and(...where))
    .orderBy(asc(scheduledItems.dueDate), asc(scheduledItems.id))
    .all()
    .map((item) => {
      const remaining = item.skippedAt ? 0 : Math.max(0, item.expectedAmount - item.paid);
      let status: ItemStatus = 'pending';
      if (item.skippedAt) status = 'skipped';
      else if (remaining === 0) status = 'paid';
      else if (item.paid > 0) status = 'partial';
      else if (item.dueDate < today) status = 'overdue';
      return { ...item, type: typeOf(item), remaining, status, isLate: remaining > 0 && item.dueDate < today };
    })
    .filter((item) => !filter.openOnly || item.remaining > 0);
}

export type ScheduledRow = ReturnType<typeof listItems>[number];

export function getItem(db: Db, id: number, today: DateString): ScheduledRow | undefined {
  return listItems(db, today, { itemId: id })[0];
}

function requireItem(db: Db, id: number): ScheduledRow {
  // The status shown here never depends on the date; only paid and skipped matter.
  const item = getItem(db, id, '0000-00-00');
  if (!item) throw new AppError('That bill no longer exists');
  return item;
}

// -------------------------------------------------------------- generation

function generate(db: Db, rule: RecurringRule, until: DateString) {
  if (rule.pausedAt) return;
  const existing = db
    .select({ dueDate: scheduledItems.dueDate })
    .from(scheduledItems)
    .where(eq(scheduledItems.ruleId, rule.id))
    .orderBy(asc(scheduledItems.dueDate))
    .all();
  const left = rule.maxOccurrences === null ? undefined : rule.maxOccurrences - existing.length;
  if (left !== undefined && left <= 0) return;
  const dates = occurrences(rule, {
    after: existing.at(-1)?.dueDate,
    until: left === undefined ? until : null,
    max: left,
  });
  if (dates.length === 0) return;
  db.insert(scheduledItems)
    .values(dates.map((dueDate) => ({ ruleId: rule.id, dueDate, expectedAmount: rule.amount })))
    .onConflictDoNothing()
    .run();
}

/**
 * Brings the schedule up to date and posts automatic bills that have come due.
 * Runs at every launch, so repeating it must change nothing. Returns how many were posted.
 */
export function syncSchedule(db: Db, today: DateString, until: DateString = addDays(today, HORIZON_DAYS)): number {
  return db.transaction((tx) => {
    const rules = tx.select().from(recurringRules).all();
    rules.forEach((rule) => generate(tx, rule, until));
    const due = listItems(tx, today, { to: today, openOnly: true }).filter((item) => item.autoPost && item.paid === 0);
    due.forEach((item) => postPayment(tx, item, item.remaining, item.dueDate));
    return due.length;
  });
}

// ---------------------------------------------------------------- payments

function postPayment(db: Db, item: ScheduledRow, amount: number, date: DateString, accountId?: number) {
  const type = item.type;
  // For transfers the replaceable side is the everyday account, not the debt or savings account.
  const replaceTo = type === 'income' || (type === 'transfer' && item.fromAccountType === 'receivable');
  const from = (!replaceTo && accountId) || item.fromAccountId;
  const to = (replaceTo && accountId) || item.toAccountId;
  const input = {
    type, amount, date, note: null, fromAccountId: from, toAccountId: to, categoryId: item.categoryId,
  } as TransactionInput;
  createTransaction(db, input, item.id);
}

export function debtOf(db: Db, accountId: number): Debt | undefined {
  return db.select().from(debts).where(eq(debts.accountId, accountId)).get();
}

/** Pays a debt: first the chosen payment, then the oldest unpaid ones, then whatever else is owed. */
export function payDebtAmount(
  db: Db,
  accountId: number,
  { amount, date, cashAccountId, firstItemId }: { amount: number; date: DateString; cashAccountId: number; firstItemId?: number },
): void {
  const debt = debtOf(db, accountId);
  const account = getAccount(db, accountId);
  if (!debt || !account) throw new AppError('That debt no longer exists');
  const owed = Math.abs(account.balance);
  if (amount > owed) {
    const who = debt.direction === 'i_owe' ? 'You owe' : `${debt.counterparty} owes you`;
    throw new AppError(`${who} only ${formatMoney(owed)}`, 'amount');
  }
  db.transaction((tx) => {
    const open = debt.ruleId ? listItems(tx, date, { ruleId: debt.ruleId, openOnly: true }) : [];
    const ordered = [...open.filter((i) => i.id === firstItemId), ...open.filter((i) => i.id !== firstItemId)];
    let left = amount;
    for (const item of ordered) {
      if (left === 0) break;
      const part = Math.min(left, item.remaining);
      postPayment(tx, item, part, date, cashAccountId);
      left -= part;
    }
    if (left > 0) {
      const [fromAccountId, toAccountId] = debt.direction === 'i_owe' ? [cashAccountId, accountId] : [accountId, cashAccountId];
      createTransaction(tx, { type: 'transfer', amount: left, date, note: null, fromAccountId, toAccountId });
    }
  });
}

const paymentInput = z.object({
  amount: positiveAmount,
  date: dateField,
  accountId: idField('Choose an account').optional(),
  /** Treat this as the full bill, even if the amount differs from what was expected. */
  settle: z.boolean().optional(),
});

export function payItem(db: Db, itemId: number, input: z.input<typeof paymentInput>): void {
  const data = check(paymentInput, input);
  const item = requireItem(db, itemId);
  if (item.status === 'skipped') throw new AppError(`${item.name} was skipped. Undo that first.`);
  if (item.status === 'paid') throw new AppError(`${item.name} is already paid`);
  if (item.debtAccountId) {
    const usual = item.fromAccountId === item.debtAccountId ? item.toAccountId : item.fromAccountId;
    payDebtAmount(db, item.debtAccountId, {
      amount: data.amount,
      date: data.date,
      cashAccountId: data.accountId ?? usual!,
      firstItemId: item.id,
    });
    return;
  }
  db.transaction((tx) => {
    postPayment(tx, item, data.amount, data.date, data.accountId);
    if (data.settle) {
      tx.update(scheduledItems).set({ expectedAmount: item.paid + data.amount }).where(eq(scheduledItems.id, itemId)).run();
    }
  });
}

export function skipItem(db: Db, itemId: number): void {
  const item = requireItem(db, itemId);
  if (item.debtAccountId) throw new AppError("You can't skip a loan or installment payment, because the money is still owed");
  if (item.paid > 0) throw new AppError(`${item.name} already has a payment. Delete the payment first.`);
  db.update(scheduledItems).set({ skippedAt: new Date().toISOString() }).where(eq(scheduledItems.id, itemId)).run();
}

export function unskipItem(db: Db, itemId: number): void {
  db.update(scheduledItems).set({ skippedAt: null }).where(eq(scheduledItems.id, itemId)).run();
}

// ------------------------------------------------------------------- rules

const ruleBase = {
  name: nameField,
  amount: positiveAmount,
  frequency: z.enum(FREQUENCIES),
  interval: z.number().int().min(1, 'Repeat every 1 or more').max(365, 'Repeat every 365 or fewer'),
  anchorDate: dateField,
  endDate: dateField.nullable(),
  maxOccurrences: z.number().int().min(1, 'Enter at least 1 payment').max(600, 'Enter 600 payments or fewer').nullable(),
  autoPost: z.boolean(),
};
const accountField = idField('Choose an account');

const ruleInput = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('expense'), fromAccountId: accountField, categoryId: idField('Choose a category'), ...ruleBase }),
    z.object({ type: z.literal('income'), toAccountId: accountField, categoryId: idField('Choose a category'), ...ruleBase }),
    z.object({ type: z.literal('transfer'), fromAccountId: accountField, toAccountId: accountField, ...ruleBase }),
  ])
  .refine((r) => !r.endDate || r.endDate >= r.anchorDate, { message: 'The end date must be after the first due date', path: ['endDate'] });

export type RuleInput = z.input<typeof ruleInput>;

function toRuleRow(db: Db, input: RuleInput) {
  const data = check(ruleInput, input);
  const fromAccountId = data.type === 'income' ? null : data.fromAccountId;
  const toAccountId = data.type === 'expense' ? null : data.toAccountId;
  const categoryId = data.type === 'transfer' ? null : data.categoryId;
  for (const id of [fromAccountId, toAccountId]) {
    if (id !== null && !getAccount(db, id)) throw new AppError('Choose an account');
  }
  if (fromAccountId !== null && fromAccountId === toAccountId) throw new AppError('Choose two different accounts', 'toAccountId');
  if (data.type !== 'transfer') {
    const category = db.select().from(categories).where(eq(categories.id, categoryId!)).get();
    if (category?.kind !== data.type) throw new AppError(`Choose an ${data.type} category`, 'categoryId');
  }
  const { name, amount, frequency, interval, anchorDate, endDate, maxOccurrences, autoPost } = data;
  return { name, amount, fromAccountId, toAccountId, categoryId, frequency, interval, anchorDate, endDate, maxOccurrences, autoPost };
}

export function createRule(db: Db, input: RuleInput, today: DateString): RecurringRule {
  const row = toRuleRow(db, input);
  return db.transaction((tx) => {
    const rule = tx.insert(recurringRules).values(row).returning().get();
    generate(tx, rule, addDays(today, HORIZON_DAYS));
    return rule;
  });
}

export function getRule(db: Db, id: number): RecurringRule | undefined {
  return db.select().from(recurringRules).where(eq(recurringRules.id, id)).get();
}

/** Removes items from `from` onwards that have no payment and weren't skipped. */
function clearUpcoming(db: Db, ruleId: number, from: DateString) {
  const untouched = listItems(db, from, { ruleId, from }).filter((i) => i.paid === 0 && !i.skippedAt);
  if (untouched.length === 0) return;
  db.delete(scheduledItems)
    .where(inArray(scheduledItems.id, untouched.map((i) => i.id)))
    .run();
}

/** Applies to today's and later unpaid items. Paid, skipped and overdue ones keep their details. */
export function updateRule(db: Db, id: number, input: RuleInput, today: DateString): void {
  const row = toRuleRow(db, input);
  db.transaction((tx) => {
    clearUpcoming(tx, id, today);
    const rule = tx.update(recurringRules).set(row).where(eq(recurringRules.id, id)).returning().get();
    if (!rule) throw new AppError('That bill no longer exists');
    generate(tx, rule, addDays(today, HORIZON_DAYS));
  });
}

export function pauseRule(db: Db, id: number, today: DateString): void {
  db.transaction((tx) => {
    clearUpcoming(tx, id, today);
    tx.update(recurringRules).set({ pausedAt: today }).where(eq(recurringRules.id, id)).run();
  });
}

export function resumeRule(db: Db, id: number, today: DateString): void {
  db.transaction((tx) => {
    const rule = getRule(tx, id);
    if (!rule?.pausedAt) return;
    const active = { ...rule, pausedAt: null };
    tx.update(recurringRules).set({ pausedAt: null }).where(eq(recurringRules.id, id)).run();
    // Dates that passed during the pause are stored as skipped, so they never come back as overdue.
    const missed = occurrences(rule, { after: addDays(rule.pausedAt, -1), until: addDays(today, -1) });
    const room = rule.maxOccurrences === null ? missed.length : rule.maxOccurrences - listItems(tx, today, { ruleId: id }).length;
    missed.slice(0, Math.max(0, room)).forEach((dueDate) =>
      tx.insert(scheduledItems)
        .values({ ruleId: id, dueDate, expectedAmount: rule.amount, skippedAt: today })
        .onConflictDoNothing()
        .run(),
    );
    generate(tx, active, addDays(today, HORIZON_DAYS));
  });
}

export function endRule(db: Db, id: number, today: DateString): void {
  db.transaction((tx) => {
    clearUpcoming(tx, id, today);
    tx.update(recurringRules).set({ endDate: addDays(today, -1), pausedAt: null }).where(eq(recurringRules.id, id)).run();
  });
}

/** Bills still running. Loans and installments are listed under debts instead. */
export function listRules(db: Db, today: DateString) {
  const open = listItems(db, today, { openOnly: true });
  return db
    .select({ rule: recurringRules, categoryIcon: categories.icon, categoryColor: categories.color, categoryName: categories.name, debtId: debts.accountId })
    .from(recurringRules)
    .leftJoin(categories, eq(categories.id, recurringRules.categoryId))
    .leftJoin(debts, eq(debts.ruleId, recurringRules.id))
    .all()
    .filter((r) => r.debtId === null)
    .map(({ rule, debtId: _, ...category }) => ({
      ...rule,
      ...category,
      type: typeOf(rule),
      nextDue: open.find((i) => i.ruleId === rule.id)?.dueDate ?? null,
    }))
    .filter((r) => r.nextDue !== null || (r.maxOccurrences === null && (!r.endDate || r.endDate >= today)))
    .sort((a, b) => (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999') || a.name.localeCompare(b.name));
}

export type RuleRow = ReturnType<typeof listRules>[number];

const UNITS: Record<Exclude<Frequency, 'semimonthly'>, [string, string]> = {
  daily: ['day', 'Daily'],
  weekly: ['week', 'Weekly'],
  monthly: ['month', 'Monthly'],
  yearly: ['year', 'Yearly'],
};

export function describeFrequency(frequency: Frequency, interval: number): string {
  if (frequency === 'semimonthly') return 'Twice a month';
  const [unit, single] = UNITS[frequency];
  return interval === 1 ? single : `Every ${interval} ${unit}s`;
}

export const daysUntil = (item: Pick<ScheduledRow, 'dueDate'>, today: DateString) => daysBetween(today, item.dueDate);

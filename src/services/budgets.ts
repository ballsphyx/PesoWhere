import { and, asc, eq, gte, lte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';

import { accounts, budgetLines, budgets, categories, transactions, type Budget } from '@/db/schema';
import type { Db } from '@/db/types';
import { addDays, addMonths, dateParts, daysBetween, endOfMonth, type DateString } from '@/lib/dates';
import { AppError, centavos, check, dateField, nameField } from '@/lib/validation';

import { isSpendable, listAccounts } from './ledger';
import { listItems, syncSchedule } from './recurring';

const planned = centavos.min(0, 'Enter an amount of zero or more');

const budgetInput = z
  .object({
    name: nameField,
    startDate: dateField,
    endDate: dateField,
    expectedIncome: planned,
    lines: z.array(z.object({ categoryId: z.number().optional(), accountId: z.number().optional(), plannedAmount: planned })),
  })
  .refine((b) => b.endDate >= b.startDate, { message: 'The budget must end on or after its first day', path: ['endDate'] });

export type BudgetInput = z.input<typeof budgetInput>;
export type BudgetLineInput = BudgetInput['lines'][number];

export const listBudgets = (db: Db): Budget[] => db.select().from(budgets).orderBy(asc(budgets.startDate)).all();

export function findBudget(db: Db, date: DateString): Budget | undefined {
  return db.select().from(budgets).where(and(lte(budgets.startDate, date), gte(budgets.endDate, date))).get();
}

function requireBudget(db: Db, id: number): Budget {
  const budget = db.select().from(budgets).where(eq(budgets.id, id)).get();
  if (!budget) throw new AppError('That budget no longer exists');
  return budget;
}

function assertLines(db: Db, lines: BudgetLineInput[]) {
  const keys = new Set<string>();
  for (const line of lines) {
    const key = line.categoryId ? `c${line.categoryId}` : `a${line.accountId}`;
    if (keys.has(key)) throw new AppError('Each category or account can appear only once', 'lines');
    keys.add(key);
    if (line.categoryId) {
      const category = db.select().from(categories).where(eq(categories.id, line.categoryId)).get();
      if (category?.kind !== 'expense') throw new AppError('Budget lines can use only expense categories', 'lines');
    } else {
      const account = line.accountId ? db.select().from(accounts).where(eq(accounts.id, line.accountId)).get() : undefined;
      if (account?.type !== 'savings' && account?.type !== 'payable') {
        throw new AppError('Budget lines can use only savings and debts', 'lines');
      }
    }
  }
}

/** Creates a budget, or replaces the one with the given id. */
export function saveBudget(db: Db, input: BudgetInput, id?: number): number {
  const { lines, ...row } = check(budgetInput, input);
  assertLines(db, lines);
  const clash = db
    .select()
    .from(budgets)
    .where(and(lte(budgets.startDate, row.endDate), gte(budgets.endDate, row.startDate), ne(budgets.id, id ?? -1)))
    .get();
  if (clash) throw new AppError(`These dates overlap with ${clash.name}`, 'startDate');

  return db.transaction((tx) => {
    let budgetId = id;
    if (budgetId === undefined) {
      budgetId = tx.insert(budgets).values(row).returning().get().id;
    } else {
      requireBudget(tx, budgetId);
      tx.update(budgets).set(row).where(eq(budgets.id, budgetId)).run();
      tx.delete(budgetLines).where(eq(budgetLines.budgetId, budgetId)).run();
    }
    if (lines.length > 0) {
      const id = budgetId;
      tx.insert(budgetLines).values(lines.map((line) => ({ ...line, budgetId: id }))).run();
    }
    return budgetId;
  });
}

export function deleteBudget(db: Db, id: number): void {
  db.delete(budgets).where(eq(budgets.id, id)).run();
}

export function getBudgetInput(db: Db, id: number): BudgetInput {
  const { name, startDate, endDate, expectedIncome } = requireBudget(db, id);
  const lines = db.select().from(budgetLines).where(eq(budgetLines.budgetId, id)).orderBy(asc(budgetLines.id)).all();
  return {
    name, startDate, endDate, expectedIncome,
    lines: lines.map((l) => ({ ...(l.categoryId ? { categoryId: l.categoryId } : { accountId: l.accountId! }), plannedAmount: l.plannedAmount })),
  };
}

// ---------------------------------------------------------------- progress

/** What happened in a date range, from a budget's point of view. */
function activity(db: Db, from: DateString, to: DateString) {
  const rows = db
    .select({
      amount: transactions.amount,
      fromId: transactions.fromAccountId,
      toId: transactions.toAccountId,
      categoryId: transactions.categoryId,
      fromType: sql<string | null>`(select type from accounts where id = ${transactions.fromAccountId})`,
      toType: sql<string | null>`(select type from accounts where id = ${transactions.toAccountId})`,
    })
    .from(transactions)
    .where(and(gte(transactions.date, from), lte(transactions.date, to)))
    .all();

  const byCategory = new Map<number, number>();
  const byAccount = new Map<number, number>();
  const add = (map: Map<number, number>, key: number, amount: number) => map.set(key, (map.get(key) ?? 0) + amount);
  let outflow = 0;

  for (const t of rows) {
    if (t.fromId && !t.toId) {
      add(byCategory, t.categoryId!, t.amount);
      // Charged to a debt: it counts as money out when that debt is repaid.
      if (t.fromType !== 'payable') outflow += t.amount;
    }
    if (!t.fromId || !t.toId) continue;
    if (t.toType === 'payable') {
      add(byAccount, t.toId, t.amount);
      outflow += t.amount;
    }
    // Savings and money lent are net: taking it back cancels putting it in.
    for (const [id, type, amount] of [[t.toId, t.toType, t.amount], [t.fromId, t.fromType, -t.amount]] as const) {
      if (type === 'savings' || type === 'receivable') {
        add(byAccount, id, amount);
        outflow += amount;
      }
    }
  }
  return { byCategory, byAccount, outflow };
}

export function budgetSummary(db: Db, id: number) {
  const budget = requireBudget(db, id);
  const { byCategory, byAccount, outflow } = activity(db, budget.startDate, budget.endDate);
  const lines = db
    .select({
      id: budgetLines.id,
      categoryId: budgetLines.categoryId,
      accountId: budgetLines.accountId,
      planned: budgetLines.plannedAmount,
      categoryName: categories.name,
      icon: categories.icon,
      color: categories.color,
      accountName: accounts.name,
      accountType: accounts.type,
    })
    .from(budgetLines)
    .leftJoin(categories, eq(categories.id, budgetLines.categoryId))
    .leftJoin(accounts, eq(accounts.id, budgetLines.accountId))
    .where(eq(budgetLines.budgetId, id))
    .orderBy(asc(budgetLines.id))
    .all()
    .map(({ categoryName, accountName, ...line }) => {
      const actual = (line.categoryId ? byCategory.get(line.categoryId) : byAccount.get(line.accountId!)) ?? 0;
      return { ...line, name: categoryName ?? accountName ?? '', actual, remaining: line.planned - actual };
    });

  const inPlan = new Set(lines.map((l) => l.categoryId));
  const unplanned = [...byCategory].filter(([categoryId]) => !inPlan.has(categoryId)).reduce((sum, [, amount]) => sum + amount, 0);
  const plannedTotal = lines.reduce((sum, l) => sum + l.planned, 0);
  const available = budget.expectedIncome || plannedTotal;
  return { ...budget, lines, planned: plannedTotal, unplanned, spent: outflow, available, leftover: available - outflow };
}

export type BudgetSummary = ReturnType<typeof budgetSummary>;
export type BudgetLineRow = BudgetSummary['lines'][number];

/** How much of a budget's time has passed, 0 to 1. Today still counts as time left. */
export function timePassed({ startDate, endDate }: Pick<Budget, 'startDate' | 'endDate'>, today: DateString): number | undefined {
  if (today < startDate || today > endDate) return undefined;
  return daysBetween(startDate, today) / (daysBetween(startDate, endDate) + 1);
}

// ---------------------------------------------------------------- planning

/** The period that naturally follows: half months and whole months keep their shape; others keep their length. */
export function nextRange(startDate: DateString, endDate: DateString) {
  const start = addDays(endDate, 1);
  const first = dateParts(startDate);
  const last = dateParts(endDate);
  const sameMonth = first.year === last.year && first.month === last.month;
  if (sameMonth && first.day === 1 && last.day === 15) return { startDate: start, endDate: endOfMonth(start) };
  if (sameMonth && first.day === 16 && endDate === endOfMonth(endDate)) return { startDate: start, endDate: addDays(start, 14) };
  if (addMonths(startDate, 1) === start) return { startDate: start, endDate: addDays(addMonths(startDate, 2), -1) };
  return { startDate: start, endDate: addDays(start, daysBetween(startDate, endDate)) };
}

/** Lines for the bills, installments and loan payments due in a range. */
export function suggestLines(db: Db, today: DateString, startDate: DateString, endDate: DateString): BudgetLineInput[] {
  // Make sure open-ended bills exist that far ahead.
  if (endDate > today) syncSchedule(db, today, endDate);
  const lines = new Map<string, BudgetLineInput>();
  for (const item of listItems(db, today, { from: startDate, to: endDate })) {
    if (item.status === 'skipped') continue;
    let key: string;
    let target: Pick<BudgetLineInput, 'categoryId' | 'accountId'>;
    if (item.type === 'expense' && item.categoryId) {
      key = `c${item.categoryId}`;
      target = { categoryId: item.categoryId };
    } else if (item.toAccountId && (item.toAccountType === 'payable' || item.toAccountType === 'savings')) {
      key = `a${item.toAccountId}`;
      target = { accountId: item.toAccountId };
    } else continue;
    const line = lines.get(key) ?? { ...target, plannedAmount: 0 };
    line.plannedAmount += item.expectedAmount;
    lines.set(key, line);
  }
  // Categories first, then debts and savings, in a stable order.
  return [...lines.values()].sort((a, b) => Number(!a.categoryId) - Number(!b.categoryId));
}

/** A starting point for the next budget. Nothing is saved, and leftover money is not carried over. */
export function draftNextBudget(db: Db, id: number, today: DateString): BudgetInput {
  const current = getBudgetInput(db, id);
  const range = nextRange(current.startDate, current.endDate);
  const due = suggestLines(db, today, range.startDate, range.endDate);
  const debtIds = new Set(listAccounts(db, { types: ['payable'] }).map((a) => a.id));
  const archived = new Set(db.select().from(categories).all().filter((c) => c.archivedAt).map((c) => c.id));
  // Debt payments come from the schedule, so finished ones drop out.
  const lines = current.lines.filter((l) => (l.accountId ? !debtIds.has(l.accountId) : !archived.has(l.categoryId!)));
  const has = (line: BudgetLineInput) => lines.some((l) => l.categoryId === line.categoryId && l.accountId === line.accountId);
  return { ...current, ...range, name: '', lines: [...lines, ...due.filter((line) => !has(line))] };
}

// ----------------------------------------------------------- safe to spend

/**
 * Everyday money minus everything already spoken for before the period ends:
 * unpaid bills and debt payments, credit card balances, and savings still planned.
 */
export function safeToSpend(db: Db, today: DateString) {
  const budget = findBudget(db, today);
  const periodEnd = budget?.endDate ?? endOfMonth(today);
  const all = listAccounts(db);
  const everyday = all.filter((a) => isSpendable(a.type)).reduce((sum, a) => sum + a.balance, 0);
  const cards = all.filter((a) => a.type === 'credit_card').reduce((sum, a) => sum + Math.max(0, -a.balance), 0);

  const due = listItems(db, today, { to: periodEnd, openOnly: true }).filter(
    (item) =>
      item.fromAccountType !== null &&
      isSpendable(item.fromAccountType) &&
      !(item.toAccountType && (isSpendable(item.toAccountType) || item.toAccountType === 'credit_card')),
  );
  const bills = due.reduce((sum, item) => sum + item.remaining, 0);

  const plannedTransfers = budget
    ? budgetSummary(db, budget.id)
        .lines.filter((line) => line.accountId)
        .reduce((sum, line) => {
          const scheduled = due
            .filter((item) => item.toAccountId === line.accountId && item.dueDate >= budget.startDate)
            .reduce((total, item) => total + item.remaining, 0);
          return sum + Math.max(0, line.remaining - scheduled);
        }, 0)
    : 0;

  const amount = everyday - bills - cards - plannedTransfers;
  const daysLeft = daysBetween(today, periodEnd) + 1;
  return { amount, perDay: Math.max(0, Math.floor(amount / daysLeft)), daysLeft, periodEnd, everyday, bills, cards, plannedTransfers, budget };
}

export type SafeToSpend = ReturnType<typeof safeToSpend>;

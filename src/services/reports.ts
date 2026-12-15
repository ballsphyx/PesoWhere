import { listAccounts, listTransactions } from './ledger';

import type { Db } from '@/db/types';
import { addMonths, endOfMonth, startOfMonth, type DateString } from '@/lib/dates';

export function spendingByCategory(db: Db, from: DateString, to: DateString) {
  const totals = new Map<number, { categoryId: number; name: string; icon: string; color: string; total: number }>();
  for (const t of listTransactions(db, { type: 'expense', from, to })) {
    const row = totals.get(t.categoryId!) ?? {
      categoryId: t.categoryId!, name: t.categoryName ?? 'Other', icon: t.categoryIcon ?? 'other', color: t.categoryColor ?? 'green', total: 0,
    };
    row.total += t.amount;
    totals.set(row.categoryId, row);
  }
  const rows = [...totals.values()].sort((a, b) => b.total - a.total);
  const sum = rows.reduce((s, r) => s + r.total, 0);
  return rows.map((r) => ({ ...r, share: r.total / sum }));
}

const monthsBack = (today: DateString, count: number) =>
  Array.from({ length: count }, (_, i) => addMonths(startOfMonth(today), i - count + 1));

export function monthlyFlow(db: Db, today: DateString, months: number) {
  const starts = monthsBack(today, months);
  const rows = listTransactions(db, { from: starts[0], to: endOfMonth(today) });
  return starts.map((month) => {
    const inMonth = rows.filter((t) => startOfMonth(t.date) === month);
    const total = (type: string) => inMonth.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
    return { month, income: total('income'), expense: total('expense') };
  });
}

/** Net worth at each month end since the first account was added, with today as the last point. */
export function netWorthHistory(db: Db, today: DateString, months: number) {
  const accounts = [...listAccounts(db), ...listAccounts(db, { archived: true })];
  if (accounts.length === 0) return [];
  const first = accounts.map((a) => a.openedOn).sort()[0];
  const rows = listTransactions(db);
  const starts = monthsBack(today, months).filter((month) => endOfMonth(month) >= first);
  return starts.map((month) => {
    const end = endOfMonth(month);
    const date = end > today ? today : end;
    const opening = accounts.filter((a) => a.openedOn <= date).reduce((s, a) => s + a.openingBalance, 0);
    const flow = rows
      .filter((t) => t.date <= date)
      .reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);
    return { date, value: opening + flow };
  });
}

function csvCell(value: string): string {
  // A leading = + - or @ would run as a formula when opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function exportCsv(db: Db): string {
  const header = ['Date', 'Type', 'Amount', 'From', 'To', 'Category', 'Note'];
  const rows = listTransactions(db)
    .reverse()
    .map((t) => [
      t.date,
      t.type,
      `${Math.floor(t.amount / 100)}.${String(t.amount % 100).padStart(2, '0')}`,
      t.fromAccountName ?? '',
      t.toAccountName ?? '',
      t.categoryName ?? '',
      t.note ?? '',
    ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

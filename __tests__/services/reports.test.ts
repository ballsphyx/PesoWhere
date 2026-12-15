import { createLoan } from '@/services/debts';
import { createAccount, createTransaction, netWorth } from '@/services/ledger';
import { exportCsv, monthlyFlow, netWorthHistory, spendingByCategory } from '@/services/reports';

import { createSeededDb, createTestDb } from '../helpers/db';

const setup = () => {
  const s = createSeededDb();
  const { db, cash, bank, food, bills, salary } = s;
  const spend = (amount: number, date: string, categoryId = food.id, note: string | null = null) =>
    createTransaction(db, { type: 'expense', amount, date, categoryId, fromAccountId: cash.id, note });
  spend(30000, '2026-12-01');
  spend(10000, '2026-12-31', bills.id);
  spend(5000, '2026-11-30');
  createTransaction(db, { type: 'income', amount: 100000, date: '2026-11-15', toAccountId: bank.id, categoryId: salary.id, note: null });
  createTransaction(db, { type: 'transfer', amount: 7777, date: '2026-12-02', fromAccountId: bank.id, toAccountId: cash.id, note: null });
  return { ...s, spend };
};

describe('spending by category', () => {
  it('totals each category, largest first, ignoring transfers and income', () => {
    const { db } = setup();
    const rows = spendingByCategory(db, '2026-12-01', '2026-12-31');
    expect(rows.map((r) => [r.name, r.total, r.share])).toEqual([['Food', 30000, 0.75], ['Bills', 10000, 0.25]]);
  });

  it('is empty for a range without spending', () => {
    expect(spendingByCategory(setup().db, '2020-01-01', '2020-12-31')).toEqual([]);
  });
});

describe('monthly income and spending', () => {
  it('covers every month, including empty ones, and excludes borrowing', () => {
    const { db, cash } = setup();
    createLoan(db, { direction: 'i_owe', counterparty: 'Ana', principal: 999, interest: 0, date: '2026-12-03', cashAccountId: cash.id, schedule: null }, '2026-12-03');
    expect(monthlyFlow(db, '2026-12-15', 3)).toEqual([
      { month: '2026-10-01', income: 0, expense: 0 },
      { month: '2026-11-01', income: 100000, expense: 5000 },
      { month: '2026-12-01', income: 0, expense: 40000 },
    ]);
  });
});

describe('net worth history', () => {
  it('rebuilds past month ends and finishes at today', () => {
    const { db } = setup();
    const points = netWorthHistory(db, '2026-12-15', 3);
    expect(points).toEqual([
      { date: '2026-10-31', value: 2500000 },
      { date: '2026-11-30', value: 2595000 },
      { date: '2026-12-15', value: 2565000 },
    ]);
  });

  it('starts in the month the first account was added, not at a made-up zero', () => {
    const { db } = createTestDb();
    expect(netWorthHistory(db, '2026-12-15', 6)).toEqual([]);
    createAccount(db, { name: 'Cash', type: 'cash', openingBalance: 5000, openedOn: '2026-11-20' });
    expect(netWorthHistory(db, '2026-12-15', 6).map((p) => p.date)).toEqual(['2026-11-30', '2026-12-15']);
    expect(netWorthHistory(db, '2026-11-20', 6)).toEqual([{ date: '2026-11-20', value: 5000 }]);
  });

  it('ignores accounts before they were opened', () => {
    const { db } = setup();
    createAccount(db, { name: 'New', type: 'bank', openingBalance: 1000, openedOn: '2026-12-10' });
    const points = netWorthHistory(db, '2026-12-31', 2);
    expect(points[0].value).toBe(2595000);
    expect(points[1].value).toBe(netWorth(db));
  });
});

describe('CSV export', () => {
  it('writes one row per transaction, oldest first', () => {
    const lines = exportCsv(setup().db).trim().split('\r\n');
    expect(lines[0]).toBe('Date,Type,Amount,From,To,Category,Note');
    expect(lines).toHaveLength(6);
    expect(lines[1]).toBe('2026-11-15,income,1000.00,,BPI,Salary,');
    expect(lines[4]).toBe('2026-12-02,transfer,77.77,BPI,Cash,,');
  });

  it('escapes quotes, commas and line breaks, and disarms spreadsheet formulas', () => {
    const { db, spend } = setup();
    spend(1, '2027-01-01', undefined, 'Rice, "jasmine"\n5kg');
    spend(1, '2027-01-02', undefined, '=HYPERLINK("x")');
    const csv = exportCsv(db);
    expect(csv).toContain('"Rice, ""jasmine""\n5kg"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

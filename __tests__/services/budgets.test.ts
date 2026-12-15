import { budgetSummary, deleteBudget, draftNextBudget, findBudget, listBudgets, nextRange, safeToSpend, saveBudget, suggestLines, timePassed } from '@/services/budgets';
import { createInstallment, createLoan, payDebt } from '@/services/debts';
import { createAccount, createTransaction } from '@/services/ledger';
import { createRule, listItems, payItem, skipItem } from '@/services/recurring';

import { createSeededDb } from '../helpers/db';

const TODAY = '2026-12-16';

const setup = () => {
  const s = createSeededDb();
  const { db, cash, bank, food, bills } = s;
  const spend = (amount: number, date = TODAY, categoryId = food.id, fromAccountId = cash.id) =>
    createTransaction(db, { type: 'expense', amount, date, categoryId, fromAccountId, note: null });
  const save = (over: object = {}, id?: number) =>
    saveBudget(db, { name: 'Late December', startDate: '2026-12-16', endDate: '2026-12-31', expectedIncome: 1500000, lines: [{ categoryId: food.id, plannedAmount: 600000 }], ...over }, id);
  const internet = (over: object = {}) =>
    createRule(db, { type: 'expense', name: 'Internet', amount: 169900, fromAccountId: bank.id, categoryId: bills.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false, ...over }, TODAY);
  return { ...s, spend, save, internet };
};

describe('saving budgets', () => {
  it('finds the budget for a date, including its first and last day', () => {
    const { db, save } = setup();
    const id = save();
    expect(findBudget(db, '2026-12-16')?.id).toBe(id);
    expect(findBudget(db, '2026-12-31')?.id).toBe(id);
    expect(findBudget(db, '2026-12-15')).toBeUndefined();
    expect(findBudget(db, '2027-01-01')).toBeUndefined();
  });

  it('allows gaps but rejects overlaps, even by one day', () => {
    const { db, save } = setup();
    save();
    expect(() => save({ startDate: '2026-12-31', endDate: '2027-01-15' })).toThrow('overlap');
    expect(() => save({ startDate: '2026-12-20', endDate: '2026-12-21' })).toThrow('overlap');
    expect(() => save({ startDate: '2026-12-01', endDate: '2027-01-31' })).toThrow('overlap');
    save({ startDate: '2027-01-05', endDate: '2027-01-15' });
    expect(listBudgets(db)).toHaveLength(2);
  });

  it('can change its own dates without overlapping itself', () => {
    const { db, save, food } = setup();
    const id = save();
    save({ endDate: '2027-01-02', lines: [{ categoryId: food.id, plannedAmount: 1 }] }, id);
    expect(listBudgets(db)).toHaveLength(1);
    expect(budgetSummary(db, id).lines).toHaveLength(1);
    expect(budgetSummary(db, id).planned).toBe(1);
  });

  it('rejects bad dates, amounts and lines, and saves nothing', () => {
    const { db, save, food, salary, cash } = setup();
    expect(() => save({ endDate: '2026-12-01' })).toThrow('end on or after');
    expect(() => save({ startDate: 'soon' })).toThrow('valid date');
    expect(() => save({ name: '' })).toThrow('Enter a name');
    expect(() => save({ lines: [{ categoryId: food.id, plannedAmount: -1 }] })).toThrow();
    expect(() => save({ lines: [{ categoryId: food.id, plannedAmount: 1 }, { categoryId: food.id, plannedAmount: 2 }] })).toThrow('only once');
    expect(() => save({ lines: [{ categoryId: salary.id, plannedAmount: 1 }] })).toThrow('expense categories');
    expect(() => save({ lines: [{ accountId: cash.id, plannedAmount: 1 }] })).toThrow('savings and debts');
    expect(listBudgets(db)).toHaveLength(0);
  });

  it('deleting a budget leaves transactions alone', () => {
    const { db, save, spend } = setup();
    const id = save();
    spend(100);
    deleteBudget(db, id);
    expect(listBudgets(db)).toHaveLength(0);
    expect(() => budgetSummary(db, id)).toThrow('no longer exists');
  });
});

describe('budget progress', () => {
  it('counts only spending inside the range, updating with late entries', () => {
    const { db, save, spend } = setup();
    const id = save();
    spend(10000, '2026-12-15');
    spend(20000, '2026-12-16');
    spend(30000, '2026-12-31');
    spend(40000, '2027-01-01');
    expect(budgetSummary(db, id).lines[0]).toMatchObject({ name: 'Food', planned: 600000, actual: 50000, remaining: 550000 });
  });

  it('reports overspending and spending outside the plan', () => {
    const { db, save, spend, bills } = setup();
    const id = save();
    spend(650000, TODAY, undefined, undefined);
    spend(5000, TODAY, bills.id);
    const summary = budgetSummary(db, id);
    expect(summary.lines[0].remaining).toBe(-50000);
    expect(summary.unplanned).toBe(5000);
    expect(summary.leftover).toBe(1500000 - 655000);
  });

  it('tracks savings net of withdrawals, and debt payments', () => {
    const { db, save, savings, bank } = setup();
    const debt = createInstallment(db, { name: 'Phone', counterparty: '', paymentAmount: 110000, totalPayments: 12, paymentsMade: 0, nextDueDate: '2026-12-20', frequency: 'monthly', payFromAccountId: bank.id }, TODAY);
    const id = save({ lines: [{ accountId: savings.id, plannedAmount: 300000 }, { accountId: debt, plannedAmount: 110000 }] });
    createTransaction(db, { type: 'transfer', amount: 200000, fromAccountId: bank.id, toAccountId: savings.id, date: TODAY, note: null });
    createTransaction(db, { type: 'transfer', amount: 50000, fromAccountId: savings.id, toAccountId: bank.id, date: TODAY, note: null });
    payItem(db, listItems(db, TODAY)[0].id, { amount: 110000, date: TODAY });
    const summary = budgetSummary(db, id);
    expect(summary.lines.map((l) => [l.name, l.actual])).toEqual([['Emergency', 150000], ['Phone', 110000]]);
    expect(summary.leftover).toBe(1500000 - 150000 - 110000);
  });

  it('does not count moving money between everyday accounts, or borrowed cash, as spending', () => {
    const { db, save, cash, bank } = setup();
    const id = save();
    createTransaction(db, { type: 'transfer', amount: 200000, fromAccountId: bank.id, toAccountId: cash.id, date: TODAY, note: null });
    createLoan(db, { direction: 'i_owe', counterparty: 'Ana', principal: 100000, interest: 0, date: TODAY, cashAccountId: cash.id, schedule: null }, TODAY);
    expect(budgetSummary(db, id).leftover).toBe(1500000);
  });

  it('counts a credit card purchase once, not again when the card is paid', () => {
    const { db, save, spend, bank, food } = setup();
    const card = createAccount(db, { name: 'Visa', type: 'credit_card', openingBalance: 0, openedOn: '2026-01-01' });
    const id = save();
    spend(70000, TODAY, food.id, card.id);
    createTransaction(db, { type: 'transfer', amount: 70000, fromAccountId: bank.id, toAccountId: card.id, date: TODAY, note: null });
    expect(budgetSummary(db, id).leftover).toBe(1500000 - 70000);
  });

  it('compares against the plan when no income was entered', () => {
    const { db, save, spend } = setup();
    const id = save({ expectedIncome: 0 });
    spend(100000);
    expect(budgetSummary(db, id).leftover).toBe(500000);
  });
});

describe('time passed in a budget', () => {
  const budget = { startDate: '2026-12-16', endDate: '2026-12-25' };
  it.each([
    ['2026-12-16', 0],
    ['2026-12-21', 0.5],
    ['2026-12-25', 0.9],
  ])('on %s, %d of it has passed, leaving today to spend in', (day, expected) => {
    expect(timePassed(budget, day)).toBeCloseTo(expected);
  });
  it('has no position before the start or after the end', () => {
    expect(timePassed(budget, '2026-12-15')).toBeUndefined();
    expect(timePassed(budget, '2026-12-26')).toBeUndefined();
  });
});

describe('planning the next budget', () => {
  it.each([
    ['2026-12-01', '2026-12-15', '2026-12-16', '2026-12-31'],
    ['2026-12-16', '2026-12-31', '2027-01-01', '2027-01-15'],
    ['2027-01-01', '2027-01-31', '2027-02-01', '2027-02-28'],
    ['2026-12-10', '2026-12-16', '2026-12-17', '2026-12-23'],
    ['2026-11-26', '2026-12-25', '2026-12-26', '2027-01-25'],
  ])('after %s to %s comes %s to %s', (start, end, nextStart, nextEnd) => {
    expect(nextRange(start, end)).toEqual({ startDate: nextStart, endDate: nextEnd });
  });

  it('prefills bills and installments due in the range, even far ahead', () => {
    const { db, internet, bank, bills } = setup();
    internet();
    const debt = createInstallment(db, { name: 'Phone', counterparty: '', paymentAmount: 110000, totalPayments: 12, paymentsMade: 0, nextDueDate: '2026-12-20', frequency: 'monthly', payFromAccountId: bank.id }, TODAY);
    const expected = [{ categoryId: bills.id, plannedAmount: 169900 }, { accountId: debt, plannedAmount: 110000 }];
    expect(suggestLines(db, TODAY, '2026-12-16', '2026-12-31')).toEqual(expected);
    expect(suggestLines(db, TODAY, '2027-06-16', '2027-06-30')).toEqual(expected);
    expect(suggestLines(db, TODAY, '2026-12-21', '2026-12-31')).toEqual([]);
  });

  it('leaves out skipped bills and money coming in', () => {
    const { db, internet, bank, salary } = setup();
    internet();
    skipItem(db, listItems(db, TODAY)[0].id);
    createRule(db, { type: 'income', name: 'Payday', amount: 1, toAccountId: bank.id, categoryId: salary.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-30', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
    expect(suggestLines(db, TODAY, '2026-12-16', '2026-12-31')).toEqual([]);
  });

  it('drafts the next budget from this one, without leftover money', () => {
    const { db, save, spend, food } = setup();
    const id = save();
    spend(100);
    const draft = draftNextBudget(db, id, TODAY);
    expect(draft).toMatchObject({ startDate: '2027-01-01', endDate: '2027-01-15', expectedIncome: 1500000, lines: [{ categoryId: food.id, plannedAmount: 600000 }] });
    expect(listBudgets(db)).toHaveLength(1);
  });

  it('replaces finished debt payments with what is actually due', () => {
    const { db, save, bank, food } = setup();
    const debt = createInstallment(db, { name: 'Phone', counterparty: '', paymentAmount: 110000, totalPayments: 1, paymentsMade: 0, nextDueDate: '2026-12-20', frequency: 'monthly', payFromAccountId: bank.id }, TODAY);
    const id = save({ lines: [{ categoryId: food.id, plannedAmount: 5 }, { accountId: debt, plannedAmount: 110000 }] });
    expect(draftNextBudget(db, id, TODAY).lines).toEqual([{ categoryId: food.id, plannedAmount: 5 }]);
  });
});

describe('safe to spend', () => {
  const everyday = 500000 + 2000000;

  it('is everyday money divided over the days left, counting today', () => {
    const { db, save } = setup();
    save();
    expect(safeToSpend(db, TODAY)).toMatchObject({ amount: everyday, daysLeft: 16, perDay: Math.floor(everyday / 16), periodEnd: '2026-12-31' });
    expect(safeToSpend(db, '2026-12-31').daysLeft).toBe(1);
  });

  it('uses the end of the month when there is no budget', () => {
    expect(safeToSpend(setup().db, '2026-12-10')).toMatchObject({ periodEnd: '2026-12-31', daysLeft: 22 });
  });

  it('holds back unpaid bills in the period, including overdue and partly paid ones', () => {
    const { db, save, internet } = setup();
    save();
    internet({ anchorDate: '2026-11-20' });
    expect(safeToSpend(db, TODAY)).toMatchObject({ bills: 2 * 169900, amount: everyday - 2 * 169900 });
    payItem(db, listItems(db, TODAY)[0].id, { amount: 100000, date: TODAY });
    expect(safeToSpend(db, TODAY).amount).toBe(everyday - 2 * 169900);
  });

  it('does not change when a bill it already held back is paid', () => {
    const { db, internet } = setup();
    internet();
    const before = safeToSpend(db, TODAY).amount;
    payItem(db, listItems(db, TODAY)[0].id, { amount: 169900, date: TODAY });
    expect(safeToSpend(db, TODAY).amount).toBe(before);
  });

  it('holds back planned savings, and counts a scheduled debt payment only once', () => {
    const { db, save, savings, bank } = setup();
    const debt = createInstallment(db, { name: 'Phone', counterparty: '', paymentAmount: 110000, totalPayments: 12, paymentsMade: 0, nextDueDate: '2026-12-20', frequency: 'monthly', payFromAccountId: bank.id }, TODAY);
    save({ lines: [{ accountId: savings.id, plannedAmount: 300000 }, { accountId: debt, plannedAmount: 150000 }] });
    // 300000 savings + 110000 scheduled + 40000 extra planned for the debt
    expect(safeToSpend(db, TODAY).amount).toBe(everyday - 450000);
    createTransaction(db, { type: 'transfer', amount: 300000, fromAccountId: bank.id, toAccountId: savings.id, date: TODAY, note: null });
    expect(safeToSpend(db, TODAY).amount).toBe(everyday - 450000);
  });

  it('holds back what is owed on credit cards, without counting a planned card payment twice', () => {
    const { db, food, spend, bank, internet } = setup();
    const card = createAccount(db, { name: 'Visa', type: 'credit_card', openingBalance: 0, openedOn: '2026-01-01' });
    spend(70000, TODAY, food.id, card.id);
    expect(safeToSpend(db, TODAY)).toMatchObject({ cards: 70000, amount: everyday - 70000 });
    createRule(db, { type: 'transfer', name: 'Pay Visa', amount: 70000, fromAccountId: bank.id, toAccountId: card.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
    internet({ fromAccountId: card.id });
    expect(safeToSpend(db, TODAY).amount).toBe(everyday - 70000);
  });

  it('does not count expected income or money owed to me', () => {
    const { db, bank, salary, cash } = setup();
    createRule(db, { type: 'income', name: 'Payday', amount: 999, toAccountId: bank.id, categoryId: salary.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-30', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
    const loan = createLoan(db, { direction: 'owed_to_me', counterparty: 'Ben', principal: 100000, interest: 0, date: TODAY, cashAccountId: cash.id, schedule: { payments: 1, frequency: 'monthly', firstDueDate: '2026-12-20' } }, TODAY);
    expect(safeToSpend(db, TODAY).amount).toBe(everyday - 100000);
    payDebt(db, loan, { amount: 100000, date: TODAY, cashAccountId: cash.id });
    expect(safeToSpend(db, TODAY).amount).toBe(everyday);
  });

  it('goes negative honestly, but never suggests a negative daily amount', () => {
    const { db, save, savings } = setup();
    save({ lines: [{ accountId: savings.id, plannedAmount: 9000000 }] });
    expect(safeToSpend(db, TODAY)).toMatchObject({ amount: everyday - 9000000, perDay: 0 });
  });
});

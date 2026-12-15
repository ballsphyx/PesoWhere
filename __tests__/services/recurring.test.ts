import {
  createRule,
  endRule,
  listItems,
  listRules,
  occurrences,
  pauseRule,
  payItem,
  resumeRule,
  skipItem,
  syncSchedule,
  unskipItem,
  updateRule,
} from '@/services/recurring';
import { archiveAccount, archiveCategory, createAccount, deleteTransaction, getAccount, listTransactions } from '@/services/ledger';

import { createSeededDb } from '../helpers/db';

const TODAY = '2026-12-15';

describe('occurrences', () => {
  const rule = (over: object) => ({ frequency: 'monthly' as const, interval: 1, anchorDate: '2026-01-31', endDate: null, ...over });

  it('keeps month-end bills at month end without drifting to the 28th', () => {
    expect(occurrences(rule({}), { until: '2026-05-31' })).toEqual([
      '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31',
    ]);
  });

  it('handles weekly, daily and yearly with intervals', () => {
    expect(occurrences(rule({ frequency: 'weekly', interval: 2, anchorDate: '2026-12-01' }), { until: '2026-12-31' })).toEqual(['2026-12-01', '2026-12-15', '2026-12-29']);
    expect(occurrences(rule({ frequency: 'daily', interval: 10, anchorDate: '2026-12-25' }), { until: '2027-01-05' })).toEqual(['2026-12-25', '2027-01-04']);
    expect(occurrences(rule({ frequency: 'yearly', anchorDate: '2028-02-29' }), { until: '2030-03-01' })).toEqual(['2028-02-29', '2029-02-28', '2030-02-28']);
  });

  it('handles twice-a-month paydays', () => {
    expect(occurrences(rule({ frequency: 'semimonthly', anchorDate: '2026-01-15' }), { until: '2026-03-15' })).toEqual([
      '2026-01-15', '2026-01-30', '2026-02-15', '2026-02-28', '2026-03-15',
    ]);
    expect(occurrences(rule({ frequency: 'semimonthly', anchorDate: '2026-01-31' }), { until: '2026-02-28' })).toEqual(['2026-01-31', '2026-02-15', '2026-02-28']);
    expect(occurrences(rule({ frequency: 'semimonthly', anchorDate: '2026-01-20' }), { until: '2026-02-28' })).toEqual(['2026-01-20', '2026-02-05', '2026-02-20']);
  });

  it('stops at the end date, the limit, and returns nothing before the anchor', () => {
    expect(occurrences(rule({ endDate: '2026-03-01' }), { until: '2026-12-31' })).toHaveLength(2);
    expect(occurrences(rule({}), { until: null, max: 12 })).toHaveLength(12);
    expect(occurrences(rule({}), { until: '2026-01-30' })).toEqual([]);
    expect(occurrences(rule({}), { after: '2026-02-28', until: '2026-03-31' })).toEqual(['2026-03-31']);
  });

  it('refuses to run forever', () => {
    expect(() => occurrences(rule({}), { until: null })).toThrow();
  });
});

const setup = (over: object = {}) => {
  const s = createSeededDb();
  const rule = createRule(
    s.db,
    {
      type: 'expense', name: 'Internet', amount: 169900, fromAccountId: s.bank.id, categoryId: s.bills.id,
      frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false, ...over,
    },
    TODAY,
  );
  const items = () => listItems(s.db, TODAY, { ruleId: rule.id });
  return { ...s, rule, items };
};
const dates = (items: { dueDate: string }[]) => items.map((i) => i.dueDate);

describe('schedule generation', () => {
  it('creates upcoming items once, however often the app opens', () => {
    const { db, items } = setup();
    expect(dates(items())).toEqual(['2026-12-20', '2027-01-20']);
    syncSchedule(db, TODAY);
    syncSchedule(db, TODAY);
    expect(items()).toHaveLength(2);
  });

  it('catches up after a long absence, showing missed items as overdue', () => {
    const { db, rule } = setup();
    syncSchedule(db, '2027-03-21');
    const items = listItems(db, '2027-03-21', { ruleId: rule.id });
    expect(items.map((i) => i.status)).toEqual(['overdue', 'overdue', 'overdue', 'overdue', 'pending', 'pending']);
  });

  it('creates every payment up front when the count is known', () => {
    const { items } = setup({ maxOccurrences: 12 });
    expect(items()).toHaveLength(12);
  });

  it('rejects invalid bills', () => {
    expect(() => setup({ amount: 0 })).toThrow('more than zero');
    expect(() => setup({ name: '' })).toThrow('Enter a name');
    expect(() => setup({ interval: 0 })).toThrow();
    expect(() => setup({ maxOccurrences: 0 })).toThrow();
    expect(() => setup({ endDate: '2026-12-01' })).toThrow('after the first due date');
    expect(() => setup({ categoryId: 999 })).toThrow('expense category');
  });
});

describe('paying items', () => {
  it('records the payment and marks the item paid', () => {
    const { db, bank, items } = setup();
    payItem(db, items()[0].id, { amount: 169900, date: '2026-12-18' });
    expect(items()[0]).toMatchObject({ status: 'paid', paid: 169900, remaining: 0 });
    expect(getAccount(db, bank.id)?.balance).toBe(2000000 - 169900);
    expect(listTransactions(db)[0]).toMatchObject({ categoryName: 'Bills', date: '2026-12-18', scheduledName: 'Internet' });
  });

  it('supports partial payments', () => {
    const { db, items } = setup();
    payItem(db, items()[0].id, { amount: 100000, date: TODAY });
    expect(items()[0]).toMatchObject({ status: 'partial', remaining: 69900 });
    payItem(db, items()[0].id, { amount: 69900, date: TODAY });
    expect(items()[0].status).toBe('paid');
  });

  it('can settle a bill that came in lower or higher than expected', () => {
    const { db, items } = setup();
    payItem(db, items()[0].id, { amount: 150000, date: TODAY, settle: true });
    expect(items()[0]).toMatchObject({ status: 'paid', expectedAmount: 150000 });
    payItem(db, items()[1].id, { amount: 180000, date: TODAY });
    expect(items()[1]).toMatchObject({ status: 'paid', remaining: 0 });
  });

  it('can be paid from a different account', () => {
    const { db, cash, items } = setup();
    payItem(db, items()[0].id, { amount: 169900, date: TODAY, accountId: cash.id });
    expect(getAccount(db, cash.id)?.balance).toBe(500000 - 169900);
  });

  it('refuses to pay twice, pay nothing, or pay a skipped or missing item', () => {
    const { db, items } = setup();
    const [first, second] = items();
    expect(() => payItem(db, first.id, { amount: 0, date: TODAY })).toThrow('more than zero');
    payItem(db, first.id, { amount: 169900, date: TODAY });
    expect(() => payItem(db, first.id, { amount: 169900, date: TODAY })).toThrow('already paid');
    skipItem(db, second.id);
    expect(() => payItem(db, second.id, { amount: 1, date: TODAY })).toThrow('skipped');
    expect(() => payItem(db, 999, { amount: 1, date: TODAY })).toThrow('no longer exists');
    expect(listTransactions(db)).toHaveLength(1);
  });

  it('becomes unpaid again when its transaction is deleted', () => {
    const { db, items } = setup();
    payItem(db, items()[0].id, { amount: 169900, date: TODAY });
    deleteTransaction(db, listTransactions(db)[0].id);
    expect(items()[0].status).toBe('pending');
  });

  it('skips and unskips, but never skips something already paid', () => {
    const { db, items } = setup();
    skipItem(db, items()[0].id);
    expect(items()[0]).toMatchObject({ status: 'skipped', remaining: 0 });
    unskipItem(db, items()[0].id);
    expect(items()[0].status).toBe('pending');
    payItem(db, items()[0].id, { amount: 1, date: TODAY });
    expect(() => skipItem(db, items()[0].id)).toThrow('payment');
  });
});

describe('automatic bills', () => {
  it('posts on the due date, once', () => {
    const { db, rule } = setup({ autoPost: true });
    expect(listTransactions(db)).toHaveLength(0);
    expect(syncSchedule(db, '2026-12-20')).toBe(1);
    expect(syncSchedule(db, '2026-12-20')).toBe(0);
    expect(listTransactions(db)).toHaveLength(1);
    expect(listTransactions(db)[0].date).toBe('2026-12-20');
    expect(listItems(db, '2026-12-20', { ruleId: rule.id })[0].status).toBe('paid');
  });

  it('does not post again after the user deletes the transaction', () => {
    const { db } = setup({ autoPost: true });
    syncSchedule(db, '2026-12-20');
    deleteTransaction(db, listTransactions(db)[0].id);
    syncSchedule(db, '2026-12-21');
    expect(listTransactions(db)).toHaveLength(0);
  });
});

describe('archiving things a bill uses', () => {
  it('still posts when the category was archived, instead of crashing at launch', () => {
    const { db, bills } = setup({ autoPost: true });
    archiveCategory(db, bills.id);
    expect(syncSchedule(db, '2026-12-20')).toBe(1);
  });

  it('keeps an account that a running bill needs, and lets go once the bill ends', () => {
    const { db, bills } = createSeededDb();
    const wallet = createAccount(db, { name: 'Maya', type: 'ewallet', openingBalance: 0, openedOn: '2026-01-01' });
    const rule = createRule(
      db,
      { type: 'expense', name: 'Music', amount: 100, fromAccountId: wallet.id, categoryId: bills.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false },
      TODAY,
    );
    expect(() => archiveAccount(db, wallet.id)).toThrow('Music still uses Maya');
    endRule(db, rule.id, TODAY);
    expect(() => archiveAccount(db, wallet.id)).not.toThrow();
  });
});

describe('changing bills', () => {
  const change = (s: ReturnType<typeof setup>, over: object) =>
    updateRule(
      s.db, s.rule.id,
      {
        type: 'expense', name: 'Internet', amount: 169900, fromAccountId: s.bank.id, categoryId: s.bills.id,
        frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false, ...over,
      },
      TODAY,
    );

  it('applies a new price to unpaid items and leaves paid ones alone', () => {
    const s = setup();
    payItem(s.db, s.items()[0].id, { amount: 169900, date: TODAY });
    change(s, { amount: 199900 });
    expect(s.items().map((i) => i.expectedAmount)).toEqual([169900, 199900]);
  });

  it('moves unpaid items to a new due day', () => {
    const s = setup();
    change(s, { anchorDate: '2026-12-25' });
    expect(dates(s.items())).toEqual(['2026-12-25', '2027-01-25']);
  });

  it('keeps the total count right for bills with a fixed number of payments', () => {
    const s = setup({ maxOccurrences: 6 });
    payItem(s.db, s.items()[0].id, { amount: 169900, date: TODAY });
    change(s, { maxOccurrences: 6, anchorDate: '2026-12-28' });
    expect(s.items()).toHaveLength(6);
    expect(s.items()[0].status).toBe('paid');
  });

  it('pauses and resumes without a pile of missed bills', () => {
    const s = setup();
    pauseRule(s.db, s.rule.id, TODAY);
    expect(s.items()).toHaveLength(0);
    syncSchedule(s.db, '2027-03-01');
    expect(s.items()).toHaveLength(0);
    resumeRule(s.db, s.rule.id, '2027-03-01');
    const items = listItems(s.db, '2027-03-01', { ruleId: s.rule.id });
    expect(items.filter((i) => i.status === 'overdue')).toEqual([]);
    expect(dates(items.filter((i) => i.status === 'pending'))).toEqual(['2027-03-20', '2027-04-20']);
  });

  it('ends a bill: upcoming items go, history stays', () => {
    const s = setup();
    payItem(s.db, s.items()[0].id, { amount: 169900, date: TODAY });
    endRule(s.db, s.rule.id, TODAY);
    expect(s.items().map((i) => i.status)).toEqual(['paid']);
    expect(listRules(s.db, TODAY)).toEqual([]);
    expect(syncSchedule(s.db, '2027-06-01')).toBe(0);
    expect(s.items()).toHaveLength(1);
  });

  it('lists bills with their next unpaid date', () => {
    const s = setup();
    expect(listRules(s.db, TODAY)[0]).toMatchObject({ name: 'Internet', nextDue: '2026-12-20', type: 'expense' });
    payItem(s.db, s.items()[0].id, { amount: 169900, date: TODAY });
    expect(listRules(s.db, TODAY)[0].nextDue).toBe('2027-01-20');
  });
});

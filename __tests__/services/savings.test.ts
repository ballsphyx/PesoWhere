import { createTransaction, getAccount, listAccounts } from '@/services/ledger';
import { createGoal, deleteGoal, listGoals, updateGoal } from '@/services/savings';

import { createSeededDb } from '../helpers/db';

const TODAY = '2026-12-15';
const goal = (over: object = {}) => ({ name: 'Japan trip', targetAmount: 1000000, targetDate: null, accountId: null, startingBalance: 0, ...over });

describe('savings goals', () => {
  it('creates its own savings account and tracks progress', () => {
    const { db, bank } = createSeededDb();
    createGoal(db, goal({ startingBalance: 100000 }), TODAY);
    const [created] = listGoals(db, TODAY);
    expect(getAccount(db, created.accountId)?.type).toBe('savings');
    createTransaction(db, { type: 'transfer', amount: 150000, fromAccountId: bank.id, toAccountId: created.accountId, date: TODAY, note: null });
    expect(listGoals(db, TODAY)[0]).toMatchObject({ saved: 250000, remaining: 750000, progress: 0.25, reached: false });
  });

  it('can use an existing savings account', () => {
    const { db, savings } = createSeededDb();
    createGoal(db, goal({ accountId: savings.id }), TODAY);
    expect(listAccounts(db, { types: ['savings'] })).toHaveLength(1);
  });

  it('works out the monthly amount needed, rounding up', () => {
    const { db } = createSeededDb();
    createGoal(db, goal({ targetDate: '2027-03-15' }), TODAY);
    expect(listGoals(db, TODAY)[0].perMonth).toBe(333334);
    expect(listGoals(db, '2027-03-14')[0].perMonth).toBe(1000000);
    expect(listGoals(db, '2027-04-01')[0].perMonth).toBeNull();
  });

  it('caps progress at 100% when the target is passed', () => {
    const { db } = createSeededDb();
    createGoal(db, goal({ startingBalance: 2000000 }), TODAY);
    expect(listGoals(db, TODAY)[0]).toMatchObject({ progress: 1, remaining: 0, reached: true });
  });

  it('rejects bad goals and saves nothing', () => {
    const { db, cash, savings } = createSeededDb();
    expect(() => createGoal(db, goal({ targetAmount: 0 }), TODAY)).toThrow('more than zero');
    expect(() => createGoal(db, goal({ name: '' }), TODAY)).toThrow('Enter a name');
    expect(() => createGoal(db, goal({ targetDate: '2026-12-01' }), TODAY)).toThrow('future');
    expect(() => createGoal(db, goal({ accountId: cash.id }), TODAY)).toThrow('savings account');
    createGoal(db, goal({ accountId: savings.id }), TODAY);
    expect(() => createGoal(db, goal({ accountId: savings.id }), TODAY)).toThrow('already has a goal');
    expect(listGoals(db, TODAY)).toHaveLength(1);
  });

  it('can be edited, and removed without touching the money', () => {
    const { db } = createSeededDb();
    const id = createGoal(db, goal({ startingBalance: 100000 }), TODAY);
    updateGoal(db, id, { name: 'Korea trip', targetAmount: 500000, targetDate: null }, TODAY);
    const [edited] = listGoals(db, TODAY);
    expect(edited).toMatchObject({ name: 'Korea trip', progress: 0.2 });
    deleteGoal(db, id);
    expect(listGoals(db, TODAY)).toEqual([]);
    expect(getAccount(db, edited.accountId)?.balance).toBe(100000);
  });
});

import { addLateFee, createInstallment, createLoan, deleteDebt, getDebt, listDebts, payDebt } from '@/services/debts';
import { createCategory, getAccount, listAccounts, listTransactions, netWorth } from '@/services/ledger';
import { listItems, listRules, payItem, skipItem } from '@/services/recurring';

import { createSeededDb } from '../helpers/db';

const TODAY = '2026-12-15';

const phone = (accountId: number, over: object = {}) => ({
  name: 'Phone', counterparty: 'Home Credit', paymentAmount: 110000, totalPayments: 12, paymentsMade: 0,
  nextDueDate: '2026-12-20', frequency: 'monthly' as const, payFromAccountId: accountId, ...over,
});
const loan = (cashAccountId: number | null, over: object = {}) => ({
  direction: 'i_owe' as const, counterparty: 'Ana', principal: 1000000, interest: 0, date: '2026-12-01', cashAccountId, schedule: null, ...over,
});

describe('installments', () => {
  it('creates the debt and every due date without recording any spending', () => {
    const { db, bank } = createSeededDb();
    const id = createInstallment(db, phone(bank.id), TODAY);
    expect(getDebt(db, id, TODAY)).toMatchObject({
      outstanding: 1320000, totalPayable: 1320000, paid: 0, paymentsDone: 0, paymentsTotal: 12, nextDue: '2026-12-20', settled: false,
    });
    const items = listItems(db, TODAY);
    expect(items).toHaveLength(12);
    expect(items[11].dueDate).toBe('2027-11-20');
    expect(listTransactions(db)).toHaveLength(0);
  });

  it('reduces the debt as payments are made', () => {
    const { db, bank } = createSeededDb();
    const id = createInstallment(db, phone(bank.id), TODAY);
    const before = netWorth(db);
    payItem(db, listItems(db, TODAY)[0].id, { amount: 110000, date: TODAY });
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 1210000, paid: 110000, paymentsDone: 1, nextDue: '2027-01-20' });
    expect(getAccount(db, bank.id)?.balance).toBe(1890000);
    expect(netWorth(db)).toBe(before);
    expect(listTransactions(db)[0].type).toBe('transfer');
  });

  it('can be added when already underway', () => {
    const { db, bank } = createSeededDb();
    const id = createInstallment(db, phone(bank.id, { paymentsMade: 3 }), TODAY);
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 990000, totalPayable: 1320000, paid: 330000, paymentsDone: 3, paymentsTotal: 12 });
    expect(listItems(db, TODAY)).toHaveLength(9);
  });

  it('is settled after the last payment', () => {
    const { db, bank } = createSeededDb();
    const id = createInstallment(db, phone(bank.id, { totalPayments: 2 }), TODAY);
    listItems(db, TODAY).forEach((i) => payItem(db, i.id, { amount: 110000, date: TODAY }));
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 0, settled: true, nextDue: null, paymentsDone: 2 });
  });

  it('rejects impossible numbers and saves nothing', () => {
    const { db, bank } = createSeededDb();
    expect(() => createInstallment(db, phone(bank.id, { paymentAmount: 0 }), TODAY)).toThrow('more than zero');
    expect(() => createInstallment(db, phone(bank.id, { totalPayments: 0 }), TODAY)).toThrow();
    expect(() => createInstallment(db, phone(bank.id, { paymentsMade: 12 }), TODAY)).toThrow('fewer than the total');
    expect(() => createInstallment(db, phone(999), TODAY)).toThrow('Choose an account');
    expect(listDebts(db, TODAY)).toEqual([]);
    expect(listAccounts(db)).toHaveLength(3);
  });

  it('does not allow a payment to be skipped or exceed what is owed', () => {
    const { db, bank } = createSeededDb();
    createInstallment(db, phone(bank.id, { totalPayments: 1 }), TODAY);
    const [item] = listItems(db, TODAY);
    expect(() => skipItem(db, item.id)).toThrow('installment');
    expect(() => payItem(db, item.id, { amount: 110001, date: TODAY })).toThrow('only ₱1,100.00');
  });

  it('moves anything extra on to the next payment', () => {
    const { db, bank } = createSeededDb();
    const id = createInstallment(db, phone(bank.id, { totalPayments: 3 }), TODAY);
    payItem(db, listItems(db, TODAY)[0].id, { amount: 150000, date: TODAY });
    expect(listItems(db, TODAY).map((i) => i.remaining)).toEqual([0, 70000, 110000]);
    expect(getDebt(db, id, TODAY)?.outstanding).toBe(180000);
  });

  it('stays out of the recurring bills list', () => {
    const { db, bank } = createSeededDb();
    createInstallment(db, phone(bank.id), TODAY);
    expect(listRules(db, TODAY)).toEqual([]);
  });
});

describe('personal loans', () => {
  it('borrowing adds cash and an equal debt, and is not income', () => {
    const { db, cash } = createSeededDb();
    const before = netWorth(db);
    const id = createLoan(db, loan(cash.id), TODAY);
    expect(getAccount(db, cash.id)?.balance).toBe(1500000);
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 1000000, direction: 'i_owe', paid: 0 });
    expect(netWorth(db)).toBe(before);
    expect(listTransactions(db, { type: 'income' })).toHaveLength(0);
    expect(listTransactions(db)[0].note).toBeNull();
  });

  it('lending takes cash out and is owed back', () => {
    const { db, cash } = createSeededDb();
    const id = createLoan(db, loan(cash.id, { direction: 'owed_to_me', principal: 200000, counterparty: 'Ben' }), TODAY);
    expect(getAccount(db, cash.id)?.balance).toBe(300000);
    expect(getAccount(db, id)?.balance).toBe(200000);
    payDebt(db, id, { amount: 50000, date: TODAY, cashAccountId: cash.id });
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 150000, paid: 50000 });
    expect(getAccount(db, cash.id)?.balance).toBe(350000);
  });

  it('adds agreed interest to the amount owed', () => {
    const { db, cash } = createSeededDb();
    const id = createLoan(db, loan(cash.id, { interest: 100000 }), TODAY);
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 1100000, totalPayable: 1100000, paid: 0 });
    expect(getAccount(db, cash.id)?.balance).toBe(1500000);
  });

  it('can record an old loan without moving cash', () => {
    const { db } = createSeededDb();
    const id = createLoan(db, loan(null), TODAY);
    expect(getDebt(db, id, TODAY)?.outstanding).toBe(1000000);
    expect(listTransactions(db)).toHaveLength(0);
  });

  it('splits a schedule so payments add up to exactly what is owed', () => {
    const { db, cash } = createSeededDb();
    createLoan(db, loan(cash.id, { schedule: { payments: 3, frequency: 'monthly', firstDueDate: '2026-12-31' } }), TODAY);
    const items = listItems(db, TODAY);
    expect(items.map((i) => i.expectedAmount)).toEqual([333333, 333333, 333334]);
    expect(items.map((i) => i.dueDate)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  });

  it('applies a lump payment to the oldest scheduled payments first', () => {
    const { db, cash } = createSeededDb();
    const id = createLoan(db, loan(cash.id, { principal: 300000, schedule: { payments: 3, frequency: 'monthly', firstDueDate: '2026-12-31' } }), TODAY);
    payDebt(db, id, { amount: 150000, date: TODAY, cashAccountId: cash.id });
    expect(listItems(db, TODAY).map((i) => i.status)).toEqual(['paid', 'partial', 'pending']);
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 150000, paid: 150000 });
  });

  it('rejects overpaying and bad input', () => {
    const { db, cash } = createSeededDb();
    const id = createLoan(db, loan(cash.id), TODAY);
    expect(() => payDebt(db, id, { amount: 1000001, date: TODAY, cashAccountId: cash.id })).toThrow('only ₱10,000.00');
    expect(() => payDebt(db, id, { amount: 0, date: TODAY, cashAccountId: cash.id })).toThrow('more than zero');
    expect(() => payDebt(db, 999, { amount: 1, date: TODAY, cashAccountId: cash.id })).toThrow('no longer exists');
    expect(() => createLoan(db, loan(cash.id, { principal: 0 }), TODAY)).toThrow('more than zero');
    expect(() => createLoan(db, loan(cash.id, { counterparty: ' ' }), TODAY)).toThrow('Enter a name');
    expect(() => createLoan(db, loan(cash.id, { interest: -1 }), TODAY)).toThrow();
    expect(() => createLoan(db, loan(999), TODAY)).toThrow('Choose an account');
    expect(listDebts(db, TODAY)).toHaveLength(1);
  });

  it('allows two loans with the same person', () => {
    const { db, cash } = createSeededDb();
    createLoan(db, loan(cash.id), TODAY);
    createLoan(db, loan(cash.id), TODAY);
    expect(listDebts(db, TODAY)).toHaveLength(2);
  });
});

describe('late fees and removal', () => {
  it('a late fee is spending that raises the amount owed', () => {
    const { db, bank } = createSeededDb();
    const fees = createCategory(db, { name: 'Fees', kind: 'expense', icon: 'fees', color: 'red' });
    const id = createInstallment(db, phone(bank.id), TODAY);
    addLateFee(db, id, { amount: 5000, date: TODAY, categoryId: fees.id });
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 1325000, totalPayable: 1325000, paid: 0 });
    expect(listTransactions(db, { type: 'expense' })).toHaveLength(1);
  });

  it('only money I owe can have a late fee', () => {
    const { db, cash, bills } = createSeededDb();
    const id = createLoan(db, loan(cash.id, { direction: 'owed_to_me' }), TODAY);
    expect(() => addLateFee(db, id, { amount: 5000, date: TODAY, categoryId: bills.id })).toThrow('money you owe');
  });

  it('removes a debt entered by mistake and undoes its cash, but not one with payments', () => {
    const { db, cash, bank } = createSeededDb();
    const wrong = createLoan(db, loan(cash.id), TODAY);
    deleteDebt(db, wrong);
    expect(getAccount(db, cash.id)?.balance).toBe(500000);
    expect(getDebt(db, wrong, TODAY)).toBeUndefined();

    const id = createInstallment(db, phone(bank.id), TODAY);
    payItem(db, listItems(db, TODAY)[0].id, { amount: 110000, date: TODAY });
    expect(() => deleteDebt(db, id)).toThrow('payments');
    expect(getDebt(db, id, TODAY)).toBeDefined();
  });
});

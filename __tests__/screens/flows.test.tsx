import { fireEvent, screen } from '@testing-library/react-native';

import AccountScreen from '@/app/account';
import BudgetEditScreen from '@/app/budget-edit';
import DebtScreen from '@/app/debt/[id]';
import InstallmentScreen from '@/app/installment';
import LoanScreen from '@/app/loan';
import PayScreen from '@/app/pay/[id]';
import { budgetSummary, findBudget, listBudgets, saveBudget } from '@/services/budgets';
import { createInstallment, listDebts } from '@/services/debts';
import { getAccount, listAccounts } from '@/services/ledger';
import { createRule, listItems } from '@/services/recurring';

import { createSeededDb, createTestDb } from '../helpers/db';
import { renderWithDb, TODAY } from '../helpers/render';
import { resetRouter, router } from '../helpers/router';

jest.mock('expo-router', () => jest.requireActual('../helpers/router').routerMock);
beforeEach(() => resetRouter());

const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

describe('account form', () => {
  it('adds an account', async () => {
    const { db } = createTestDb();
    await renderWithDb(db, <AccountScreen />);
    await type('Name', 'GCash');
    await fireEvent.press(screen.getByRole('radio', { name: 'E-wallet' }));
    await type('Balance now', '1,250.75');
    await press('Add account');
    expect(listAccounts(db)).toMatchObject([{ name: 'GCash', type: 'ewallet', balance: 125075 }]);
  });

  it('records a credit card balance as money owed', async () => {
    const { db } = createTestDb();
    await renderWithDb(db, <AccountScreen />);
    await type('Name', 'Visa');
    await fireEvent.press(screen.getByRole('radio', { name: 'Credit card' }));
    await type('Amount owed now', '500');
    await press('Add account');
    expect(listAccounts(db)[0].balance).toBe(-50000);
  });

  it('asks for a name', async () => {
    const { db } = createTestDb();
    await renderWithDb(db, <AccountScreen />);
    await press('Add account');
    expect(screen.getByText('Enter a name')).toBeOnTheScreen();
    expect(listAccounts(db)).toHaveLength(0);
  });
});

describe('paying a bill', () => {
  const setup = async () => {
    const s = createSeededDb();
    createRule(s.db, { type: 'expense', name: 'Electricity', amount: 200000, fromAccountId: s.bank.id, categoryId: s.bills.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
    const item = () => listItems(s.db, TODAY)[0];
    resetRouter({ id: String(item().id) });
    await renderWithDb(s.db, <PayScreen />);
    return { ...s, item };
  };

  it('is prefilled, so paying takes one tap', async () => {
    const { item } = await setup();
    await press('Record payment');
    expect(item().status).toBe('paid');
    expect(router.back).toHaveBeenCalled();
  });

  it('treats a different amount as the full bill unless told otherwise', async () => {
    const { item } = await setup();
    await type('Amount', '1850');
    await press('Record payment');
    expect(item()).toMatchObject({ status: 'paid', expectedAmount: 185000 });
  });

  it('can record a partial payment', async () => {
    const { item } = await setup();
    await type('Amount', '500');
    await fireEvent(screen.getByRole('switch', { name: 'This is the full bill' }), 'valueChange', false);
    await press('Record payment');
    expect(item()).toMatchObject({ status: 'partial', remaining: 150000 });
  });

  it('can be skipped', async () => {
    const { item } = await setup();
    await press('Skip this one');
    expect(item().status).toBe('skipped');
  });
});

describe('debts', () => {
  it('adds an installment already underway', async () => {
    const { db } = createSeededDb();
    await renderWithDb(db, <InstallmentScreen />);
    await type('What is it for?', 'Phone');
    await type('Each payment', '1100');
    await type('Total payments', '12');
    await type('Already paid', '3');
    expect(screen.getByText(/9 payments left, ₱9,900/)).toBeOnTheScreen();
    await press('Add installment');
    expect(listDebts(db, TODAY)).toMatchObject([{ name: 'Phone', outstanding: 990000, paymentsDone: 3, paymentsTotal: 12 }]);
  });

  it('explains an installment that cannot be right', async () => {
    const { db } = createSeededDb();
    await renderWithDb(db, <InstallmentScreen />);
    await type('What is it for?', 'Phone');
    await type('Each payment', '1100');
    await type('Total payments', '3');
    await type('Already paid', '3');
    await press('Add installment');
    expect(screen.getByText('Payments already made must be fewer than the total')).toBeOnTheScreen();
    expect(listDebts(db, TODAY)).toHaveLength(0);
  });

  it('records money lent to someone', async () => {
    const { db, cash } = createSeededDb();
    await renderWithDb(db, <LoanScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'I lent' }));
    await type('Who to?', 'Ben');
    await type('Amount', '1000');
    await press('Add loan');
    expect(listDebts(db, TODAY)).toMatchObject([{ direction: 'owed_to_me', outstanding: 100000 }]);
    expect(getAccount(db, cash.id)?.balance).toBe(400000);
  });

  it('refuses to pay more than is owed', async () => {
    const { db, bank } = createSeededDb();
    const id = createInstallment(db, { name: 'Phone', counterparty: '', paymentAmount: 110000, totalPayments: 2, paymentsMade: 0, nextDueDate: '2026-12-20', frequency: 'monthly', payFromAccountId: bank.id }, TODAY);
    resetRouter({ id: String(id) });
    await renderWithDb(db, <DebtScreen />);
    await press('Make a payment');
    await type('Payment amount', '9999');
    await press('Record payment');
    expect(screen.getByText('You owe only ₱2,200.00')).toBeOnTheScreen();
    await type('Payment amount', '1100');
    await press('Record payment');
    expect(listDebts(db, TODAY)[0].outstanding).toBe(110000);
  });
});

describe('budget form', () => {
  it('creates a budget with the bills already filled in', async () => {
    const { db, bank, bills } = createSeededDb();
    createRule(db, { type: 'expense', name: 'Internet', amount: 169900, fromAccountId: bank.id, categoryId: bills.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
    await renderWithDb(db, <BudgetEditScreen />);
    expect(screen.getByLabelText('Bills planned amount')).toHaveProp('value', '1,699');
    await type('Expected income', '15000');
    await press('Add Food');
    await type('Food planned amount', '6000');
    await press('Create budget');
    const budget = findBudget(db, TODAY)!;
    expect(budgetSummary(db, budget.id)).toMatchObject({ expectedIncome: 1500000, planned: 769900 });
  });

  it('refuses dates that overlap another budget', async () => {
    const { db, food } = createSeededDb();
    saveBudget(db, { name: 'December', startDate: '2026-12-01', endDate: '2026-12-31', expectedIncome: 0, lines: [{ categoryId: food.id, plannedAmount: 1 }] });
    resetRouter({ start: '2026-12-20', end: '2027-01-05' });
    await renderWithDb(db, <BudgetEditScreen />);
    await press('Create budget');
    expect(screen.getByText('These dates overlap with December')).toBeOnTheScreen();
    expect(listBudgets(db)).toHaveLength(1);
  });
});

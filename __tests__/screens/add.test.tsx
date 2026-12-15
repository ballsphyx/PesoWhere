import { fireEvent, screen } from '@testing-library/react-native';

import AddScreen from '@/app/add';
import { createTransaction, getAccount, listTransactions } from '@/services/ledger';

import { createSeededDb, createTestDb } from '../helpers/db';
import { renderWithDb, TODAY } from '../helpers/render';
import { resetRouter, router } from '../helpers/router';

jest.mock('expo-router', () => jest.requireActual('../helpers/router').routerMock);
beforeEach(() => resetRouter());

describe('adding a transaction', () => {
  it('logs an expense with an amount, a category and Save', async () => {
    const { db, cash } = createSeededDb();
    await renderWithDb(db, <AddScreen />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '150.50');
    await fireEvent.press(screen.getByRole('radio', { name: 'Food' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(listTransactions(db)).toMatchObject([{ amount: 15050, categoryName: 'Food', fromAccountName: 'Cash', date: TODAY }]);
    expect(getAccount(db, cash.id)?.balance).toBe(500000 - 15050);
    expect(router.back).toHaveBeenCalled();
  });

  it.each([
    ['', 'Food', 'Enter a valid amount'],
    ['0', 'Food', 'Enter an amount of more than zero'],
    ['1.234', 'Food', 'Enter a valid amount'],
    ['100', null, 'Choose a category'],
  ])('explains the problem for amount "%s" and category %s, and saves nothing', async (amount, category, message) => {
    const { db } = createSeededDb();
    await renderWithDb(db, <AddScreen />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), amount);
    if (category) await fireEvent.press(screen.getByRole('radio', { name: category }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(listTransactions(db)).toHaveLength(0);
    expect(router.back).not.toHaveBeenCalled();
  });

  it('shows income categories after switching to income', async () => {
    const { db } = createSeededDb();
    await renderWithDb(db, <AddScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Income' }));
    expect(screen.getByRole('radio', { name: 'Salary' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: 'Food' })).toBeNull();
  });

  it('starts with the account used last', async () => {
    const { db, bank, food } = createSeededDb();
    createTransaction(db, { type: 'expense', amount: 1, fromAccountId: bank.id, categoryId: food.id, date: TODAY, note: null });
    await renderWithDb(db, <AddScreen />);
    expect(screen.getByRole('button', { name: 'Paid from, BPI' })).toBeOnTheScreen();
  });

  it('points to adding an account when there are none', async () => {
    const { db } = createTestDb();
    await renderWithDb(db, <AddScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add an account' }));
    expect(router.push).toHaveBeenCalledWith('/account');
  });
});

describe('editing a transaction', () => {
  const setup = async () => {
    const s = createSeededDb();
    const tx = createTransaction(s.db, { type: 'expense', amount: 15000, fromAccountId: s.cash.id, categoryId: s.food.id, date: TODAY, note: 'Lunch' });
    resetRouter({ id: String(tx.id) });
    await renderWithDb(s.db, <AddScreen />);
    return s;
  };

  it('changes the amount', async () => {
    const { db } = await setup();
    expect(screen.getByLabelText('Amount')).toHaveProp('value', '150');
    await fireEvent.changeText(screen.getByLabelText('Amount'), '200');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(listTransactions(db)[0]).toMatchObject({ amount: 20000, note: 'Lunch' });
  });

  it('deletes only after confirming', async () => {
    const { db } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete transaction' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep it' }));
    expect(listTransactions(db)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete transaction' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(listTransactions(db)).toHaveLength(0);
  });
});

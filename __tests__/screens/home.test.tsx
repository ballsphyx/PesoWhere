import { fireEvent, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/(tabs)/index';
import { saveBudget } from '@/services/budgets';
import { createTransaction } from '@/services/ledger';
import { createRule } from '@/services/recurring';

import { createSeededDb, createTestDb } from '../helpers/db';
import { renderWithDb, TODAY } from '../helpers/render';
import { resetRouter, router } from '../helpers/router';

jest.mock('expo-router', () => jest.requireActual('../helpers/router').routerMock);
beforeEach(() => resetRouter());

it('invites a new user to add an account', async () => {
  await renderWithDb(createTestDb().db, <HomeScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add an account' }));
  expect(router.push).toHaveBeenCalledWith('/account');
  expect(screen.queryByText('Safe to spend')).toBeNull();
});

it('shows safe to spend, what is due and the budget', async () => {
  const { db, bank, bills, food, cash } = createSeededDb();
  saveBudget(db, { name: 'Late December', startDate: '2026-12-16', endDate: '2026-12-31', expectedIncome: 0, lines: [{ categoryId: food.id, plannedAmount: 600000 }] });
  createRule(db, { type: 'expense', name: 'Internet', amount: 169900, fromAccountId: bank.id, categoryId: bills.id, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false }, TODAY);
  createTransaction(db, { type: 'expense', amount: 150000, fromAccountId: cash.id, categoryId: food.id, date: TODAY, note: null });
  await renderWithDb(db, <HomeScreen />);
  expect(screen.getByText('₱21,801')).toBeOnTheScreen(); // 25,000 - 1,500 - 1,699
  expect(screen.getByText('Dec 16–31')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /Internet.*₱1,699/ })).toBeOnTheScreen();
  expect(screen.getByRole('progressbar', { name: 'Food' })).toHaveAccessibilityValue({ now: 25 });
});

it('says so plainly when more is committed than available', async () => {
  const { db, savings } = createSeededDb();
  saveBudget(db, { name: 'B', startDate: '2026-12-16', endDate: '2026-12-31', expectedIncome: 0, lines: [{ accountId: savings.id, plannedAmount: 3000000 }] });
  await renderWithDb(db, <HomeScreen />);
  expect(screen.getByText('-₱5,000')).toBeOnTheScreen();
  expect(screen.getByText(/more than you have/)).toBeOnTheScreen();
});

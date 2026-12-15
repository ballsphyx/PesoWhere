import { fireEvent, screen } from '@testing-library/react-native';

import AddScreen from '@/app/add';
import BillScreen from '@/app/bill';
import BudgetEditScreen from '@/app/budget-edit';
import CategoryScreen from '@/app/category';
import DebtScreen from '@/app/debt/[id]';
import { budgetSummary, findBudget, getBudgetInput, listBudgets, saveBudget } from '@/services/budgets';
import { createInstallment, getDebt } from '@/services/debts';
import { archiveCategory, createAccount, createCategory, listCategories, listTransactions, seedDefaults } from '@/services/ledger';
import { createRule, listRules } from '@/services/recurring';

import { createSeededDb, createTestDb } from '../helpers/db';
import { renderWithDb, TODAY } from '../helpers/render';
import { resetRouter, router } from '../helpers/router';

jest.mock('expo-router', () => jest.requireActual('../helpers/router').routerMock);
// The calendar has its own tests; here only the new dates matter.
jest.mock('@/components/ui/calendar', () => {
  const { Pressable } = jest.requireActual('react-native');
  return {
    ...jest.requireActual('@/components/ui/calendar'),
    RangeField: ({ onChange }: { onChange: (start: string, end: string) => void }) => (
      <>
        <Pressable accessibilityRole="button" accessibilityLabel="Move to January" onPress={() => onChange('2027-01-01', '2027-01-15')} />
        <Pressable accessibilityRole="button" accessibilityLabel="Move to late December" onPress={() => onChange('2026-12-16', '2026-12-31')} />
      </>
    ),
  };
});
beforeEach(() => resetRouter());

const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const pick = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));
const planned = (name: string) => screen.queryByLabelText(`${name} planned amount`);
const names = (list: { name: string }[]) => list.map((c) => c.name);

/** A new install with one account and the starter categories. */
function createFreshDb() {
  const { db } = createTestDb();
  seedDefaults(db);
  const cash = createAccount(db, { name: 'Cash', type: 'cash', openingBalance: 500000, openedOn: '2026-01-01' });
  return { db, cash };
}

const internet = (bankId: number, categoryId: number) =>
  ({ type: 'expense', name: 'Internet', amount: 169900, fromAccountId: bankId, categoryId, frequency: 'monthly', interval: 1, anchorDate: '2026-12-20', endDate: null, maxOccurrences: null, autoPost: false }) as const;

describe('category form', () => {
  it('fills everything from a preset, which can still be changed', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <CategoryScreen />);
    await press('Groceries preset');
    expect(screen.getByLabelText('Category name')).toHaveProp('value', 'Groceries');
    expect(screen.getByRole('radio', { name: 'Groceries' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'green' })).toBeChecked();
    await type('Category name', 'Palengke');
    await pick('Rice');
    await press('Add category');
    expect(listCategories(db, 'expense').find((c) => c.name === 'Palengke')).toMatchObject({ icon: 'rice', color: 'green' });
    expect(router.back).toHaveBeenCalled();
  });

  it('offers only presets not in use', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <CategoryScreen />);
    expect(screen.queryByRole('button', { name: 'Food preset' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Bills preset' })).toBeOnTheScreen();
  });

  it('offers income presets for income', async () => {
    const { db } = createFreshDb();
    resetRouter({ kind: 'income' });
    await renderWithDb(db, <CategoryScreen />);
    expect(screen.queryByRole('button', { name: 'Bills preset' })).toBeNull();
    await press('Side income preset');
    await press('Add category');
    expect(names(listCategories(db, 'income'))).toEqual(['Salary', 'Side income']);
  });

  it('has no presets when editing, and keeps the saved details', async () => {
    const { db, food } = createSeededDb();
    resetRouter({ id: String(food.id) });
    await renderWithDb(db, <CategoryScreen />);
    expect(screen.queryByRole('button', { name: /preset$/ })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Meal' })).toBeChecked();
    await press('Save changes');
    expect(listCategories(db).find((c) => c.id === food.id)).toEqual(food);
  });
});

describe('budget categories', () => {
  it('starts a new budget with no spending rows, and adds the ones chosen', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BudgetEditScreen />);
    expect(planned('Food')).toBeNull();
    await press('Add Food');
    expect(planned('Food')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add Food' })).toBeNull();
    await type('Food planned amount', '6000');
    await press('Create budget');
    expect(budgetSummary(db, findBudget(db, TODAY)!.id).lines).toMatchObject([{ name: 'Food', planned: 600000 }]);
  });

  it('creates a category from a preset without losing anything typed', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BudgetEditScreen />);
    await type('Expected income', '15000');
    await press('Add Food');
    await type('Food planned amount', '6000');
    await press('New category');
    await press('Bills preset');
    await press('Add category');
    expect(screen.queryByRole('button', { name: 'Add category' })).toBeNull();
    expect(screen.getByLabelText('Expected income')).toHaveProp('value', '15000');
    expect(planned('Food')).toHaveProp('value', '6000');
    await type('Bills planned amount', '2000');
    await press('Create budget');
    expect(budgetSummary(db, findBudget(db, TODAY)!.id)).toMatchObject({
      expectedIncome: 1500000, lines: [{ name: 'Food', planned: 600000 }, { name: 'Bills', planned: 200000, icon: 'bills' }],
    });
  });

  it('creates a custom category with a chosen icon and colour', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BudgetEditScreen />);
    await press('New category');
    await type('Category name', 'Milk tea');
    await pick('Drinks');
    await pick('violet');
    await press('Add category');
    await type('Milk tea planned amount', '500');
    await press('Create budget');
    expect(budgetSummary(db, findBudget(db, TODAY)!.id).lines).toMatchObject([{ name: 'Milk tea', icon: 'drinks', color: 'violet', planned: 50000 }]);
  });

  it.each([['', 'Enter a name'], ['   ', 'Enter a name'], ['FOOD', 'You already have a category called FOOD']])('rejects a new category named "%s"', async (name, message) => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BudgetEditScreen />);
    await press('New category');
    await type('Category name', name);
    await press('Add category');
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add category' })).toBeOnTheScreen();
    expect(listCategories(db)).toHaveLength(4);
    await type('Category name', 'Milk tea');
    expect(screen.queryByText(message)).toBeNull();
  });

  it('creates nothing when the sheet is closed, and starts clean next time', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BudgetEditScreen />);
    await press('New category');
    await type('Category name', 'Nope');
    await press('Close');
    expect(listCategories(db)).toHaveLength(4);
    await press('New category');
    expect(screen.getByLabelText('Category name')).toHaveProp('value', '');
  });

  it.each(['', '0', '1.234', 'abc'])('refuses a chosen category with the amount "%s"', async (amount) => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BudgetEditScreen />);
    await press('Add Food');
    await type('Food planned amount', amount);
    await press('Create budget');
    expect(screen.getByText('Enter an amount for Food, or remove it')).toBeOnTheScreen();
    expect(listBudgets(db)).toHaveLength(0);
    await press('Remove Food');
    expect(screen.queryByText('Enter an amount for Food, or remove it')).toBeNull();
    await press('Create budget');
    expect(listBudgets(db)).toHaveLength(1);
  });

  it('refills bill amounts when the dates change, keeping what was chosen and not what was removed', async () => {
    const { db, bank, bills } = createSeededDb();
    const net = createCategory(db, { name: 'Net', kind: 'expense', icon: 'phone', color: 'blue' });
    createRule(db, internet(bank.id, bills.id), TODAY);
    createRule(db, { ...internet(bank.id, net.id), name: 'Fiber' }, TODAY);
    await renderWithDb(db, <BudgetEditScreen />);
    await press('Add Food');
    await press('Remove Net');
    await press('Move to January');
    // Both bills fall on the 20th, outside the new dates.
    expect(planned('Bills')).toBeNull();
    expect(planned('Food')).toHaveProp('value', '');
    await press('Move to late December');
    expect(planned('Bills')).toHaveProp('value', '1,699');
    expect(planned('Food')).toBeOnTheScreen();
    expect(planned('Net')).toBeNull();
    // Choosing it again brings back the amount due.
    await press('Add Net');
    expect(planned('Net')).toHaveProp('value', '1,699');
  });

  it('keeps the categories copied from the last budget when the dates change', async () => {
    const { db, food } = createSeededDb();
    const id = saveBudget(db, { name: 'Dec', startDate: '2026-12-01', endDate: '2026-12-15', expectedIncome: 0, lines: [{ categoryId: food.id, plannedAmount: 600000 }] });
    resetRouter({ after: String(id) });
    await renderWithDb(db, <BudgetEditScreen />);
    expect(planned('Food')).toHaveProp('value', '6,000');
    await press('Move to January');
    expect(planned('Food')).toHaveProp('value', '6,000');
  });

  it('edits a saved budget, including a category archived since', async () => {
    const { db, food, bills } = createSeededDb();
    const id = saveBudget(db, { name: 'Dec', startDate: '2026-12-01', endDate: '2026-12-31', expectedIncome: 0, lines: [{ categoryId: food.id, plannedAmount: 600000 }, { categoryId: bills.id, plannedAmount: 100000 }] });
    archiveCategory(db, bills.id);
    resetRouter({ id: String(id) });
    await renderWithDb(db, <BudgetEditScreen />);
    expect(planned('Bills')).toBeOnTheScreen();
    await press('Remove Food');
    await press('Save changes');
    expect(getBudgetInput(db, id).lines).toEqual([{ categoryId: bills.id, plannedAmount: 100000 }]);
  });

  it('still treats savings as optional', async () => {
    const { db, savings } = createSeededDb();
    await renderWithDb(db, <BudgetEditScreen />);
    expect(planned('Emergency')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Remove Emergency' })).toBeNull();
    await type('Emergency planned amount', '1000');
    await press('Create budget');
    expect(getBudgetInput(db, findBudget(db, TODAY)!.id).lines).toEqual([{ accountId: savings.id, plannedAmount: 100000 }]);
  });
});

describe('new categories from other forms', () => {
  it('records an expense in one made on the spot', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <AddScreen />);
    await type('Amount', '250');
    await type('Note', 'Palengke');
    await press('New category');
    await press('Groceries preset');
    await press('Add category');
    await press('Save expense');
    expect(listTransactions(db)).toMatchObject([{ amount: 25000, categoryName: 'Groceries', note: 'Palengke' }]);
  });

  it('makes an income category for income', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <AddScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Income' }));
    await type('Amount', '250');
    await press('New category');
    await press('Gifts preset');
    await press('Add category');
    await press('Save income');
    expect(listTransactions(db)).toMatchObject([{ type: 'income', categoryName: 'Gifts' }]);
    expect(names(listCategories(db, 'income'))).toContain('Gifts');
    expect(names(listCategories(db, 'expense'))).not.toContain('Gifts');
  });

  it('has no category for a transfer', async () => {
    const { db } = createSeededDb();
    await renderWithDb(db, <AddScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Transfer' }));
    expect(screen.queryByRole('button', { name: 'New category' })).toBeNull();
  });

  it('adds a recurring bill', async () => {
    const { db } = createFreshDb();
    await renderWithDb(db, <BillScreen />);
    await type('Amount', '2000');
    await type('Name', 'Meralco');
    await press('New category');
    await press('Bills preset');
    await press('Add category');
    expect(screen.getByLabelText('Name')).toHaveProp('value', 'Meralco');
    await press('Add recurring bill');
    const bills = listCategories(db, 'expense').find((c) => c.name === 'Bills')!;
    expect(listRules(db, TODAY)).toMatchObject([{ name: 'Meralco', amount: 200000, categoryId: bills.id }]);
  });

  const debt = (db: ReturnType<typeof createTestDb>['db'], cashId: number) => {
    const id = createInstallment(db, { name: 'Phone', counterparty: '', paymentAmount: 110000, totalPayments: 2, paymentsMade: 0, nextDueDate: '2026-12-20', frequency: 'monthly', payFromAccountId: cashId }, TODAY);
    resetRouter({ id: String(id) });
    return id;
  };

  it('adds a late fee when there is no fee category yet', async () => {
    const { db, cash } = createFreshDb();
    const id = debt(db, cash.id);
    await renderWithDb(db, <DebtScreen />);
    await press('Add a late fee');
    await type('Fee amount', '100');
    await press('Add fee');
    expect(screen.getByText('Choose a category')).toBeOnTheScreen();
    await press('New category');
    await press('Fees and interest preset');
    await press('Add category');
    expect(screen.getByLabelText('Fee amount')).toHaveProp('value', '100');
    await press('Add fee');
    expect(getDebt(db, id, TODAY)).toMatchObject({ outstanding: 230000 });
    expect(listTransactions(db)[0].categoryName).toBe('Fees and interest');
  });

  it('still preselects the fee category', async () => {
    const { db, cash } = createFreshDb();
    createCategory(db, { name: 'Fees', kind: 'expense', icon: 'fees', color: 'red' });
    const id = debt(db, cash.id);
    await renderWithDb(db, <DebtScreen />);
    await press('Add a late fee');
    expect(screen.getByRole('radio', { name: 'Fees' })).toBeChecked();
    await type('Fee amount', '100');
    await press('Add fee');
    expect(getDebt(db, id, TODAY)?.outstanding).toBe(230000);
  });
});

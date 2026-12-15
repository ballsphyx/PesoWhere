import { noteColor } from './theme';
import { accountIcons, categoryIcons, type Option } from './ui';

import type { AccountType, Category, Frequency } from '@/db/schema';
import { formatMoney } from '@/lib/money';
import type { AccountWithBalance } from '@/services/ledger';

export const accountTypeNames: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  ewallet: 'E-wallet',
  savings: 'Savings',
  credit_card: 'Credit card',
  payable: 'Money I owe',
  receivable: 'Money owed to me',
};

export const accountOptions = (accounts: AccountWithBalance[]): Option<number>[] =>
  accounts.map((a) => ({ value: a.id, label: a.name, detail: formatMoney(a.balance, { trim: true }), icon: accountIcons[a.type] }));

export const categoryOptions = (categories: Category[]): Option<number>[] =>
  categories.map((c) => ({ value: c.id, label: c.name, icon: categoryIcons[c.icon] ?? 'dots-horizontal', color: noteColor(c.color) }));

export const frequencyOptions: Option<Frequency>[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'semimonthly', label: 'Twice a month' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

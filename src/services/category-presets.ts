import type { Category } from '@/db/schema';

export type CategoryPreset = Pick<Category, 'kind' | 'name' | 'icon' | 'color'>;

const expense = (name: string, icon: string, color: string): CategoryPreset => ({ kind: 'expense', name, icon, color });
const income = (name: string, icon: string, color: string): CategoryPreset => ({ kind: 'income', name, icon, color });

/** What a new install starts with. */
export const DEFAULT_CATEGORIES: CategoryPreset[] = [
  expense('Transport', 'transport', 'blue'),
  expense('Food', 'food', 'orange'),
  expense('Entertainment', 'fun', 'red'),
  income('Salary', 'salary', 'green'),
];

/** Suggestions when creating a category, the most common first. */
export const CATEGORY_PRESETS: CategoryPreset[] = [
  ...DEFAULT_CATEGORIES,
  expense('Groceries', 'groceries', 'green'),
  expense('Bills', 'bills', 'yellow'),
  expense('Rent', 'home', 'violet'),
  expense('Load and internet', 'phone', 'blue'),
  expense('Health', 'health', 'red'),
  expense('Shopping', 'shopping', 'violet'),
  expense('Family', 'family', 'orange'),
  expense('Personal care', 'haircut', 'violet'),
  expense('School', 'school', 'blue'),
  expense('Pets', 'pet', 'orange'),
  expense('Travel', 'travel', 'blue'),
  expense('Gifts', 'gift', 'red'),
  expense('Subscriptions', 'tv', 'violet'),
  expense('Fees and interest', 'fees', 'yellow'),
  expense('Other', 'other', 'green'),
  income('Side income', 'work', 'blue'),
  income('Business', 'store', 'orange'),
  income('Gifts', 'gift', 'violet'),
  income('Interest', 'growth', 'green'),
  income('Other income', 'other', 'yellow'),
];

/** The starter list of the first version. Used only to remove the ones never used, so don't edit it. */
export const OLD_DEFAULT_CATEGORIES: CategoryPreset[] = [
  expense('Food', 'food', 'orange'),
  expense('Groceries', 'groceries', 'green'),
  expense('Transport', 'transport', 'blue'),
  expense('Bills', 'bills', 'yellow'),
  expense('Rent', 'home', 'violet'),
  expense('Load and internet', 'phone', 'blue'),
  expense('Health', 'health', 'red'),
  expense('Shopping', 'shopping', 'violet'),
  expense('Fun', 'fun', 'red'),
  expense('Family', 'family', 'orange'),
  expense('Fees and interest', 'fees', 'yellow'),
  expense('Other', 'other', 'green'),
  income('Salary', 'salary', 'green'),
  income('Side income', 'work', 'blue'),
  income('Gifts', 'gift', 'violet'),
  income('Other income', 'other', 'yellow'),
];

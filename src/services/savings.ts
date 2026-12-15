import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { savingsGoals } from '@/db/schema';
import type { Db } from '@/db/types';
import { addMonths, type DateString } from '@/lib/dates';
import { AppError, centavos, check, dateField, nameField, positiveAmount } from '@/lib/validation';

import { createAccount, getAccount } from './ledger';

const goalFields = z.object({ name: nameField, targetAmount: positiveAmount, targetDate: dateField.nullable() });
const goalInput = goalFields.extend({
  /** Null creates a savings account named after the goal. */
  accountId: z.number().nullable(),
  startingBalance: centavos.min(0, 'Enter an amount of zero or more'),
});

function assertFuture(targetDate: DateString | null, today: DateString) {
  if (targetDate && targetDate <= today) throw new AppError('Choose a target date in the future', 'targetDate');
}

export function createGoal(db: Db, input: z.input<typeof goalInput>, today: DateString): number {
  const { accountId, startingBalance, ...goal } = check(goalInput, input);
  assertFuture(goal.targetDate, today);
  return db.transaction((tx) => {
    let id = accountId;
    if (id === null) {
      id = createAccount(tx, { name: goal.name, type: 'savings', openingBalance: startingBalance, openedOn: today }).id;
    } else {
      const account = getAccount(tx, id);
      if (account?.type !== 'savings') throw new AppError('Choose a savings account', 'accountId');
      if (tx.select().from(savingsGoals).where(eq(savingsGoals.accountId, id)).get()) {
        throw new AppError(`${account.name} already has a goal`, 'accountId');
      }
    }
    return tx.insert(savingsGoals).values({ ...goal, accountId: id }).returning().get().id;
  });
}

export function updateGoal(db: Db, id: number, input: z.input<typeof goalFields>, today: DateString): void {
  const data = check(goalFields, input);
  const current = db.select().from(savingsGoals).where(eq(savingsGoals.id, id)).get();
  if (!current) throw new AppError('That goal no longer exists');
  if (data.targetDate !== current.targetDate) assertFuture(data.targetDate, today);
  db.update(savingsGoals).set(data).where(eq(savingsGoals.id, id)).run();
}

/** Removes the target only. The savings account and its money stay. */
export function deleteGoal(db: Db, id: number): void {
  db.delete(savingsGoals).where(eq(savingsGoals.id, id)).run();
}

/** Months to go, counting a part month as a whole one. */
function monthsUntil(target: DateString, today: DateString): number {
  let months = 1;
  while (addMonths(today, months) < target) months++;
  return months;
}

export function listGoals(db: Db, today: DateString) {
  return db
    .select()
    .from(savingsGoals)
    .orderBy(asc(savingsGoals.id))
    .all()
    .map((goal) => {
      const saved = getAccount(db, goal.accountId)?.balance ?? 0;
      const remaining = Math.max(0, goal.targetAmount - saved);
      const perMonth =
        goal.targetDate && goal.targetDate > today && remaining > 0 ? Math.ceil(remaining / monthsUntil(goal.targetDate, today)) : null;
      return { ...goal, saved, remaining, perMonth, progress: Math.min(1, Math.max(0, saved / goal.targetAmount)), reached: remaining === 0 };
    });
}

export type GoalRow = ReturnType<typeof listGoals>[number];

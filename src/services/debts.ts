import { eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { accounts, debts, FREQUENCIES, recurringRules, scheduledItems, transactions, type Debt } from '@/db/schema';
import type { Db } from '@/db/types';
import type { DateString } from '@/lib/dates';
import { splitEvenly } from '@/lib/money';
import { AppError, centavos, check, dateField, idField, nameField, positiveAmount } from '@/lib/validation';

import { createTransaction, getAccount } from './ledger';
import { createRule, debtOf, listItems, payDebtAmount } from './recurring';

const payments = z.number({ error: 'Enter the number of payments' }).int().min(1, 'Enter at least 1 payment').max(600, 'Enter 600 payments or fewer');

// ------------------------------------------------------------ installments

const installmentInput = z
  .object({
    name: nameField,
    counterparty: z.string().trim().max(60),
    paymentAmount: positiveAmount,
    totalPayments: payments,
    paymentsMade: z.number().int().min(0),
    nextDueDate: dateField,
    frequency: z.enum(FREQUENCIES),
    payFromAccountId: idField('Choose an account'),
  })
  .refine((d) => d.paymentsMade < d.totalPayments, {
    message: 'Payments already made must be fewer than the total',
    path: ['paymentsMade'],
  });

/** Returns the id of the new debt account. No spending is recorded; each payment counts when it's made. */
export function createInstallment(db: Db, input: z.input<typeof installmentInput>, today: DateString): number {
  const data = check(installmentInput, input);
  const remaining = data.totalPayments - data.paymentsMade;
  return db.transaction((tx) => {
    const account = tx
      .insert(accounts)
      .values({ name: data.name, type: 'payable', openingBalance: -data.paymentAmount * remaining, openedOn: today })
      .returning()
      .get();
    const rule = createRule(
      tx,
      {
        type: 'transfer', name: data.name, amount: data.paymentAmount, fromAccountId: data.payFromAccountId, toAccountId: account.id,
        frequency: data.frequency, interval: 1, anchorDate: data.nextDueDate, endDate: null, maxOccurrences: remaining, autoPost: false,
      },
      today,
    );
    tx.insert(debts)
      .values({
        accountId: account.id, kind: 'installment', direction: 'i_owe', counterparty: data.counterparty,
        totalPayable: data.paymentAmount * data.totalPayments, priorPayments: data.paymentsMade, startDate: today, ruleId: rule.id,
      })
      .run();
    return account.id;
  });
}

// ---------------------------------------------------------- personal loans

const loanInput = z.object({
  direction: z.enum(['i_owe', 'owed_to_me']),
  counterparty: nameField,
  principal: positiveAmount,
  interest: centavos.min(0, 'Interest can’t be negative'),
  date: dateField,
  /** Where the cash went to or came from. Null when the loan is older than the app's records. */
  cashAccountId: idField('Choose an account').nullable(),
  schedule: z
    .object({ payments, frequency: z.enum(FREQUENCIES), firstDueDate: dateField, accountId: idField('Choose an account').optional() })
    .nullable(),
});

export function createLoan(db: Db, input: z.input<typeof loanInput>, today: DateString): number {
  const data = check(loanInput, input);
  const iOwe = data.direction === 'i_owe';
  const total = data.principal + data.interest;
  const name = data.counterparty;
  const { schedule, cashAccountId } = data;
  const paymentAccountId = schedule?.accountId ?? cashAccountId;
  if (schedule && !paymentAccountId) throw new AppError('Choose an account', 'accountId');
  if (schedule && total < schedule.payments) throw new AppError('That’s more payments than centavos owed', 'payments');

  return db.transaction((tx) => {
    const opening = cashAccountId === null ? total : data.interest;
    const account = tx
      .insert(accounts)
      .values({ name, type: iOwe ? 'payable' : 'receivable', openingBalance: iOwe ? 0 - opening : opening, openedOn: data.date })
      .returning()
      .get();
    const direct = (cashId: number, toDebt: boolean) =>
      toDebt ? { fromAccountId: cashId, toAccountId: account.id } : { fromAccountId: account.id, toAccountId: cashId };

    if (cashAccountId !== null) {
      createTransaction(tx, { type: 'transfer', amount: data.principal, date: data.date, note: null, ...direct(cashAccountId, !iOwe) });
    }
    let ruleId: number | null = null;
    if (schedule) {
      const parts = splitEvenly(total, schedule.payments);
      const rule = createRule(
        tx,
        {
          type: 'transfer', name, amount: parts[0], ...direct(paymentAccountId!, iOwe), frequency: schedule.frequency, interval: 1,
          anchorDate: schedule.firstDueDate, endDate: null, maxOccurrences: schedule.payments, autoPost: false,
        },
        today,
      );
      const last = listItems(tx, today, { ruleId: rule.id }).at(-1)!;
      tx.update(scheduledItems).set({ expectedAmount: parts.at(-1)! }).where(eq(scheduledItems.id, last.id)).run();
      ruleId = rule.id;
    }
    tx.insert(debts)
      .values({ accountId: account.id, kind: 'personal_loan', direction: data.direction, counterparty: name, totalPayable: total, startDate: data.date, ruleId })
      .run();
    return account.id;
  });
}

// ----------------------------------------------------------------- reading

function describe(db: Db, debt: Debt, today: DateString) {
  const account = getAccount(db, debt.accountId)!;
  const iOwe = debt.direction === 'i_owe';
  // Everything that ever increased the debt: the opening amount, the cash handed over, and late fees.
  const added = db
    .select({ total: sql<number>`coalesce(sum(${transactions.amount}), 0)` })
    .from(transactions)
    .where(eq(iOwe ? transactions.fromAccountId : transactions.toAccountId, debt.accountId))
    .get()!.total;
  const opening = Math.abs(account.openingBalance);
  const paidBefore = debt.kind === 'installment' ? debt.totalPayable - opening : 0;
  const outstanding = iOwe ? Math.max(0, -account.balance) : Math.max(0, account.balance);
  const totalPayable = paidBefore + opening + added;
  const items = debt.ruleId ? listItems(db, today, { ruleId: debt.ruleId }) : [];
  return {
    ...debt,
    name: account.name,
    outstanding,
    totalPayable,
    paid: totalPayable - outstanding,
    paymentsDone: debt.priorPayments + items.filter((i) => i.status === 'paid').length,
    paymentsTotal: debt.ruleId ? debt.priorPayments + items.length : null,
    nextDue: outstanding > 0 ? (items.find((i) => i.remaining > 0)?.dueDate ?? null) : null,
    settled: outstanding === 0,
  };
}

export type DebtRow = ReturnType<typeof describe>;

export function getDebt(db: Db, accountId: number, today: DateString): DebtRow | undefined {
  const debt = debtOf(db, accountId);
  return debt && describe(db, debt, today);
}

/** Unsettled first, then by the next due date. */
export function listDebts(db: Db, today: DateString): DebtRow[] {
  return db
    .select()
    .from(debts)
    .all()
    .map((debt) => describe(db, debt, today))
    .sort((a, b) => Number(a.settled) - Number(b.settled) || (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999'));
}

// ---------------------------------------------------------------- changing

const payInput = z.object({ amount: positiveAmount, date: dateField, cashAccountId: idField('Choose an account') });

export function payDebt(db: Db, accountId: number, input: z.input<typeof payInput>): void {
  payDebtAmount(db, accountId, check(payInput, input));
}

const feeInput = z.object({ amount: positiveAmount, date: dateField, categoryId: idField('Choose a category') });

export function addLateFee(db: Db, accountId: number, input: z.input<typeof feeInput>): void {
  const data = check(feeInput, input);
  if (debtOf(db, accountId)?.direction !== 'i_owe') throw new AppError('Late fees apply only to money you owe');
  createTransaction(db, { type: 'expense', fromAccountId: accountId, note: 'Late fee', ...data });
}

/** For debts entered by mistake. Also undoes the cash that was handed over. */
export function deleteDebt(db: Db, accountId: number): void {
  const debt = debtOf(db, accountId);
  if (!debt) throw new AppError('That debt no longer exists');
  const related = db
    .select()
    .from(transactions)
    .where(or(eq(transactions.fromAccountId, accountId), eq(transactions.toAccountId, accountId)))
    .all();
  const isPayment = (t: (typeof related)[number]) => (debt.direction === 'i_owe' ? t.toAccountId : t.fromAccountId) === accountId;
  if (related.some(isPayment)) throw new AppError('This debt already has payments. Delete those first.');
  db.transaction((tx) => {
    if (related.length > 0) tx.delete(transactions).where(inArray(transactions.id, related.map((t) => t.id))).run();
    if (debt.ruleId) tx.delete(recurringRules).where(eq(recurringRules.id, debt.ruleId)).run();
    tx.delete(accounts).where(eq(accounts.id, accountId)).run();
  });
}

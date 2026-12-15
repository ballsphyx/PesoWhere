import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { colors, space } from '@/components/theme';
import { accountIcons, AmountRow, Badge, Button, CategoryBadge, ErrorText, RangeField, Screen, Section, T, TextField } from '@/components/ui';
import { readAmount, useApp, useSubmit } from '@/db/provider';
import type { Db } from '@/db/types';
import { clampedDate, dateParts, endOfMonth, formatRange, startOfMonth, type DateString } from '@/lib/dates';
import { formatMoney, parseMoney, toAmountText } from '@/lib/money';
import { draftNextBudget, getBudgetInput, listBudgets, nextRange, saveBudget, suggestLines, type BudgetInput, type BudgetLineInput } from '@/services/budgets';
import { listDebts } from '@/services/debts';
import { listAccounts, listCategories } from '@/services/ledger';

const keyOf = (line: Pick<BudgetLineInput, 'categoryId' | 'accountId'>) => (line.categoryId ? `c${line.categoryId}` : `a${line.accountId}`);

/** The half month around today, or the period after the latest budget if that is already taken. */
function defaultRange(db: Db, today: DateString) {
  const { year, month, day } = dateParts(today);
  const half =
    day <= 15
      ? { startDate: startOfMonth(today), endDate: clampedDate(year, month, 15) }
      : { startDate: clampedDate(year, month, 16), endDate: endOfMonth(today) };
  const budgets = listBudgets(db);
  const taken = budgets.some((b) => b.startDate <= half.endDate && b.endDate >= half.startDate);
  const latest = budgets.at(-1);
  return taken && latest ? nextRange(latest.startDate, latest.endDate) : half;
}

export default function BudgetEditScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; after?: string; start?: string; end?: string }>();
  const { db, today } = useApp();
  const { error, submit } = useSubmit();
  const id = params.id ? Number(params.id) : undefined;

  const [initial] = useState<BudgetInput>(() => {
    if (id) return getBudgetInput(db, id);
    if (params.after) return draftNextBudget(db, Number(params.after), today);
    const range = params.start && params.end ? { startDate: params.start, endDate: params.end } : defaultRange(db, today);
    return { name: '', ...range, expectedIncome: 0, lines: suggestLines(db, today, range.startDate, range.endDate) };
  });
  const toFields = (lines: BudgetLineInput[]) => Object.fromEntries(lines.map((l) => [keyOf(l), toAmountText(l.plannedAmount)]));

  const [name, setName] = useState(initial.name === formatRange(initial.startDate, initial.endDate) ? '' : initial.name);
  const [range, setRange] = useState({ start: initial.startDate, end: initial.endDate });
  const [income, setIncome] = useState(initial.expectedIncome ? toAmountText(initial.expectedIncome) : '');
  const [amounts, setAmounts] = useState<Record<string, string>>(() => toFields(initial.lines));
  const [suggested, setSuggested] = useState<Record<string, string>>(() => (id ? {} : toFields(initial.lines)));

  const [choices] = useState(() => {
    const kept = new Set(initial.lines.map(keyOf));
    const categories = [...listCategories(db, 'expense'), ...listCategories(db, 'expense', { archived: true }).filter((c) => kept.has(`c${c.id}`))];
    const savings = listAccounts(db, { types: ['savings'] });
    const debts = listDebts(db, today).filter((d) => d.direction === 'i_owe' && (!d.settled || kept.has(`a${d.accountId}`)));
    return [
      {
        title: 'Spending',
        rows: categories.map((c) => ({ key: `c${c.id}`, name: c.name, badge: <CategoryBadge icon={c.icon} color={c.color} size={36} /> })),
      },
      {
        title: 'Savings and debts',
        rows: [
          ...savings.map((a) => ({ key: `a${a.id}`, name: a.name, badge: <Badge icon={accountIcons.savings} color={colors.gold} size={36} /> })),
          ...debts.map((d) => ({ key: `a${d.accountId}`, name: d.name, badge: <Badge icon={accountIcons.payable} color={colors.gold} size={36} /> })),
        ],
      },
    ];
  });

  const changeRange = (start: DateString, end: DateString) => {
    setRange({ start, end });
    if (id) return;
    // Refill the amounts that came from bills, but leave anything typed by hand.
    const next = toFields(suggestLines(db, today, start, end));
    const typed = Object.entries(amounts).filter(([key, value]) => value !== suggested[key]);
    setAmounts({ ...next, ...Object.fromEntries(typed) });
    setSuggested(next);
  };

  const planned = Object.values(amounts).reduce((sum, text) => sum + (parseMoney(text) ?? 0), 0);
  const expected = parseMoney(income) ?? 0;
  const unassigned = expected - planned;

  const save = () =>
    submit((d) => {
      const lines = Object.entries(amounts)
        .map(([key, text]) => ({ ...(key[0] === 'c' ? { categoryId: Number(key.slice(1)) } : { accountId: Number(key.slice(1)) }), plannedAmount: readAmount(text, 0) }))
        .filter((line) => line.plannedAmount > 0);
      saveBudget(d, { name: name.trim() || formatRange(range.start, range.end), startDate: range.start, endDate: range.end, expectedIncome: readAmount(income, 0), lines }, id);
    }, router.back);

  return (
    <Screen
      back
      title={id ? 'Edit budget' : 'Create budget'}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T color={colors.muted}>{formatMoney(planned, { trim: true })} planned</T>
            {expected > 0 && (
              <T color={unassigned < 0 ? colors.danger : colors.muted}>
                {formatMoney(Math.abs(unassigned), { trim: true })} {unassigned < 0 ? 'more than your income' : 'not planned yet'}
              </T>
            )}
          </View>
          <Button label={id ? 'Save changes' : 'Create budget'} onPress={save} />
        </>
      }>
      <RangeField label="Dates" start={range.start} end={range.end} onChange={changeRange} />
      <TextField label="Expected income" money value={income} onChangeText={setIncome} hint="Optional. What you’ll have to work with in this period." />
      <TextField label="Name" value={name} onChangeText={setName} placeholder="Optional" />
      {choices.map(({ title, rows }) =>
        rows.length === 0 ? null : (
          <Section key={title} title={title}>
            <View style={{ gap: space.md }}>
              {rows.map((row) => (
                <AmountRow key={row.key} name={row.name} badge={row.badge} value={amounts[row.key] ?? ''} onChange={(text) => setAmounts((all) => ({ ...all, [row.key]: text }))} />
              ))}
            </View>
          </Section>
        ),
      )}
    </Screen>
  );
}

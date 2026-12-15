import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { NewCategoryChip } from '@/components/category-form';
import { colors, noteColor, space } from '@/components/theme';
import { accountIcons, ActionChip, AmountRow, Badge, Button, CategoryBadge, categoryIcons, ChipList, ErrorText, RangeField, Screen, Section, T, TextField } from '@/components/ui';
import { readAmount, useApp, useData, useSubmit } from '@/db/provider';
import type { Category } from '@/db/schema';
import type { Db } from '@/db/types';
import { clampedDate, dateParts, endOfMonth, formatRange, startOfMonth, type DateString } from '@/lib/dates';
import { formatMoney, parseMoney, toAmountText } from '@/lib/money';
import { AppError } from '@/lib/validation';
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
  const { error, submit, clearError } = useSubmit();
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
  const [suggested, setSuggested] = useState<Record<string, string>>(() => (id ? {} : toFields(suggestLines(db, today, initial.startDate, initial.endDate))));
  /** Categories added (true) or removed (false) by hand, which changing the dates must respect. */
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  const active = useData((d) => listCategories(d, 'expense'));
  const archived = useData((d) => listCategories(d, 'expense', { archived: true }));
  const chosen = Object.keys(amounts).flatMap((key) => [...active, ...archived].filter((c) => `c${c.id}` === key));
  const available = active.filter((c) => !chosen.includes(c));

  const addCategory = (category: Category) => {
    const key = keyOf({ categoryId: category.id });
    setPicked((all) => ({ ...all, [key]: true }));
    setAmounts((all) => ({ ...all, [key]: suggested[key] ?? '' }));
  };
  const removeCategory = (category: Category) => {
    clearError();
    const key = keyOf({ categoryId: category.id });
    setPicked((all) => ({ ...all, [key]: false }));
    setAmounts(({ [key]: _, ...rest }) => rest);
  };

  const [savingsAndDebts] = useState(() => {
    const kept = new Set(initial.lines.map(keyOf));
    const savings = listAccounts(db, { types: ['savings'] });
    const debts = listDebts(db, today).filter((d) => d.direction === 'i_owe' && (!d.settled || kept.has(`a${d.accountId}`)));
    return [
      ...savings.map((a) => ({ key: `a${a.id}`, name: a.name, icon: accountIcons.savings })),
      ...debts.map((d) => ({ key: `a${d.accountId}`, name: d.name, icon: accountIcons.payable })),
    ];
  });

  const changeRange = (start: DateString, end: DateString) => {
    setRange({ start, end });
    if (id) return;
    // Refill the amounts that came from bills, but leave anything typed or chosen by hand.
    const next = toFields(suggestLines(db, today, start, end));
    const added = Object.keys(picked).filter((key) => picked[key]).map((key) => [key, '']);
    const due = Object.entries(next).filter(([key]) => picked[key] !== false);
    const typed = Object.entries(amounts).filter(([key, value]) => value !== (suggested[key] ?? ''));
    setAmounts(Object.fromEntries([...added, ...due, ...typed]));
    setSuggested(next);
  };

  const setAmount = (key: string, text: string) => {
    clearError();
    setAmounts((all) => ({ ...all, [key]: text }));
  };

  const planned = Object.values(amounts).reduce((sum, text) => sum + (parseMoney(text) ?? 0), 0);
  const expected = parseMoney(income) ?? 0;
  const unassigned = expected - planned;

  const save = () =>
    submit((d) => {
      const spending = chosen.map((c) => {
        const plannedAmount = parseMoney(amounts[`c${c.id}`]);
        if (!plannedAmount || plannedAmount < 0) throw new AppError(`Enter an amount for ${c.name}, or remove it`, 'lines');
        return { categoryId: c.id, plannedAmount };
      });
      const transfers = Object.entries(amounts)
        .filter(([key]) => key[0] === 'a')
        .map(([key, text]) => ({ accountId: Number(key.slice(1)), plannedAmount: readAmount(text, 0) }))
        .filter((line) => line.plannedAmount > 0);
      saveBudget(d, { name: name.trim() || formatRange(range.start, range.end), startDate: range.start, endDate: range.end, expectedIncome: readAmount(income, 0), lines: [...spending, ...transfers] }, id);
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
      <Section title="Spending">
        <View style={{ gap: space.md }}>
          {chosen.map((c) => (
            <AmountRow key={c.id} name={c.name} badge={<CategoryBadge icon={c.icon} color={c.color} size={36} />} value={amounts[`c${c.id}`]} onChange={(text) => setAmount(`c${c.id}`, text)} onRemove={() => removeCategory(c)} />
          ))}
          <ChipList label={chosen.length > 0 ? 'Add another category' : 'Choose what to budget for'}>
            {available.map((c) => (
              <ActionChip key={c.id} label={c.name} accessibilityLabel={`Add ${c.name}`} icon={categoryIcons[c.icon]} color={noteColor(c.color)} onPress={() => addCategory(c)} />
            ))}
            <NewCategoryChip kind="expense" onCreated={addCategory} />
          </ChipList>
        </View>
      </Section>
      {savingsAndDebts.length > 0 && (
        <Section title="Savings and debts">
          <View style={{ gap: space.md }}>
            {savingsAndDebts.map(({ key, name: label, icon }) => (
              <AmountRow key={key} name={label} badge={<Badge icon={icon} color={colors.gold} size={36} />} value={amounts[key] ?? ''} onChange={(text) => setAmount(key, text)} />
            ))}
          </View>
        </Section>
      )}
    </Screen>
  );
}

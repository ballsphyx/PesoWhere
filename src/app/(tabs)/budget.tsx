import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BudgetLineItem } from '@/components/budget-line';
import { colors, radius, space } from '@/components/theme';
import { Button, Confirm, Empty, ErrorText, IconButton, Progress, Row, Screen, Section, T } from '@/components/ui';
import { useApp, useData, useSubmit } from '@/db/provider';
import { daysBetween, formatRange } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { budgetSummary, deleteBudget, findBudget, listBudgets, timePassed } from '@/services/budgets';

const peso = (amount: number) => formatMoney(amount, { trim: true });

export default function BudgetScreen() {
  const router = useRouter();
  const { today } = useApp();
  const { error, submit } = useSubmit();
  const budgets = useData(listBudgets);
  const current = useData((db) => findBudget(db, today));
  const [chosen, setChosen] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  // The one being viewed, else today's, else the next one coming up, else the latest.
  const budget = budgets.find((b) => b.id === chosen) ?? current ?? budgets.find((b) => b.startDate > today) ?? budgets.at(-1);
  const summary = useData((db) => (budget ? budgetSummary(db, budget.id) : null));

  if (!budget || !summary) {
    return (
      <Screen title="Budget">
        <Empty icon="chart-donut" title="Plan your next payday" message="Choose any dates and give your money a job: food, fare, bills, savings. Bills due in those dates are filled in for you." action="Create a budget" onPress={() => router.push('/budget-edit')} />
      </Screen>
    );
  }

  const index = budgets.findIndex((b) => b.id === budget.id);
  const started = today >= budget.startDate;
  const ended = today > budget.endDate;
  const marker = timePassed(budget, today);
  const days = daysBetween(today, budget.endDate) + 1;
  const when = ended ? 'Ended' : started ? `${days} ${days === 1 ? 'day' : 'days'} left` : 'Not started';
  const range = formatRange(budget.startDate, budget.endDate);

  return (
    <Screen title="Budget" action={<IconButton icon="pencil-outline" label="Edit budget" onPress={() => router.push({ pathname: '/budget-edit', params: { id: budget.id } })} />}>
      <View style={styles.panel}>
        <View style={styles.period}>
          <IconButton icon="chevron-left" label="Earlier budget" disabled={index === 0} onPress={() => setChosen(budgets[index - 1].id)} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T variant="heading">{range}</T>
            <T variant="small" color={colors.muted}>
              {budget.name === range ? when : `${budget.name}, ${when.toLowerCase()}`}
            </T>
          </View>
          <IconButton icon="chevron-right" label="Later budget" disabled={index === budgets.length - 1} onPress={() => setChosen(budgets[index + 1].id)} />
        </View>
        <View style={styles.between}>
          <View>
            <T color={colors.muted}>{ended ? 'Left over' : 'Left'}</T>
            <T variant="title" color={summary.leftover < 0 ? colors.danger : colors.text}>
              {peso(summary.leftover)}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T color={colors.muted}>Used</T>
            <T variant="title">{peso(summary.spent)}</T>
          </View>
        </View>
        <Progress label="Budget used" value={summary.available > 0 ? summary.spent / summary.available : 0} marker={marker} />
        <T variant="small" color={colors.muted}>
          {budget.expectedIncome > 0
            ? `${peso(summary.planned)} planned from ${peso(budget.expectedIncome)} of income`
            : `${peso(summary.planned)} planned`}
        </T>
        {ended && summary.leftover > 0 && <T>You didn’t use {peso(summary.leftover)}. Move it to savings whenever you like.</T>}
      </View>

      {summary.lines.length > 0 && (
        <Section title="Plan">
          <View style={{ gap: space.md }}>
            {summary.lines.map((line) => (
              <BudgetLineItem key={line.id} line={line} marker={marker} />
            ))}
          </View>
          {summary.unplanned > 0 && <Row title="Not in the plan" detail="Spending in other categories" value={peso(summary.unplanned)} />}
        </Section>
      )}

      <ErrorText>{error}</ErrorText>
      <View style={{ gap: space.md }}>
        {index === budgets.length - 1 && (
          <Button label="Plan the next budget" icon="arrow-right" onPress={() => router.push({ pathname: '/budget-edit', params: { after: budget.id } })} />
        )}
        {!current && <Button label="Create a budget for other dates" kind="secondary" onPress={() => router.push('/budget-edit')} />}
        <Button label="Delete budget" kind="plain" onPress={() => setDeleting(true)} />
      </View>
      <Confirm
        visible={deleting}
        title={`Delete the ${range} budget?`}
        message="Only the plan is deleted. Your transactions stay."
        action="Delete"
        cancel="Keep it"
        onClose={() => setDeleting(false)}
        onConfirm={() => submit((db) => deleteBudget(db, budget.id), () => setChosen(null))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, borderRadius: radius.panel, padding: space.lg, gap: space.md },
  period: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -space.sm },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
});

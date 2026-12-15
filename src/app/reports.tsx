import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CategoryBars, FlowColumns, NetWorthLine } from '@/components/charts';
import { colors, radius, space } from '@/components/theme';
import { Chips, Screen, Section, T } from '@/components/ui';
import { useApp, useData } from '@/db/provider';
import { addDays, addMonths, endOfMonth, formatRange, startOfMonth } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { findBudget } from '@/services/budgets';
import { monthlyFlow, netWorthHistory, spendingByCategory } from '@/services/reports';

type Period = 'month' | 'last' | 'quarter' | 'budget';

export default function ReportsScreen() {
  const { today } = useApp();
  const [period, setPeriod] = useState<Period>('month');
  const budget = useData((db) => findBudget(db, today));
  const month = startOfMonth(today);
  const ranges: Record<Period, [string, string]> = {
    month: [month, endOfMonth(today)],
    last: [addMonths(month, -1), addDays(month, -1)],
    quarter: [addMonths(month, -2), endOfMonth(today)],
    budget: budget ? [budget.startDate, budget.endDate] : [month, today],
  };
  const [from, to] = ranges[period];
  const spending = useData((db) => spendingByCategory(db, from, to));
  const flow = useData((db) => monthlyFlow(db, today, 6));
  const worth = useData((db) => netWorthHistory(db, today, 6));
  const total = spending.reduce((sum, row) => sum + row.total, 0);

  return (
    <Screen back title="Reports">
      <Section title="Where it went">
        <Chips<Period>
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'month', label: 'This month' },
            { value: 'last', label: 'Last month' },
            { value: 'quarter', label: '3 months' },
            ...(budget ? [{ value: 'budget' as const, label: 'This budget' }] : []),
          ]}
        />
        <View style={styles.panel}>
          {spending.length === 0 ? (
            <T color={colors.muted}>No spending in this period.</T>
          ) : (
            <>
              <View>
                <T color={colors.muted}>Spent {formatRange(from, to)}</T>
                <T variant="title">{formatMoney(total, { trim: true })}</T>
              </View>
              <CategoryBars rows={spending} />
            </>
          )}
        </View>
      </Section>
      <Section title="Income and spending">
        <View style={styles.panel}>
          <FlowColumns months={flow} />
        </View>
      </Section>
      <Section title="Net worth">
        <View style={styles.panel}>
          {worth.length > 1 ? (
            <NetWorthLine points={worth} />
          ) : (
            <>
              <T variant="title">{formatMoney(worth[0]?.value ?? 0, { trim: true })}</T>
              <T color={colors.muted}>This becomes a chart next month, once there are two months to compare.</T>
            </>
          )}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, borderRadius: radius.panel, padding: space.lg, gap: space.lg },
});

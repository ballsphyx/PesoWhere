import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Braid } from '@/components/braid';
import { DueItem, TransactionItem } from '@/components/money-rows';
import { BudgetLineItem } from '@/components/budget-line';
import { colors, radius, space } from '@/components/theme';
import { Badge, Button, Empty, Icon, IconButton, Row, Screen, Section, Sheet, T } from '@/components/ui';
import { useApp, useData, useSubmit } from '@/db/provider';
import { addDays, daysBetween, formatRange, startOfMonth } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { isBackupDue } from '@/services/backup';
import { budgetSummary, safeToSpend, timePassed } from '@/services/budgets';
import { listAccounts, listTransactions } from '@/services/ledger';
import { listItems, listRules } from '@/services/recurring';
import { listGoals } from '@/services/savings';
import { setSetting } from '@/services/settings';

const peso = (amount: number) => formatMoney(amount, { trim: true });
const whole = (amount: number) => formatMoney(Math.trunc(amount / 100) * 100, { trim: true });

function SafeToSpend() {
  const { today } = useApp();
  const safe = useData(safeToSpend);
  const summary = useData((db) => (safe.budget ? budgetSummary(db, safe.budget.id) : null));
  const [open, setOpen] = useState(false);

  const start = safe.budget?.startDate ?? startOfMonth(today);
  const short = safe.amount < 0;
  const moneyLeft = summary && summary.available > 0 ? summary.leftover / summary.available : safe.everyday > 0 ? safe.amount / safe.everyday : 0;
  const timeLeft = safe.daysLeft / (daysBetween(start, safe.periodEnd) + 1);
  const percent = (n: number) => `${Math.round(Math.min(1, Math.max(0, n)) * 100)}%`;
  const days = safe.daysLeft === 1 ? 'today, the last day' : `${safe.daysLeft} days`;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Safe to spend, ${peso(safe.amount)}. See how this is worked out`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.hero, pressed && { opacity: 0.9 }]}>
        <View style={{ gap: 2 }}>
          <View style={styles.heroLabel}>
            <T color={colors.muted}>Safe to spend</T>
            <Icon name="information-outline" size={16} color={colors.muted} />
          </View>
          <T variant="hero" color={short ? colors.danger : colors.text} adjustsFontSizeToFit numberOfLines={1}>
            {whole(safe.amount)}
          </T>
          <T color={colors.muted}>
            {short ? 'You’ve planned to use more than you have' : safe.daysLeft === 1 ? `For ${days}` : `${whole(safe.perDay)} a day for ${days}`}
          </T>
        </View>
        <Braid money={moneyLeft} time={summary ? timeLeft : undefined} />
        {summary && (
          <T variant="small" color={colors.muted}>
            {percent(moneyLeft)} of the budget left, {percent(timeLeft)} of the time left
          </T>
        )}
      </Pressable>
      <Sheet visible={open} title="How this is worked out" onClose={() => setOpen(false)}>
        <View>
          <Row title="Cash, e-wallets and banks" value={peso(safe.everyday)} />
          <Row title="Bills and debts still due" detail={`Up to ${formatRange(safe.periodEnd, safe.periodEnd)}`} value={peso(-safe.bills)} />
          {safe.cards > 0 && <Row title="Owed on credit cards" value={peso(-safe.cards)} />}
          {safe.plannedTransfers > 0 && <Row title="Savings and repayments planned" value={peso(-safe.plannedTransfers)} />}
          <View style={{ borderTopWidth: 1, borderTopColor: colors.line }}>
            <Row title="Safe to spend" value={peso(safe.amount)} valueColor={short ? colors.danger : colors.gold} />
          </View>
        </View>
        <Button label="Done" kind="secondary" onPress={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { submit } = useSubmit();
  const accounts = useData((db) => listAccounts(db));
  const due = useData((db, day) => listItems(db, day, { to: addDays(day, 14), openOnly: true }));
  const { today } = useApp();
  const { budget, everyday } = useData(safeToSpend);
  const summary = useData((db) => (budget ? budgetSummary(db, budget.id) : null));
  const recent = useData((db) => listTransactions(db, { limit: 5 }));
  const goals = useData(listGoals);
  const bills = useData(listRules);
  const backupDue = useData(isBackupDue);
  const settings = <IconButton icon="cog-outline" label="Settings" onPress={() => router.push('/settings')} />;

  if (accounts.length === 0) {
    return (
      <Screen title="PesoWhere" action={settings}>
        <Empty
          icon="wallet-plus-outline"
          title="Where is your money now?"
          message="Add your cash, GCash, bank or any other account with today’s balance. Everything else builds on that."
          action="Add an account"
          onPress={() => router.push('/account')}
        />
      </Screen>
    );
  }

  const tightest = summary ? [...summary.lines].sort((a, b) => b.actual / (b.planned || 1) - a.actual / (a.planned || 1)).slice(0, 4) : [];

  return (
    <Screen title={budget ? formatRange(budget.startDate, budget.endDate) : 'PesoWhere'} action={settings}>
      <SafeToSpend />

      {backupDue && (
        <View style={styles.notice}>
          <T variant="strong">Back up your data</T>
          <T color={colors.muted}>This phone has the only copy. If it’s lost, so are your records.</T>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button label="Later" kind="secondary" grow onPress={() => submit((d, t) => setSetting(d, 'backup_snoozed_until', addDays(t, 3)))} />
            <Button label="Back up" grow onPress={() => router.push('/settings')} />
          </View>
        </View>
      )}

      {due.length > 0 && (
        <Section title="Due soon">
          <View>
            {due.slice(0, 5).map((item) => (
              <DueItem key={item.id} item={item} />
            ))}
          </View>
          {due.length > 5 && <Button label={`See all ${due.length}`} kind="plain" onPress={() => router.push('/bills')} />}
        </Section>
      )}

      {summary ? (
        <Section title="Budget" action={<Button label="See all" kind="plain" onPress={() => router.push('/budget')} />}>
          {tightest.length > 0 ? tightest.map((line) => <BudgetLineItem key={line.id} line={line} marker={timePassed(budget!, today)} />) : <T color={colors.muted}>This budget has no amounts yet.</T>}
        </Section>
      ) : (
        <Empty icon="chart-donut" title="No budget for today" message="Choose any dates, such as payday to payday, and decide what each peso is for." action="Create a budget" onPress={() => router.push('/budget-edit')} />
      )}

      <View>
        <Row title="Accounts" detail="Everyday money" value={peso(everyday)} chevron left={<Badge icon="wallet" color={colors.gold} />} onPress={() => router.push('/accounts')} />
        <Row title="Savings goals" detail={goals.length ? `${goals.filter((g) => g.reached).length} of ${goals.length} reached` : 'Set something aside'} chevron left={<Badge icon="piggy-bank" color={colors.gold} />} onPress={() => router.push('/goals')} />
        <Row title="Recurring bills" detail={bills.length ? `${bills.length} active` : 'Rent, internet, subscriptions'} chevron left={<Badge icon="calendar-sync" color={colors.gold} />} onPress={() => router.push('/bills')} />
        <Row title="Reports" detail="Spending, income and net worth" chevron left={<Badge icon="chart-bar" color={colors.gold} />} onPress={() => router.push('/reports')} />
      </View>

      {recent.length > 0 && (
        <Section title="Recent" action={<Button label="See all" kind="plain" onPress={() => router.push('/activity')} />}>
          <View>
            {recent.map((t) => (
              <TransactionItem key={t.id} transaction={t} showDate />
            ))}
          </View>
        </Section>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.surface, borderRadius: radius.panel, padding: space.lg, paddingTop: 20, gap: space.md },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  notice: { gap: space.md, padding: space.lg, borderRadius: radius.panel, borderWidth: 1.5, borderColor: colors.goldDim },
});

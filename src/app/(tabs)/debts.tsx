import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PaymentTrack } from '@/components/payment-track';
import { colors, radius, space } from '@/components/theme';
import { Button, Empty, Icon, Row, Screen, Section, T } from '@/components/ui';
import { useApp, useData } from '@/db/provider';
import { relativeDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { listDebts, type DebtRow } from '@/services/debts';

const peso = (amount: number) => formatMoney(amount, { trim: true });

function DebtItem({ debt }: { debt: DebtRow }) {
  const router = useRouter();
  const { today } = useApp();
  const late = !!debt.nextDue && debt.nextDue < today;
  const parts = [
    debt.nextDue && `${late ? 'Was due' : 'Next'} ${relativeDate(debt.nextDue, today)}`,
    debt.paymentsTotal !== null && `${debt.paymentsDone} of ${debt.paymentsTotal} paid`,
  ].filter(Boolean);
  return (
    <View style={{ gap: 2 }}>
      <Row
        title={debt.name}
        detail={parts.join(', ') || `${peso(debt.paid)} paid of ${peso(debt.totalPayable)}`}
        detailColor={late ? colors.danger : undefined}
        value={peso(debt.outstanding)}
        chevron
        onPress={() => router.push({ pathname: '/debt/[id]', params: { id: debt.accountId } })}
      />
      <PaymentTrack debt={debt} />
    </View>
  );
}

export default function DebtsScreen() {
  const router = useRouter();
  const debts = useData(listDebts);
  const open = debts.filter((d) => !d.settled);
  const settled = debts.filter((d) => d.settled);
  const iOwe = open.filter((d) => d.direction === 'i_owe');
  const owedToMe = open.filter((d) => d.direction === 'owed_to_me');
  const sum = (rows: DebtRow[]) => rows.reduce((total, d) => total + d.outstanding, 0);
  const addButtons = (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      <Button label="Installment" icon="plus" kind="secondary" grow onPress={() => router.push('/installment')} />
      <Button label="Personal loan" icon="plus" kind="secondary" grow onPress={() => router.push('/loan')} />
    </View>
  );

  return (
    <Screen title="Debts">
      {debts.length === 0 ? (
        <>
          <Empty icon="handshake-outline" title="No debts recorded" message="Add an installment to see every payment ahead, or a loan to or from someone you know." />
          {addButtons}
        </>
      ) : (
        <>
          <View style={styles.totals}>
            <View style={{ flex: 1 }}>
              <View style={styles.label}>
                <Icon name="arrow-top-right" size={18} color={colors.spending} />
                <T color={colors.muted}>You owe</T>
              </View>
              <T variant="title">{peso(sum(iOwe))}</T>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.label}>
                <Icon name="arrow-bottom-left" size={18} color={colors.good} />
                <T color={colors.muted}>Owed to you</T>
              </View>
              <T variant="title">{peso(sum(owedToMe))}</T>
            </View>
          </View>
          {addButtons}
          {iOwe.length > 0 && (
            <Section title="You owe">
              <View style={{ gap: space.md }}>{iOwe.map((d) => <DebtItem key={d.accountId} debt={d} />)}</View>
            </Section>
          )}
          {owedToMe.length > 0 && (
            <Section title="Owed to you">
              <View style={{ gap: space.md }}>{owedToMe.map((d) => <DebtItem key={d.accountId} debt={d} />)}</View>
            </Section>
          )}
          {settled.length > 0 && (
            <Section title="Settled">
              <View>
                {settled.map((d) => (
                  <Row key={d.accountId} title={d.name} detail={`${peso(d.totalPayable)} fully paid`} left={<Icon name="check-circle" color={colors.good} />} chevron onPress={() => router.push({ pathname: '/debt/[id]', params: { id: d.accountId } })} />
                ))}
              </View>
            </Section>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: 'row', gap: space.lg, backgroundColor: colors.surface, borderRadius: radius.panel, padding: space.lg },
  label: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});

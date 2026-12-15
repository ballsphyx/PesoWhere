import { View } from 'react-native';

import { colors } from './theme';
import { Progress } from './ui';

import type { DebtRow } from '@/services/debts';

/** One block per payment when there are few enough to count; otherwise a plain bar. */
export function PaymentTrack({ debt }: { debt: DebtRow }) {
  const color = debt.direction === 'i_owe' ? colors.gold : colors.good;
  const total = debt.paymentsTotal;
  if (total === null || total > 36) {
    return <Progress label={`${debt.name} paid`} value={debt.totalPayable > 0 ? debt.paid / debt.totalPayable : 0} color={color} />;
  }
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`${debt.name} payments made`} accessibilityValue={{ min: 0, max: total, now: debt.paymentsDone }} style={{ flexDirection: 'row', gap: total > 18 ? 2 : 3 }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 8, borderRadius: 2, backgroundColor: i < debt.paymentsDone ? color : colors.raised }} />
      ))}
    </View>
  );
}

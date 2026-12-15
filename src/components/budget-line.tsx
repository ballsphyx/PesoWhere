import { View } from 'react-native';

import { colors, space } from './theme';
import { accountIcons, Badge, CategoryBadge, Progress, T } from './ui';

import { formatMoney } from '@/lib/money';
import type { BudgetLineRow } from '@/services/budgets';

const peso = (amount: number) => formatMoney(amount, { trim: true });

export function BudgetLineItem({ line, marker }: { line: BudgetLineRow; marker?: number }) {
  const over = line.remaining < 0;
  const saving = line.accountId !== null;
  const ratio = line.planned > 0 ? line.actual / line.planned : line.actual > 0 ? 2 : 0;
  const status = saving
    ? over || line.remaining === 0 ? 'Done' : `${peso(line.remaining)} to go`
    : over ? `${peso(-line.remaining)} over` : `${peso(line.remaining)} left`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 }}>
      {saving ? <Badge icon={accountIcons[line.accountType ?? 'savings']} color={colors.gold} size={36} /> : <CategoryBadge icon={line.icon} color={line.color} size={36} />}
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
          <T numberOfLines={1} style={{ flex: 1 }}>
            {line.name}
          </T>
          <T variant="small" color={over && !saving ? colors.danger : colors.muted}>
            {status}
          </T>
        </View>
        <Progress label={line.name} value={saving ? Math.min(1, ratio) : ratio} marker={saving ? undefined : marker} />
      </View>
    </View>
  );
}

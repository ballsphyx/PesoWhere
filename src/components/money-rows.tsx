import { useRouter } from 'expo-router';

import { colors } from './theme';
import { Badge, CategoryBadge, Row } from './ui';

import { useApp } from '@/db/provider';
import { relativeDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { TransactionRow } from '@/services/ledger';
import { daysUntil, type ScheduledRow } from '@/services/recurring';

const isDebt = (type: string | null) => type === 'payable' || type === 'receivable';

function transferTitle(t: TransactionRow): string {
  if (t.toAccountType === 'payable') return `Paid ${t.toAccountName}`;
  if (t.fromAccountType === 'payable') return `Borrowed from ${t.fromAccountName}`;
  if (t.toAccountType === 'receivable') return `Lent to ${t.toAccountName}`;
  if (t.fromAccountType === 'receivable') return `${t.fromAccountName} paid you back`;
  if (t.toAccountType === 'savings') return `Saved to ${t.toAccountName}`;
  return `${t.fromAccountName} to ${t.toAccountName}`;
}

export function TransactionItem({ transaction: t, showDate }: { transaction: TransactionRow; showDate?: boolean }) {
  const router = useRouter();
  const { today } = useApp();
  const transfer = t.type === 'transfer';
  const title = transfer ? transferTitle(t) : t.note || t.scheduledName || t.categoryName || '';
  const account = t.type === 'income' ? t.toAccountName : t.fromAccountName;
  const about = transfer
    ? (t.note ?? (isDebt(t.toAccountType) ? `From ${t.fromAccountName}` : isDebt(t.fromAccountType) ? `To ${t.toAccountName}` : 'Transfer'))
    : title === t.categoryName
      ? account
      : `${t.categoryName}, ${account}`;
  return (
    <Row
      title={title}
      detail={showDate ? `${relativeDate(t.date, today)}, ${about}` : (about ?? undefined)}
      value={t.type === 'income' ? formatMoney(t.amount, { trim: true, sign: true }) : formatMoney(t.amount, { trim: true })}
      valueColor={t.type === 'income' ? colors.good : transfer ? colors.muted : colors.text}
      left={transfer ? <Badge icon="swap-horizontal" color={colors.muted} /> : <CategoryBadge icon={t.categoryIcon} color={t.categoryColor} />}
      onPress={() => router.push({ pathname: '/add', params: { id: t.id } })}
    />
  );
}

export function dueText(item: ScheduledRow, today: string): string {
  const days = daysUntil(item, today);
  if (item.status === 'skipped') return 'Skipped';
  if (item.status === 'paid') return 'Paid';
  const part = item.status === 'partial' ? ', partly paid' : '';
  if (days < -1) return `${-days} days late${part}`;
  if (days === -1) return `1 day late${part}`;
  if (days === 0) return `Due today${part}`;
  if (days === 1) return `Due tomorrow${part}`;
  return `Due ${relativeDate(item.dueDate, today)}${part}`;
}

export function DueItem({ item }: { item: ScheduledRow }) {
  const router = useRouter();
  const { today } = useApp();
  const incoming = item.type === 'income' || item.fromAccountType === 'receivable';
  const when = dueText(item, today);
  return (
    <Row
      title={item.name}
      detail={incoming ? when.replace(/^Due /, 'Expected ') : when}
      detailColor={item.isLate ? colors.danger : colors.muted}
      value={formatMoney(item.remaining, { trim: true, sign: incoming })}
      valueColor={incoming ? colors.good : undefined}
      left={item.categoryIcon ? <CategoryBadge icon={item.categoryIcon} color={item.categoryColor} /> : <Badge icon="calendar-clock" color={colors.gold} />}
      onPress={() => router.push({ pathname: '/pay/[id]', params: { id: item.id } })}
    />
  );
}

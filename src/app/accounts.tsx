import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { accountTypeNames } from '@/components/options';
import { colors } from '@/components/theme';
import { accountIcons, Badge, Empty, IconButton, Row, Screen, Section, T } from '@/components/ui';
import { useData } from '@/db/provider';
import type { AccountType } from '@/db/schema';
import { formatMoney } from '@/lib/money';
import { listAccounts, netWorth, SPENDABLE_TYPES, type AccountWithBalance } from '@/services/ledger';

const GROUPS: { title: string; types: readonly AccountType[] }[] = [
  { title: 'Everyday', types: SPENDABLE_TYPES },
  { title: 'Savings', types: ['savings'] },
  { title: 'Credit cards', types: ['credit_card'] },
];

export default function AccountsScreen() {
  const router = useRouter();
  const accounts = useData((db) => listAccounts(db));
  const archived = useData((db) => listAccounts(db, { archived: true }));
  const total = useData(netWorth);
  const row = (a: AccountWithBalance) => (
    <Row
      key={a.id}
      title={a.name}
      detail={accountTypeNames[a.type]}
      value={formatMoney(a.balance, { trim: true })}
      valueColor={a.balance < 0 ? colors.danger : undefined}
      left={<Badge icon={accountIcons[a.type]} color={colors.gold} />}
      onPress={() => router.push({ pathname: '/account', params: { id: a.id } })}
    />
  );
  return (
    <Screen back title="Accounts" action={<IconButton icon="plus" label="Add account" onPress={() => router.push('/account')} />}>
      {accounts.length === 0 && (
        <Empty icon="wallet-outline" title="No accounts yet" message="Add the places you keep money, such as your wallet, GCash or bank." action="Add an account" onPress={() => router.push('/account')} />
      )}
      {GROUPS.map(({ title, types }) => {
        const group = accounts.filter((a) => types.includes(a.type));
        if (group.length === 0) return null;
        const sum = group.reduce((s, a) => s + a.balance, 0);
        return (
          <Section key={title} title={title} action={<T color={colors.muted}>{formatMoney(sum, { trim: true })}</T>}>
            <View>{group.map(row)}</View>
          </Section>
        );
      })}
      {accounts.length > 0 && <Row title="Net worth" detail="What you have minus what you owe" value={formatMoney(total, { trim: true })} />}
      {archived.length > 0 && (
        <Section title="Archived">
          <View style={{ opacity: 0.6 }}>{archived.filter((a) => !['payable', 'receivable'].includes(a.type)).map(row)}</View>
        </Section>
      )}
    </Screen>
  );
}

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { SectionList, View } from 'react-native';

import { TransactionItem } from '@/components/money-rows';
import { colors, space } from '@/components/theme';
import { Button, Chips, Empty, Screen, T, TextField } from '@/components/ui';
import { useApp, useData } from '@/db/provider';
import { relativeDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { getAccount, listTransactions, type TransactionRow, type TransactionType } from '@/services/ledger';

type Filter = 'all' | TransactionType;

function byDay(rows: TransactionRow[]) {
  const days: { title: string; data: TransactionRow[]; spent: number }[] = [];
  for (const row of rows) {
    if (days.at(-1)?.title !== row.date) days.push({ title: row.date, data: [], spent: 0 });
    const day = days.at(-1)!;
    day.data.push(row);
    if (row.type === 'expense') day.spent += row.amount;
  }
  return days;
}

export default function ActivityScreen() {
  const router = useRouter();
  const { today } = useApp();
  const params = useLocalSearchParams<{ accountId?: string }>();
  const accountId = params.accountId ? Number(params.accountId) : undefined;
  const [type, setType] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const account = useData((db) => (accountId ? getAccount(db, accountId) : undefined));
  const rows = useData((db) => listTransactions(db, { type: type === 'all' ? undefined : type, accountId, search }));
  const filtered = type !== 'all' || search.trim() !== '' || accountId !== undefined;

  return (
    <Screen title="Activity" scroll={false}>
      <SectionList
        sections={byDay(rows)}
        keyExtractor={(t) => String(t.id)}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingBottom: space.sm }}>
            <TextField label="Search" value={search} onChangeText={setSearch} placeholder="Note, category or account" returnKeyType="search" autoCorrect={false} />
            <Chips<Filter>
              value={type}
              onChange={setType}
              options={[
                { value: 'all', label: 'All' },
                { value: 'expense', label: 'Expenses' },
                { value: 'income', label: 'Income' },
                { value: 'transfer', label: 'Transfers' },
              ]}
            />
            {account && <Button label={`Only ${account.name}. Show all accounts`} kind="secondary" icon="close" onPress={() => router.replace('/activity')} />}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: space.lg }}>
            <T variant="strong">{relativeDate(section.title, today)}</T>
            {section.spent > 0 && <T color={colors.muted}>{formatMoney(section.spent, { trim: true })} spent</T>}
          </View>
        )}
        renderItem={({ item }) => <TransactionItem transaction={item} />}
        ListEmptyComponent={
          filtered ? (
            <T color={colors.muted} style={{ paddingTop: space.lg }}>
              Nothing matches. Try another word or filter.
            </T>
          ) : (
            <Empty icon="receipt-text-outline" title="Nothing recorded yet" message="Log what you spend as you go. It takes an amount and a category." action="Add a transaction" onPress={() => router.push('/add')} />
          )
        }
      />
    </Screen>
  );
}

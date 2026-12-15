import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { DueItem } from '@/components/money-rows';
import { colors } from '@/components/theme';
import { Badge, CategoryBadge, Empty, IconButton, Row, Screen, Section } from '@/components/ui';
import { useApp, useData } from '@/db/provider';
import { addDays, relativeDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { describeFrequency, listItems, listRules } from '@/services/recurring';

export default function BillsScreen() {
  const router = useRouter();
  const { today } = useApp();
  const rules = useData(listRules);
  const due = useData((db, day) => listItems(db, day, { to: addDays(day, 31), openOnly: true }));
  const add = () => router.push('/bill');
  return (
    <Screen back title="Recurring bills" action={<IconButton icon="plus" label="Add recurring bill" onPress={add} />}>
      {rules.length === 0 && (
        <Empty icon="calendar-sync" title="No recurring bills" message="Add rent, internet, subscriptions or your salary once. They’ll show up before they’re due." action="Add a recurring bill" onPress={add} />
      )}
      {due.length > 0 && (
        <Section title="Next 31 days">
          <View>
            {due.map((item) => (
              <DueItem key={item.id} item={item} />
            ))}
          </View>
        </Section>
      )}
      {rules.length > 0 && (
        <Section title="All recurring">
          <View>
            {rules.map((rule) => (
              <Row
                key={rule.id}
                title={rule.name}
                detail={`${describeFrequency(rule.frequency, rule.interval)}${rule.pausedAt ? ', paused' : rule.nextDue ? `, next ${relativeDate(rule.nextDue, today)}` : ''}${rule.autoPost ? ', automatic' : ''}`}
                value={formatMoney(rule.amount, { trim: true, sign: rule.type === 'income' })}
                valueColor={rule.type === 'income' ? colors.good : undefined}
                left={rule.type === 'transfer' ? <Badge icon="swap-horizontal" color={colors.muted} /> : <CategoryBadge icon={rule.categoryIcon} color={rule.categoryColor} />}
                chevron
                onPress={() => router.push({ pathname: '/bill', params: { id: rule.id } })}
              />
            ))}
          </View>
        </Section>
      )}
    </Screen>
  );
}

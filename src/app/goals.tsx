import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, space } from '@/components/theme';
import { Empty, IconButton, Progress, Screen, T } from '@/components/ui';
import { useApp, useData } from '@/db/provider';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { listGoals } from '@/services/savings';

const peso = (amount: number) => formatMoney(amount, { trim: true });

export default function GoalsScreen() {
  const router = useRouter();
  const { today } = useApp();
  const goals = useData(listGoals);
  const add = () => router.push('/goal');
  return (
    <Screen back title="Savings goals" action={<IconButton icon="plus" label="Add goal" onPress={add} />}>
      {goals.length === 0 && (
        <Empty icon="piggy-bank-outline" title="What are you saving for?" message="Each goal gets its own savings account, so you always know how much belongs to it." action="Add a goal" onPress={add} />
      )}
      {goals.map((goal) => {
        const pace = goal.reached
          ? 'Goal reached'
          : goal.perMonth !== null
            ? `${peso(goal.perMonth)} a month to finish by ${formatDate(goal.targetDate!, today)}`
            : `${peso(goal.remaining)} to go`;
        return (
          <Pressable key={goal.id} accessibilityRole="button" accessibilityLabel={`${goal.name}, ${peso(goal.saved)} of ${peso(goal.targetAmount)}`} onPress={() => router.push({ pathname: '/goal', params: { id: goal.id } })} style={({ pressed }) => [styles.goal, pressed && { opacity: 0.8 }]}>
            <View style={styles.between}>
              <T variant="heading" style={{ flex: 1 }} numberOfLines={1}>
                {goal.name}
              </T>
              <T variant="heading">{Math.floor(goal.progress * 100)}%</T>
            </View>
            <Progress label={goal.name} value={goal.progress} color={goal.reached ? colors.good : colors.gold} />
            <View style={styles.between}>
              <T variant="small" color={colors.muted} style={{ flex: 1 }}>
                {pace}
              </T>
              <T variant="small" color={colors.muted}>
                {peso(goal.saved)} of {peso(goal.targetAmount)}
              </T>
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  goal: { gap: space.md, padding: space.lg, borderRadius: radius.panel, backgroundColor: colors.surface },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
});

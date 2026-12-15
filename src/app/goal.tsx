import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { accountOptions } from '@/components/options';
import { Button, Confirm, DateField, ErrorText, Screen, SelectField, TextField } from '@/components/ui';
import { readAmount, useApp, useData, useSubmit } from '@/db/provider';
import { toAmountText } from '@/lib/money';
import { listAccounts } from '@/services/ledger';
import { createGoal, deleteGoal, listGoals, updateGoal } from '@/services/savings';

const NEW_ACCOUNT = 0;

export default function GoalScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { db, today } = useApp();
  const { error, submit } = useSubmit();
  const [existing] = useState(() => listGoals(db, today).find((g) => g.id === Number(id)));
  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState(existing ? toAmountText(existing.targetAmount) : '');
  const [targetDate, setTargetDate] = useState(existing?.targetDate ?? null);
  const [accountId, setAccountId] = useState(NEW_ACCOUNT);
  const [starting, setStarting] = useState('');
  const [deleting, setDeleting] = useState(false);
  const free = useData((d, day) => {
    const used = new Set(listGoals(d, day).map((g) => g.accountId));
    return listAccounts(d, { types: ['savings'] }).filter((a) => !used.has(a.id));
  });

  const save = () =>
    submit((d, day) => {
      const goal = { name, targetAmount: readAmount(target), targetDate };
      if (existing) updateGoal(d, existing.id, goal, day);
      else createGoal(d, { ...goal, accountId: accountId || null, startingBalance: accountId ? 0 : readAmount(starting, 0) }, day);
    }, router.back);

  return (
    <Screen
      back
      title={existing ? 'Edit goal' : 'Add goal'}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label={existing ? 'Save changes' : 'Add goal'} onPress={save} />
        </>
      }>
      <TextField label="Name" value={name} onChangeText={setName} placeholder="Emergency fund, laptop, trip" autoFocus={!existing} />
      <TextField label="Target amount" money value={target} onChangeText={setTarget} />
      <DateField label="Target date" value={targetDate} onChange={setTargetDate} onClear={() => setTargetDate(null)} placeholder="No deadline" />
      {!existing && free.length > 0 && (
        <SelectField label="Where the money is kept" value={accountId} onChange={setAccountId} options={[{ value: NEW_ACCOUNT, label: 'A new savings account', icon: 'plus' }, ...accountOptions(free)]} />
      )}
      {!existing && accountId === NEW_ACCOUNT && <TextField label="Saved so far" money value={starting} onChangeText={setStarting} hint="Only money that isn’t already in another account here." />}
      {existing && (
        <>
          <Button label="Add or take out money" kind="secondary" icon="swap-horizontal" onPress={() => router.push({ pathname: '/add', params: { transferTo: existing.accountId } })} />
          <Button label="Delete goal" kind="plain" onPress={() => setDeleting(true)} />
        </>
      )}
      <Confirm
        visible={deleting}
        title={`Delete the ${existing?.name} goal?`}
        message="Only the target is deleted. The savings account and its money stay."
        action="Delete"
        cancel="Keep it"
        onClose={() => setDeleting(false)}
        onConfirm={() => submit((d) => deleteGoal(d, existing!.id), router.back)}
      />
    </Screen>
  );
}

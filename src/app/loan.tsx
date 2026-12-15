import { useRouter } from 'expo-router';
import { useState } from 'react';

import { accountOptions, frequencyOptions } from '@/components/options';
import { AmountField, Button, DateField, ErrorText, Screen, Segments, SelectField, SwitchRow, TextField } from '@/components/ui';
import { readAmount, readCount, useApp, useData, useSubmit } from '@/db/provider';
import type { Frequency } from '@/db/schema';
import { addMonths } from '@/lib/dates';
import { createLoan } from '@/services/debts';
import { listAccounts, SPENDABLE_TYPES } from '@/services/ledger';

const NO_CASH = 0;

export default function LoanScreen() {
  const router = useRouter();
  const { today } = useApp();
  const { error, submit } = useSubmit();
  const accounts = useData((db) => listAccounts(db, { types: SPENDABLE_TYPES }));
  const [direction, setDirection] = useState<'i_owe' | 'owed_to_me'>('i_owe');
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [interest, setInterest] = useState('');
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [scheduled, setScheduled] = useState(false);
  const [count, setCount] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [firstDueDate, setFirstDueDate] = useState(addMonths(today, 1));

  const iOwe = direction === 'i_owe';
  const account = accountId ?? accounts[0]?.id ?? NO_CASH;

  const save = () =>
    submit((db, day) => {
      createLoan(
        db,
        {
          direction, counterparty: person, principal: readAmount(amount), interest: readAmount(interest, 0), date,
          cashAccountId: account === NO_CASH ? null : account,
          schedule: scheduled
            ? { payments: readCount(count, 'Enter the number of payments'), frequency, firstDueDate, accountId: account || accounts[0]?.id }
            : null,
        },
        day,
      );
    }, router.back);

  return (
    <Screen
      back
      title="Add personal loan"
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label="Add loan" onPress={save} />
        </>
      }>
      <Segments value={direction} options={[{ value: 'i_owe', label: 'I borrowed' }, { value: 'owed_to_me', label: 'I lent' }]} onChange={setDirection} />
      <AmountField value={amount} onChangeText={setAmount} autoFocus />
      <TextField label={iOwe ? 'Who from?' : 'Who to?'} value={person} onChangeText={setPerson} autoCapitalize="words" />
      <TextField label="Agreed interest" money value={interest} onChangeText={setInterest} hint="Optional. The total on top of the amount, in pesos." />
      <SelectField
        label={iOwe ? 'Where did the money go?' : 'Where did the money come from?'}
        value={account}
        onChange={setAccountId}
        options={[...accountOptions(accounts), { value: NO_CASH, label: 'An older loan, already in my balances', icon: 'history' }]}
      />
      <DateField label={iOwe ? 'Date borrowed' : 'Date lent'} value={date} onChange={setDate} />
      <SwitchRow label="Paid in scheduled payments" detail="Splits the total evenly and reminds you of each one" value={scheduled} onChange={setScheduled} />
      {scheduled && (
        <>
          <TextField label="Number of payments" value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={3} />
          <SelectField label="How often" value={frequency} options={frequencyOptions} onChange={setFrequency} />
          <DateField label="First payment due" value={firstDueDate} onChange={setFirstDueDate} />
        </>
      )}
    </Screen>
  );
}

import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { accountOptions, frequencyOptions } from '@/components/options';
import { colors, space } from '@/components/theme';
import { Button, DateField, ErrorText, Screen, SelectField, T, TextField } from '@/components/ui';
import { readAmount, readCount, useApp, useData, useSubmit } from '@/db/provider';
import type { Frequency } from '@/db/schema';
import { addMonths, formatDate } from '@/lib/dates';
import { formatMoney, parseMoney } from '@/lib/money';
import { createInstallment } from '@/services/debts';
import { listAccounts, SPENDABLE_TYPES } from '@/services/ledger';
import { occurrences } from '@/services/recurring';

export default function InstallmentScreen() {
  const router = useRouter();
  const { today } = useApp();
  const { error, submit } = useSubmit();
  const accounts = useData((db) => listAccounts(db, { types: [...SPENDABLE_TYPES, 'credit_card'] }));
  const [name, setName] = useState('');
  const [store, setStore] = useState('');
  const [payment, setPayment] = useState('');
  const [total, setTotal] = useState('');
  const [made, setMade] = useState('');
  const [nextDueDate, setNextDueDate] = useState(addMonths(today, 1));
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [accountId, setAccountId] = useState<number | null>(null);
  const payFrom = accountId ?? accounts[0]?.id ?? null;

  const each = parseMoney(payment) ?? 0;
  const left = Number(total) - Number(made || 0);
  const preview =
    each > 0 && Number.isInteger(left) && left > 0 && left <= 600
      ? `${left} ${left === 1 ? 'payment' : 'payments'} left, ${formatMoney(each * left, { trim: true })} in all. The last one is due ${formatDate(occurrences({ frequency, interval: 1, anchorDate: nextDueDate, endDate: null }, { until: null, max: left }).at(-1)!, today)}.`
      : null;

  const save = () =>
    submit((db, day) => {
      createInstallment(
        db,
        {
          name, counterparty: store, paymentAmount: readAmount(payment), totalPayments: readCount(total, 'Enter the number of payments'),
          paymentsMade: readCount(made, 'Enter how many payments you’ve made', 0), nextDueDate, frequency, payFromAccountId: payFrom as number,
        },
        day,
      );
    }, router.back);

  return (
    <Screen
      back
      title="Add installment"
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          {preview && <T color={colors.muted}>{preview}</T>}
          <Button label="Add installment" onPress={save} />
        </>
      }>
      <TextField label="What is it for?" value={name} onChangeText={setName} placeholder="Phone, laptop, fridge" autoFocus />
      <TextField label="Store or lender" value={store} onChangeText={setStore} placeholder="Optional" />
      <TextField label="Each payment" money value={payment} onChangeText={setPayment} hint="Include interest, exactly as you’re billed." />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <TextField label="Total payments" value={total} onChangeText={setTotal} keyboardType="number-pad" placeholder="12" maxLength={3} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Already paid" value={made} onChangeText={setMade} keyboardType="number-pad" placeholder="0" maxLength={3} />
        </View>
      </View>
      <DateField label="Next payment due" value={nextDueDate} onChange={setNextDueDate} />
      <SelectField label="How often" value={frequency} options={frequencyOptions} onChange={setFrequency} />
      <SelectField label="Paid from" value={payFrom} options={accountOptions(accounts)} onChange={setAccountId} placeholder="Add an account first" />
    </Screen>
  );
}

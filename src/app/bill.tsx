import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { NewCategoryChip } from '@/components/category-form';
import { accountOptions, categoryOptions, frequencyOptions } from '@/components/options';
import { space } from '@/components/theme';
import { AmountField, Button, Chips, Confirm, DateField, ErrorText, Screen, Segments, SelectField, SwitchRow, TextField } from '@/components/ui';
import { readAmount, readCount, useApp, useData, useSubmit } from '@/db/provider';
import type { Frequency } from '@/db/schema';
import { toAmountText } from '@/lib/money';
import { listAccounts, listCategories, typeOf, type TransactionType } from '@/services/ledger';
import { createRule, endRule, getRule, listItems, pauseRule, resumeRule, updateRule, type RuleInput } from '@/services/recurring';

type Ending = 'never' | 'count' | 'date';

export default function BillScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const { db, today } = useApp();
  const { error, submit } = useSubmit();
  const [existing] = useState(() => {
    const rule = params.id ? getRule(db, Number(params.id)) : undefined;
    return rule && { ...rule, nextDue: listItems(db, today, { ruleId: rule.id, openOnly: true })[0]?.dueDate ?? rule.anchorDate };
  });

  const [type, setType] = useState<TransactionType>(existing ? typeOf(existing) : 'expense');
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing ? toAmountText(existing.amount) : '');
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? null);
  const [fromId, setFromId] = useState(existing?.fromAccountId ?? null);
  const [toId, setToId] = useState(existing?.toAccountId ?? null);
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [interval, setInterval] = useState(String(existing?.interval ?? 1));
  const [due, setDue] = useState(existing?.nextDue ?? today);
  const [ending, setEnding] = useState<Ending>(existing?.maxOccurrences ? 'count' : existing?.endDate ? 'date' : 'never');
  const [count, setCount] = useState(existing?.maxOccurrences ? String(existing.maxOccurrences) : '');
  const [endDate, setEndDate] = useState(existing?.endDate ?? null);
  const [autoPost, setAutoPost] = useState(existing?.autoPost ?? false);
  const [stopping, setStopping] = useState(false);

  const accounts = useData((d) => listAccounts(d)).filter((a) => a.type !== 'payable' && a.type !== 'receivable');
  const categories = useData((d) => listCategories(d, type === 'income' ? 'income' : 'expense'));
  const from = fromId ?? accounts[0]?.id ?? null;
  const to = toId ?? (type === 'transfer' ? accounts.find((a) => a.id !== from) : accounts[0])?.id ?? null;

  const save = () =>
    submit((d, day) => {
      const input = {
        type, name, amount: readAmount(amount), categoryId, fromAccountId: from, toAccountId: to, frequency,
        interval: frequency === 'semimonthly' ? 1 : readCount(interval, 'Enter how often it repeats'),
        // Keep the original date unless it was changed, so a bill due on the 31st doesn't drift to the 28th.
        anchorDate: existing && due === existing.nextDue ? existing.anchorDate : due,
        endDate: ending === 'date' ? endDate : null,
        maxOccurrences: ending === 'count' ? readCount(count, 'Enter the number of payments') : null,
        autoPost,
      } as RuleInput;
      if (existing) updateRule(d, existing.id, input, day);
      else createRule(d, input, day);
    }, router.back);

  return (
    <Screen
      back
      title={existing ? 'Edit recurring bill' : 'Add recurring bill'}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label={existing ? 'Save changes' : 'Add recurring bill'} onPress={save} />
        </>
      }>
      <Segments
        value={type}
        options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }]}
        onChange={(next) => {
          setType(next);
          setCategoryId(null);
        }}
      />
      <AmountField value={amount} onChangeText={setAmount} />
      <TextField label="Name" value={name} onChangeText={setName} placeholder={type === 'income' ? 'Salary' : type === 'transfer' ? 'Monthly savings' : 'Internet, rent, Netflix'} />
      <DateField label="Next due date" value={due} onChange={setDue} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 2 }}>
          <SelectField label="Repeats" value={frequency} options={frequencyOptions} onChange={setFrequency} />
        </View>
        {frequency !== 'semimonthly' && (
          <View style={{ flex: 1 }}>
            <TextField label="Every" value={interval} onChangeText={setInterval} keyboardType="number-pad" maxLength={3} />
          </View>
        )}
      </View>
      {type !== 'transfer' && <Chips label="Category" value={categoryId} options={categoryOptions(categories)} onChange={setCategoryId} extra={<NewCategoryChip kind={type === 'income' ? 'income' : 'expense'} onCreated={(c) => setCategoryId(c.id)} />} />}
      {type !== 'income' && <SelectField label={type === 'transfer' ? 'From' : 'Paid from'} value={from} options={accountOptions(accounts)} onChange={setFromId} placeholder="Add an account first" />}
      {type !== 'expense' && <SelectField label={type === 'transfer' ? 'To' : 'Received in'} value={to} options={accountOptions(accounts)} onChange={setToId} placeholder="Add an account first" />}
      <Chips<Ending> label="Ends" value={ending} onChange={setEnding} options={[{ value: 'never', label: 'Never' }, { value: 'count', label: 'After a number of payments' }, { value: 'date', label: 'On a date' }]} />
      {ending === 'count' && <TextField label="Number of payments" value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={3} />}
      {ending === 'date' && <DateField label="Last date" value={endDate} onChange={setEndDate} placeholder="Choose a date" />}
      <SwitchRow label="Record it automatically" detail="For amounts that never change. Otherwise you confirm each one." value={autoPost} onChange={setAutoPost} />
      {existing && (
        <View style={{ gap: space.md }}>
          {existing.pausedAt ? (
            <Button label="Resume" kind="secondary" icon="play" onPress={() => submit((d, day) => resumeRule(d, existing.id, day), router.back)} />
          ) : (
            <Button label="Pause" kind="secondary" icon="pause" onPress={() => submit((d, day) => pauseRule(d, existing.id, day), router.back)} />
          )}
          <Button label="End this bill" kind="danger" icon="stop-circle-outline" onPress={() => setStopping(true)} />
        </View>
      )}
      <Confirm
        visible={stopping}
        title={`End ${existing?.name}?`}
        message="Upcoming dates are removed. Past payments stay in your records."
        action="End bill"
        cancel="Keep it"
        onClose={() => setStopping(false)}
        onConfirm={() => submit((d, day) => endRule(d, existing!.id, day), router.back)}
      />
    </Screen>
  );
}

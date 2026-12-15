import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { dueText } from '@/components/money-rows';
import { accountOptions } from '@/components/options';
import { colors } from '@/components/theme';
import { AmountField, Button, DateField, ErrorText, Screen, SelectField, SwitchRow, T } from '@/components/ui';
import { readAmount, useApp, useData, useSubmit } from '@/db/provider';
import { formatMoney, parseMoney, toAmountText } from '@/lib/money';
import { listAccounts } from '@/services/ledger';
import { getItem, payItem, skipItem, unskipItem } from '@/services/recurring';

export default function PayScreen() {
  const router = useRouter();
  const { db, today } = useApp();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const item = useData((d, day) => getItem(d, id, day));
  const accounts = useData((d) => listAccounts(d)).filter((a) => a.type !== 'payable' && a.type !== 'receivable');
  const { error, submit } = useSubmit();

  const [initial] = useState(() => getItem(db, id, today));
  const [amount, setAmount] = useState(initial ? toAmountText(initial.remaining) : '');
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [full, setFull] = useState(true);

  if (!item || item.status === 'paid' || item.status === 'skipped') {
    return (
      <Screen back title={item?.name ?? 'Bill'}>
        <T color={colors.muted}>{!item ? 'This bill no longer exists.' : item.status === 'paid' ? 'This is already paid.' : 'You skipped this one.'}</T>
        {item?.status === 'skipped' && <Button label="Undo skip" kind="secondary" onPress={() => submit((d) => unskipItem(d, id))} />}
      </Screen>
    );
  }

  const isDebt = item.debtAccountId !== null;
  const incoming = item.type === 'income' || item.fromAccountType === 'receivable';
  const usual = incoming ? item.toAccountId : item.fromAccountId;
  const account = accountId ?? accounts.find((a) => a.id === usual)?.id ?? accounts[0]?.id ?? null;
  const entered = parseMoney(amount);
  const differs = entered !== null && entered < item.remaining;

  return (
    <Screen
      back
      title={item.name}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button
            label={incoming ? 'Record money received' : 'Record payment'}
            onPress={() => submit((d) => payItem(d, id, { amount: readAmount(amount), date, accountId: account ?? undefined, settle: full && !isDebt }), router.back)}
          />
        </>
      }>
      <T color={item.isLate ? colors.danger : colors.muted}>
        {incoming ? dueText(item, today).replace(/^Due /, 'Expected ') : dueText(item, today)}
        {item.paid > 0 && `. ${formatMoney(item.paid, { trim: true })} paid so far`}
      </T>
      <AmountField value={amount} onChangeText={setAmount} />
      {differs && !isDebt && (
        <SwitchRow label="This is the full bill" detail={full ? 'It came in lower than expected' : `${formatMoney(item.remaining - entered, { trim: true })} will still be due`} value={full} onChange={setFull} />
      )}
      {differs && isDebt && <T color={colors.muted}>{formatMoney(item.remaining - entered, { trim: true })} of this payment will still be due.</T>}
      <SelectField label={incoming ? 'Received in' : 'Paid from'} value={account} options={accountOptions(accounts)} onChange={setAccountId} />
      <DateField value={date} onChange={setDate} />
      {!isDebt && item.paid === 0 && <Button label="Skip this one" kind="plain" onPress={() => submit((d) => skipItem(d, id), router.back)} />}
    </Screen>
  );
}

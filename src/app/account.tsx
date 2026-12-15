import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { accountTypeNames } from '@/components/options';
import { accountIcons, Button, Chips, ErrorText, Screen, TextField } from '@/components/ui';
import { readAmount, useApp, useSubmit } from '@/db/provider';
import type { AccountType } from '@/db/schema';
import { toAmountText } from '@/lib/money';
import { archiveAccount, createAccount, getAccount, restoreAccount, updateAccount } from '@/services/ledger';

const TYPES: AccountType[] = ['cash', 'ewallet', 'bank', 'savings', 'credit_card'];

export default function AccountScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { db } = useApp();
  const { error, submit } = useSubmit();
  const [existing] = useState(() => (id ? getAccount(db, Number(id)) : undefined));
  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<AccountType>(existing?.type ?? 'cash');
  const [balance, setBalance] = useState(existing ? toAmountText(existing.balance) : '');
  const isCard = type === 'credit_card';
  const original = existing ? toAmountText(existing.balance) : '';

  const save = () =>
    submit((d, today) => {
      const amount = readAmount(balance, 0) * (isCard ? -1 : 1) || 0;
      if (!existing) {
        createAccount(d, { name, type, openingBalance: amount, openedOn: today });
      } else if (balance === original) {
        updateAccount(d, existing.id, { name });
      } else {
        // Correcting the balance shifts the starting point; recorded transactions stay as they are.
        updateAccount(d, existing.id, { name, openingBalance: existing.openingBalance + amount - existing.balance });
      }
    }, router.back);

  return (
    <Screen
      back
      title={existing ? 'Edit account' : 'Add account'}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label={existing ? 'Save changes' : 'Add account'} onPress={save} />
        </>
      }>
      <TextField label="Name" value={name} onChangeText={setName} placeholder="GCash, BPI, wallet" autoFocus={!existing} />
      {!existing && (
        <Chips label="Type" value={type} onChange={setType} options={TYPES.map((value) => ({ value, label: accountTypeNames[value], icon: accountIcons[value] }))} />
      )}
      <TextField
        label={isCard ? 'Amount owed now' : 'Balance now'}
        money
        value={balance}
        onChangeText={setBalance}
        hint={existing ? 'Change this only if it doesn’t match your real balance.' : undefined}
      />
      {existing && !existing.archivedAt && (
        <>
          <Button label="See transactions" kind="secondary" icon="format-list-bulleted" onPress={() => router.push({ pathname: '/activity', params: { accountId: existing.id } })} />
          <Button label="Archive account" kind="danger" icon="archive-outline" onPress={() => submit((d) => archiveAccount(d, existing.id), router.back)} />
        </>
      )}
      {existing?.archivedAt && <Button label="Restore account" kind="secondary" onPress={() => submit((d) => restoreAccount(d, existing.id), router.back)} />}
    </Screen>
  );
}

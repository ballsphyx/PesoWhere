import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { NewCategoryChip } from '@/components/category-form';
import { accountOptions, categoryOptions } from '@/components/options';
import { AmountField, Button, Chips, Confirm, DateField, Empty, ErrorText, Screen, Segments, SelectField, TextField } from '@/components/ui';
import { readAmount, useApp, useData, useSubmit } from '@/db/provider';
import { toAmountText } from '@/lib/money';
import {
  createTransaction, deleteTransaction, getAccount, getTransaction, listAccounts, listCategories, listCategoriesByUse, listTransactions, updateTransaction,
  type TransactionInput, type TransactionType,
} from '@/services/ledger';

const TYPES: { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

export default function AddScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; transferTo?: string }>();
  const { db, today } = useApp();
  const { error, submit } = useSubmit();

  const [existing] = useState(() => (params.id ? getTransaction(db, Number(params.id)) : undefined));
  // Start with whatever was used last, so most entries need only an amount and a category.
  const [last] = useState(() => listTransactions(db, { limit: 30 }).find((t) => t.type === 'expense')?.fromAccountId ?? null);

  const [type, setType] = useState<TransactionType>(existing?.type ?? (params.transferTo ? 'transfer' : 'expense'));
  const [amount, setAmount] = useState(existing ? toAmountText(existing.amount) : '');
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? null);
  const [fromId, setFromId] = useState<number | null>(existing?.fromAccountId ?? null);
  const [toId, setToId] = useState<number | null>(existing?.toAccountId ?? (Number(params.transferTo) || null));
  const [date, setDate] = useState(existing?.date ?? today);
  const [note, setNote] = useState(existing?.note ?? '');
  const [deleting, setDeleting] = useState(false);

  const all = useData((d) => listAccounts(d));
  // Accounts this transaction already uses stay available, even if archived since.
  const current = useData((d) => [existing?.fromAccountId, existing?.toAccountId].flatMap((id) => (id ? (getAccount(d, id) ?? []) : [])));
  const accounts = [...all, ...current.filter((c) => !all.some((a) => a.id === c.id))];
  const everyday = accounts.filter((a) => !['payable', 'receivable'].includes(a.type) || current.some((c) => c.id === a.id));
  const payFrom = accounts.filter((a) => a.type !== 'receivable' || current.some((c) => c.id === a.id));

  const categories = useData((d) => {
    const active = listCategoriesByUse(d, type === 'income' ? 'income' : 'expense', today);
    const used = listCategories(d, undefined, { archived: true }).filter((c) => c.id === existing?.categoryId && c.kind === type);
    return [...active, ...used];
  });

  const from = fromId ?? everyday.find((a) => a.id === last)?.id ?? everyday[0]?.id ?? null;
  const to = toId ?? (type === 'transfer' ? everyday.find((a) => a.id !== from)?.id : (everyday.find((a) => a.type === 'bank') ?? everyday[0])?.id) ?? null;
  // Bills and debts decide the accounts of their own payments.
  const linked = !!existing && (!!existing.scheduledItemId || current.some((a) => a.type === 'payable' || a.type === 'receivable'));

  if (everyday.length === 0) {
    return (
      <Screen back title="Add transaction">
        <Empty icon="wallet-plus-outline" title="Add an account first" message="Every transaction moves money in or out of an account, such as your cash, GCash or bank." action="Add an account" onPress={() => router.push('/account')} />
      </Screen>
    );
  }

  const save = () =>
    submit((d) => {
      const input = { type, amount: readAmount(amount), date, note, fromAccountId: from, toAccountId: to, categoryId } as TransactionInput;
      if (existing) updateTransaction(d, existing.id, input);
      else createTransaction(d, input);
    }, router.back);

  return (
    <Screen
      back
      title={existing ? 'Edit transaction' : 'Add transaction'}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label={existing ? 'Save changes' : `Save ${type}`} onPress={save} />
        </>
      }>
      {!linked && (
        <Segments
          value={type}
          options={TYPES}
          onChange={(next) => {
            setType(next);
            setCategoryId(null);
          }}
        />
      )}
      <AmountField value={amount} onChangeText={setAmount} autoFocus={!existing} />
      {type !== 'transfer' && <Chips label="Category" value={categoryId} options={categoryOptions(categories)} onChange={setCategoryId} extra={<NewCategoryChip kind={type === 'income' ? 'income' : 'expense'} onCreated={(c) => setCategoryId(c.id)} />} />}
      {type !== 'income' && !linked && (
        <SelectField label={type === 'transfer' ? 'From' : 'Paid from'} value={from} options={accountOptions(type === 'expense' ? payFrom : everyday)} onChange={setFromId} />
      )}
      {type !== 'expense' && !linked && (
        <SelectField label={type === 'transfer' ? 'To' : 'Received in'} value={to} options={accountOptions(everyday)} onChange={setToId} />
      )}
      <DateField value={date} onChange={setDate} />
      <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional" maxLength={500} />
      {existing && <Button label="Delete transaction" kind="danger" icon="trash-can-outline" onPress={() => setDeleting(true)} />}
      <Confirm
        visible={deleting}
        title="Delete this transaction?"
        message="Your balances and budget will update as if it never happened."
        action="Delete"
        cancel="Keep it"
        onClose={() => setDeleting(false)}
        onConfirm={() => submit((d) => deleteTransaction(d, existing!.id), router.back)}
      />
    </Screen>
  );
}

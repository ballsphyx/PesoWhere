import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DueItem, TransactionItem } from '@/components/money-rows';
import { NewCategoryChip } from '@/components/category-form';
import { accountOptions, categoryOptions } from '@/components/options';
import { PaymentTrack } from '@/components/payment-track';
import { colors, radius, space } from '@/components/theme';
import { Button, Chips, Confirm, DateField, ErrorText, Screen, Section, SelectField, Sheet, T, TextField } from '@/components/ui';
import { readAmount, useApp, useData, useSubmit } from '@/db/provider';
import { formatMoney, toAmountText } from '@/lib/money';
import { addLateFee, deleteDebt, getDebt, payDebt } from '@/services/debts';
import { listAccounts, listCategories, listTransactions, SPENDABLE_TYPES } from '@/services/ledger';
import { listItems } from '@/services/recurring';

const peso = (amount: number) => formatMoney(amount, { trim: true });

export default function DebtScreen() {
  const router = useRouter();
  const { today } = useApp();
  const accountId = Number(useLocalSearchParams<{ id: string }>().id);
  const debt = useData((db, day) => getDebt(db, accountId, day));
  const accounts = useData((db) => listAccounts(db, { types: [...SPENDABLE_TYPES, 'credit_card', 'savings'] }));
  const fees = useData((db) => listCategories(db, 'expense'));
  const history = useData((db) => listTransactions(db, { accountId }));
  const upcoming = useData((db, day) => (debt?.ruleId ? listItems(db, day, { ruleId: debt.ruleId, openOnly: true }) : []));
  const { error, submit, clearError } = useSubmit();

  const [form, setForm] = useState<'pay' | 'fee' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [cashId, setCashId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const cash = cashId ?? accounts[0]?.id ?? null;
  const feeCategory = categoryId ?? fees.find((c) => c.icon === 'fees')?.id ?? null;

  if (!debt) {
    return (
      <Screen back title="Debt">
        <T color={colors.muted}>This debt was deleted.</T>
      </Screen>
    );
  }

  const iOwe = debt.direction === 'i_owe';
  const open = (which: 'pay' | 'fee') => {
    clearError();
    setAmount(which === 'pay' ? toAmountText(upcoming[0]?.remaining ?? debt.outstanding) : '');
    setDate(today);
    setForm(which);
  };
  const close = () => {
    clearError();
    setForm(null);
  };

  return (
    <Screen back title={debt.name} footer={debt.settled ? undefined : <Button label={iOwe ? 'Make a payment' : 'Record money received'} onPress={() => open('pay')} />}>
      <View style={styles.panel}>
        <View>
          <T color={colors.muted}>{debt.settled ? 'Settled' : iOwe ? 'You still owe' : `${debt.counterparty} still owes you`}</T>
          <T variant="hero" adjustsFontSizeToFit numberOfLines={1}>
            {peso(debt.outstanding)}
          </T>
        </View>
        <PaymentTrack debt={debt} />
        <T variant="small" color={colors.muted}>
          {peso(debt.paid)} paid of {peso(debt.totalPayable)}
          {debt.paymentsTotal !== null && `, ${debt.paymentsDone} of ${debt.paymentsTotal} payments`}
        </T>
        {debt.kind === 'installment' && debt.counterparty !== '' && <T color={colors.muted}>Owed to {debt.counterparty}</T>}
      </View>

      {upcoming.length > 0 && (
        <Section title="Coming up">
          <View>
            {upcoming.slice(0, 6).map((item) => (
              <DueItem key={item.id} item={item} />
            ))}
          </View>
          {upcoming.length > 6 && <T color={colors.muted}>And {upcoming.length - 6} more after that</T>}
        </Section>
      )}
      {history.length > 0 && (
        <Section title="History">
          <View>
            {history.map((t) => (
              <TransactionItem key={t.id} transaction={t} showDate />
            ))}
          </View>
        </Section>
      )}

      {form === null && <ErrorText>{error}</ErrorText>}
      <View style={{ gap: space.md }}>
        {iOwe && !debt.settled && <Button label="Add a late fee" kind="secondary" onPress={() => open('fee')} />}
        <Button label="Delete debt" kind="plain" onPress={() => setDeleting(true)} />
      </View>

      <Sheet visible={form === 'pay'} title={iOwe ? `Pay ${debt.name}` : `Money from ${debt.counterparty}`} onClose={close}>
        <TextField label="Payment amount" money value={amount} onChangeText={setAmount} />
        <SelectField label={iOwe ? 'Paid from' : 'Received in'} value={cash} options={accountOptions(accounts)} onChange={setCashId} />
        <DateField value={date} onChange={setDate} />
        <ErrorText>{error}</ErrorText>
        <Button label="Record payment" onPress={() => submit((db) => payDebt(db, accountId, { amount: readAmount(amount), date, cashAccountId: cash as number }), close)} />
      </Sheet>
      <Sheet visible={form === 'fee'} title="Add a late fee" onClose={close}>
        <TextField label="Fee amount" money value={amount} onChangeText={setAmount} />
        <Chips label="Category" value={feeCategory} options={categoryOptions(fees)} onChange={setCategoryId} extra={<NewCategoryChip kind="expense" onCreated={(c) => setCategoryId(c.id)} />} />
        <DateField value={date} onChange={setDate} />
        <ErrorText>{error}</ErrorText>
        <Button label="Add fee" onPress={() => submit((db) => addLateFee(db, accountId, { amount: readAmount(amount), date, categoryId: feeCategory as number }), close)} />
      </Sheet>
      <Confirm
        visible={deleting}
        title={`Delete ${debt.name}?`}
        message="Use this for debts added by mistake. Any cash it moved is undone. A debt with payments can’t be deleted."
        action="Delete"
        cancel="Keep it"
        onClose={() => setDeleting(false)}
        onConfirm={() => submit((db) => deleteDebt(db, accountId), router.back)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, borderRadius: radius.panel, padding: space.lg, gap: space.md },
});

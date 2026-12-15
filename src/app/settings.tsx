import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { colors, space } from '@/components/theme';
import { Button, Confirm, ErrorText, Icon, Row, Screen, Section, SwitchRow, T } from '@/components/ui';
import { useApp, useData } from '@/db/provider';
import { canUndoRestore, pickBackup, restoreBackup, shareBackup, shareCsv, undoRestore } from '@/device/backup';
import { canLock, unlock } from '@/device/lock';
import { allowReminders } from '@/device/reminders';
import { relativeDate } from '@/lib/dates';
import { AppError } from '@/lib/validation';
import { getSetting, setSetting, type SettingKey } from '@/services/settings';

export default function SettingsScreen() {
  const router = useRouter();
  const { db, today, refresh } = useApp();
  const read = (key: SettingKey) => getSetting(db, key);
  const lastBackup = useData(() => read('last_backup_at'));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [restoring, setRestoring] = useState<Uint8Array | null>(null);

  const run = async (task: () => Promise<void>) => {
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      await task();
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e);
      setError(e instanceof AppError ? e.message : 'That didn’t work. Your data is unchanged. Try again.');
    } finally {
      setBusy(false);
      refresh();
    }
  };
  const save = (key: SettingKey, on: boolean) => setSetting(db, key, on ? 'yes' : 'no');

  const changeLock = (on: boolean) =>
    run(async () => {
      if (on && !(await canLock())) throw new AppError('Set up a fingerprint, PIN or pattern in your phone’s settings first');
      // Checking both ways stops someone else from turning the lock off.
      if (await unlock()) save('lock_enabled', on);
    });

  const changeReminders = (on: boolean) =>
    run(async () => {
      if (on && !(await allowReminders())) throw new AppError('Notifications are blocked. Allow them for PesoWhere in your phone’s settings.');
      save('reminders_enabled', on);
    });

  return (
    <Screen back title="Settings">
      <ErrorText>{error}</ErrorText>
      {done && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <Icon name="check-circle" size={20} color={colors.good} />
          <T color={colors.good}>{done}</T>
        </View>
      )}
      <Section title="Backup">
        <T color={colors.muted}>
          Your records exist only on this phone. Save a copy somewhere else, such as Google Drive. {lastBackup ? `Last backup: ${relativeDate(lastBackup, today)}.` : 'You haven’t backed up yet.'}
        </T>
        <View style={{ gap: space.md }}>
          <Button label="Back up now" icon="cloud-upload-outline" disabled={busy} onPress={() => run(async () => { await shareBackup(); setAsking(true); })} />
          <Button label="Restore a backup" kind="secondary" icon="backup-restore" disabled={busy} onPress={() => run(async () => setRestoring(await pickBackup()))} />
          {canUndoRestore() && (
            <Button label="Undo the last restore" kind="secondary" disabled={busy} onPress={() => run(async () => { await undoRestore(); setDone('Your earlier data is back'); })} />
          )}
          <Button label="Export transactions as CSV" kind="secondary" icon="file-delimited-outline" disabled={busy} onPress={() => run(shareCsv)} />
        </View>
      </Section>
      <Section title="On this phone">
        <SwitchRow label="Remind me about bills" detail="At 9 in the morning, the day before and the day it’s due" value={read('reminders_enabled') === 'yes'} onChange={changeReminders} />
        <SwitchRow label="Lock the app" detail="Ask for your fingerprint or PIN" value={read('lock_enabled') === 'yes'} onChange={changeLock} />
      </Section>
      <Section title="Set up">
        <View>
          <Row title="Categories" chevron left={<Icon name="shape-outline" color={colors.gold} />} onPress={() => router.push('/categories')} />
          <Row title="Accounts" chevron left={<Icon name="wallet-outline" color={colors.gold} />} onPress={() => router.push('/accounts')} />
        </View>
      </Section>

      <Confirm
        visible={asking}
        title="Did the backup save?"
        message="Android doesn’t tell the app, so confirm the file reached Drive or wherever you sent it."
        action="Yes, it’s saved"
        cancel="No"
        danger={false}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setSetting(db, 'last_backup_at', today);
          setDone('Backed up');
          refresh();
        }}
      />
      <Confirm
        visible={restoring !== null}
        title="Replace everything with this backup?"
        message="What’s in the app now is replaced. A copy is kept on this phone, so you can undo it."
        action="Replace"
        onClose={() => setRestoring(null)}
        onConfirm={() => run(async () => { await restoreBackup(restoring!); setDone('Backup restored'); })}
      />
    </Screen>
  );
}

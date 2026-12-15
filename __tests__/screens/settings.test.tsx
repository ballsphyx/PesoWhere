import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import ReportsScreen from '@/app/reports';
import SettingsScreen from '@/app/settings';
import * as backup from '@/device/backup';
import * as lock from '@/device/lock';
import * as reminders from '@/device/reminders';
import { AppError } from '@/lib/validation';
import { createTransaction } from '@/services/ledger';
import { getSetting } from '@/services/settings';

import { createSeededDb } from '../helpers/db';
import { renderWithDb, TODAY } from '../helpers/render';
import { resetRouter } from '../helpers/router';

jest.mock('expo-router', () => jest.requireActual('../helpers/router').routerMock);
jest.mock('@/device/backup', () => ({ shareBackup: jest.fn(), shareCsv: jest.fn(), pickBackup: jest.fn(), restoreBackup: jest.fn(), undoRestore: jest.fn(), canUndoRestore: jest.fn(() => false) }));
jest.mock('@/device/lock', () => ({ canLock: jest.fn(), unlock: jest.fn() }));
jest.mock('@/device/reminders', () => ({ allowReminders: jest.fn() }));

beforeEach(() => {
  resetRouter();
  jest.clearAllMocks();
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const toggle = async (name: string, value: boolean) => {
  await fireEvent(screen.getByRole('switch', { name }), 'valueChange', value);
  await act(async () => {});
};

describe('backup', () => {
  it('counts as backed up only after the user says the file was saved', async () => {
    const { db } = createSeededDb();
    await renderWithDb(db, <SettingsScreen />);
    await press('Back up now');
    await waitFor(() => expect(screen.getByText('Did the backup save?')).toBeOnTheScreen());
    expect(getSetting(db, 'last_backup_at')).toBeNull();
    await press('No');
    expect(getSetting(db, 'last_backup_at')).toBeNull();
    await press('Back up now');
    await waitFor(() => expect(screen.getByText('Did the backup save?')).toBeOnTheScreen());
    await press('Yes, it’s saved');
    expect(getSetting(db, 'last_backup_at')).toBe(TODAY);
  });

  it('replaces data only after confirming', async () => {
    jest.mocked(backup.pickBackup).mockResolvedValue(new Uint8Array([1]));
    await renderWithDb(createSeededDb().db, <SettingsScreen />);
    await press('Restore a backup');
    await waitFor(() => expect(screen.getByText('Replace everything with this backup?')).toBeOnTheScreen());
    expect(backup.restoreBackup).not.toHaveBeenCalled();
    await press('Replace');
    await waitFor(() => expect(screen.getByText('Backup restored')).toBeOnTheScreen());
  });

  it('explains why a file can’t be restored', async () => {
    jest.mocked(backup.pickBackup).mockResolvedValue(new Uint8Array([1]));
    jest.mocked(backup.restoreBackup).mockRejectedValue(new AppError('That file isn’t a PesoWhere backup'));
    await renderWithDb(createSeededDb().db, <SettingsScreen />);
    await press('Restore a backup');
    await waitFor(() => screen.getByText('Replace everything with this backup?'));
    await press('Replace');
    await waitFor(() => expect(screen.getByText('That file isn’t a PesoWhere backup')).toBeOnTheScreen());
  });

  it('does nothing when no file is chosen', async () => {
    jest.mocked(backup.pickBackup).mockResolvedValue(null);
    await renderWithDb(createSeededDb().db, <SettingsScreen />);
    await press('Restore a backup');
    await act(async () => {});
    expect(screen.queryByText('Replace everything with this backup?')).toBeNull();
  });
});

describe('app lock', () => {
  it('turns on only after a successful unlock', async () => {
    const { db } = createSeededDb();
    jest.mocked(lock.canLock).mockResolvedValue(true);
    jest.mocked(lock.unlock).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await renderWithDb(db, <SettingsScreen />);
    await toggle('Lock the app', true);
    expect(getSetting(db, 'lock_enabled')).not.toBe('yes');
    await toggle('Lock the app', true);
    expect(getSetting(db, 'lock_enabled')).toBe('yes');
  });

  it('explains what to do when the phone has no lock', async () => {
    const { db } = createSeededDb();
    jest.mocked(lock.canLock).mockResolvedValue(false);
    await renderWithDb(db, <SettingsScreen />);
    await toggle('Lock the app', true);
    expect(screen.getByText(/Set up a fingerprint, PIN or pattern/)).toBeOnTheScreen();
    expect(getSetting(db, 'lock_enabled')).not.toBe('yes');
  });
});

describe('reminders', () => {
  it('stays off when notifications are blocked, and says how to fix it', async () => {
    const { db } = createSeededDb();
    jest.mocked(reminders.allowReminders).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await renderWithDb(db, <SettingsScreen />);
    await toggle('Remind me about bills', true);
    expect(screen.getByText(/Notifications are blocked/)).toBeOnTheScreen();
    expect(getSetting(db, 'reminders_enabled')).not.toBe('yes');
    await toggle('Remind me about bills', true);
    expect(getSetting(db, 'reminders_enabled')).toBe('yes');
  });
});

describe('reports', () => {
  it('shows spending for the chosen period', async () => {
    const { db, cash, food } = createSeededDb();
    const spend = (amount: number, date: string) => createTransaction(db, { type: 'expense', amount, date, fromAccountId: cash.id, categoryId: food.id, note: null });
    spend(123400, '2026-12-02');
    spend(55500, '2026-11-02');
    await renderWithDb(db, <ReportsScreen />);
    expect(screen.getByLabelText('Food, ₱1,234, 100%')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Last month' }));
    expect(screen.getByLabelText('Food, ₱555, 100%')).toBeOnTheScreen();
  });

  it('says so when there is nothing to show', async () => {
    await renderWithDb(createSeededDb().db, <ReportsScreen />);
    expect(screen.getByText('No spending in this period.')).toBeOnTheScreen();
  });
});

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import type { Db } from './types';

import { today as currentDay, type DateString } from '@/lib/dates';
import { parseMoney } from '@/lib/money';
import { AppError } from '@/lib/validation';
import { syncSchedule } from '@/services/recurring';

type Data = { db: Db; today: DateString; refresh: () => void };
const DataContext = createContext<Data | null>(null);

type Props = {
  db: Db;
  /** Fixed date for tests. */
  today?: DateString;
  /** Called after every change, e.g. to update reminders. */
  onChange?: (db: Db, today: DateString) => void;
  children: ReactNode;
};

export function DataProvider({ db, today: fixedDay, onChange, children }: Props) {
  const [day, setDay] = useState(fixedDay ?? currentDay());
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (fixedDay) return;
    // The app may stay open overnight, so look again whenever it comes back to the front.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = currentDay();
      syncSchedule(db, now);
      setDay(now);
      refresh();
    });
    return () => subscription.remove();
  }, [db, fixedDay, refresh]);

  useEffect(() => onChange?.(db, day), [db, day, version, onChange]);

  // `version` is a dependency so every screen reads again after a change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ db, today: day, refresh }), [db, day, refresh, version]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useApp(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error('DataProvider is missing');
  return data;
}

/** Reads from the database, and again after every change. */
export function useData<T>(read: (db: Db, today: DateString) => T): T {
  const { db, today } = useApp();
  return read(db, today);
}

/** Runs a change. Problems the user can fix come back as `error`; nothing is saved. */
export function useSubmit() {
  const { db, today, refresh } = useApp();
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const submit = (change: (db: Db, today: DateString) => void, after?: () => void) => {
    try {
      change(db, today);
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e);
      setError(e instanceof AppError ? { message: e.message, field: e.field } : { message: 'That couldn’t be saved. Nothing was changed.' });
      return;
    }
    setError(null);
    refresh();
    after?.();
  };
  return { error: error?.message ?? null, submit, clearError: () => setError(null) };
}

/** Reads an amount field. An empty field is an error unless `empty` gives it a value. */
export function readAmount(text: string, empty?: number): number {
  if (!text.trim() && empty !== undefined) return empty;
  const amount = parseMoney(text);
  if (amount === null) throw new AppError('Enter a valid amount', 'amount');
  return amount;
}

export function readCount(text: string, message: string, empty?: number): number {
  if (!text.trim() && empty !== undefined) return empty;
  if (!/^\d{1,4}$/.test(text.trim())) throw new AppError(message);
  return Number(text);
}

import type { ScheduledRow } from './recurring';

import { addDays, dateParts } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

const HOUR = 9;
/** Android limits how many alarms an app may hold. */
const MAX_REMINDERS = 50;

export type Reminder = { itemId: number; title: string; body: string; date: Date };
type Item = Pick<ScheduledRow, 'id' | 'name' | 'dueDate' | 'remaining' | 'type' | 'autoPost'>;

const morningOf = (date: string) => {
  const { year, month, day } = dateParts(date);
  return new Date(year, month - 1, day, HOUR);
};

export function planReminders(items: Item[], now: Date): Reminder[] {
  return items
    .filter((item) => item.remaining > 0 && !item.autoPost && item.type !== 'income')
    .flatMap((item) => {
      const body = formatMoney(item.remaining, { trim: true });
      return [
        { itemId: item.id, title: `${item.name} is due tomorrow`, body, date: morningOf(addDays(item.dueDate, -1)) },
        { itemId: item.id, title: `${item.name} is due today`, body, date: morningOf(item.dueDate) },
      ];
    })
    .filter((reminder) => reminder.date > now)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, MAX_REMINDERS);
}

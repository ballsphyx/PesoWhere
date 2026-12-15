/**
 * Calendar dates are "YYYY-MM-DD" strings, which also sort correctly as text.
 * Arithmetic runs in UTC so daylight saving can't shift a day; only
 * `toDateString` reads the device's local clock.
 */
export type DateString = string;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');
const build = (year: number, month: number, day: number): DateString =>
  `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;

export function dateParts(date: DateString) {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

const toUtc = (date: DateString) => {
  const { year, month, day } = dateParts(date);
  return Date.UTC(year, month - 1, day);
};

const fromUtc = (ms: number): DateString => {
  const d = new Date(ms);
  return build(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};

export function toDateString(date: Date): DateString {
  return build(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export const today = (): DateString => toDateString(new Date());

export function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(toUtc(value)) === value;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Builds a date, using the month's last day when `day` is past it. */
export function clampedDate(year: number, month: number, day: number): DateString {
  return build(year, month, Math.min(day, daysInMonth(year, month)));
}

export function addDays(date: DateString, days: number): DateString {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

export function addMonths(date: DateString, months: number): DateString {
  const { year, month, day } = dateParts(date);
  const index = year * 12 + (month - 1) + months;
  return clampedDate(Math.floor(index / 12), (index % 12) + 1, day);
}

export function daysBetween(from: DateString, to: DateString): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** 0 = Sunday. */
export const weekday = (date: DateString): number => new Date(toUtc(date)).getUTCDay();

export const startOfMonth = (date: DateString): DateString => `${date.slice(0, 7)}-01`;

export function endOfMonth(date: DateString): DateString {
  const { year, month } = dateParts(date);
  return build(year, month, daysInMonth(year, month));
}

export function formatDate(date: DateString, reference: DateString = today()): string {
  const { year, month, day } = dateParts(date);
  const short = `${MONTHS[month - 1]} ${day}`;
  return year === dateParts(reference).year ? short : `${short}, ${year}`;
}

export function formatMonth(date: DateString): string {
  const { year, month } = dateParts(date);
  return `${MONTHS[month - 1]} ${year}`;
}

export function formatRange(start: DateString, end: DateString): string {
  const a = dateParts(start);
  const b = dateParts(end);
  const from = `${MONTHS[a.month - 1]} ${a.day}`;
  if (start === end) return from;
  return start.slice(0, 7) === end.slice(0, 7) ? `${from}–${b.day}` : `${from} – ${MONTHS[b.month - 1]} ${b.day}`;
}

/** "Today", "Tomorrow", "Yesterday" or a short date. */
export function relativeDate(date: DateString, reference: DateString = today()): string {
  const diff = daysBetween(reference, date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return formatDate(date, reference);
}

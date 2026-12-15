import {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  formatDate,
  formatRange,
  isValidDate,
  startOfMonth,
  toDateString,
} from '@/lib/dates';

describe('toDateString', () => {
  it('uses the local calendar day, even just after midnight', () => {
    // toISOString() would give the previous day anywhere east of Greenwich
    expect(toDateString(new Date(2026, 11, 16, 0, 5))).toBe('2026-12-16');
    expect(toDateString(new Date(2026, 0, 1, 23, 59))).toBe('2026-01-01');
  });
});

describe('isValidDate', () => {
  it.each(['2026-12-15', '2028-02-29'])('accepts %s', (d) => expect(isValidDate(d)).toBe(true));
  it.each(['2026-02-29', '2026-13-01', '2026-1-1', '15/12/2026', '', '2026-04-31'])('rejects "%s"', (d) =>
    expect(isValidDate(d)).toBe(false),
  );
});

describe('date arithmetic', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('clamps months to the last day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-03-15', -4)).toBe('2025-11-15');
  });

  it('counts days between dates', () => {
    expect(daysBetween('2026-12-16', '2026-12-31')).toBe(15);
    expect(daysBetween('2026-12-31', '2026-12-16')).toBe(-15);
  });

  it('finds month boundaries', () => {
    expect(startOfMonth('2026-02-14')).toBe('2026-02-01');
    expect(endOfMonth('2026-02-14')).toBe('2026-02-28');
  });
});

describe('formatting', () => {
  it('shows the year only when it differs from the reference date', () => {
    expect(formatDate('2026-12-20', '2026-12-15')).toBe('Dec 20');
    expect(formatDate('2027-01-05', '2026-12-15')).toBe('Jan 5, 2027');
  });

  it('shortens ranges within one month', () => {
    expect(formatRange('2026-12-16', '2026-12-31')).toBe('Dec 16–31');
    expect(formatRange('2026-11-30', '2026-12-14')).toBe('Nov 30 – Dec 14');
  });
});

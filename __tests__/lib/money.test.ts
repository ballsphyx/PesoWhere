import { formatMoney, parseMoney, splitEvenly } from '@/lib/money';

describe('parseMoney', () => {
  it.each([
    ['0', 0],
    ['1', 100],
    ['1234.5', 123450],
    ['1,234.50', 123450],
    ['₱ 1,234.56', 123456],
    ['.75', 75],
    ['5.', 500],
    // 1.15 * 100 and 19.99 * 100 are wrong in floating point
    ['1.15', 115],
    ['19.99', 1999],
    ['999999999.99', 99999999999],
  ])('reads %s as %i centavos', (text, expected) => {
    expect(parseMoney(text)).toBe(expected);
  });

  it.each(['', '  ', '.', 'abc', '1.234', '1.2.3', '-5', '1e5', '₱', '12abc', '99999999999999999999'])(
    'rejects "%s"',
    (text) => {
      expect(parseMoney(text)).toBeNull();
    },
  );
});

describe('formatMoney', () => {
  it.each([
    [0, '₱0.00'],
    [5, '₱0.05'],
    [123450, '₱1,234.50'],
    [100000000, '₱1,000,000.00'],
    [-123456, '-₱1,234.56'],
  ])('formats %i as %s', (centavos, expected) => {
    expect(formatMoney(centavos)).toBe(expected);
  });

  it('can drop empty centavos, but never real ones', () => {
    expect(formatMoney(110000, { trim: true })).toBe('₱1,100');
    expect(formatMoney(110050, { trim: true })).toBe('₱1,100.50');
  });

  it('can show a plus sign for money in', () => {
    expect(formatMoney(5000, { sign: true })).toBe('+₱50.00');
    expect(formatMoney(-5000, { sign: true })).toBe('-₱50.00');
    expect(formatMoney(0, { sign: true })).toBe('₱0.00');
  });
});

describe('splitEvenly', () => {
  it('puts the remainder in the last part so the parts add up exactly', () => {
    expect(splitEvenly(100000, 3)).toEqual([33333, 33333, 33334]);
    expect(splitEvenly(1200, 4)).toEqual([300, 300, 300, 300]);
  });

  it('rejects impossible splits', () => {
    expect(() => splitEvenly(100, 0)).toThrow();
    expect(() => splitEvenly(2, 3)).toThrow();
  });
});

/** All money in the app is an integer number of centavos. */

const MAX_PESO_DIGITS = 10;

/** Reads what the user typed. Returns null when it isn't a valid, non-negative amount. */
export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[₱,\s]/g, '');
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const [, pesos, centavos = ''] = match;
  if (!pesos && !centavos) return null;
  if (pesos.length > MAX_PESO_DIGITS) return null;
  return Number(pesos || '0') * 100 + Number(centavos.padEnd(2, '0'));
}

type FormatOptions = {
  /** Drop ".00" (but keep real centavos). */
  trim?: boolean;
  /** Put "+" in front of positive amounts. */
  sign?: boolean;
};

export function formatMoney(centavos: number, { trim = false, sign = false }: FormatOptions = {}): string {
  const absolute = Math.abs(centavos);
  const pesos = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  const cents = absolute % 100;
  const prefix = centavos < 0 ? '-' : sign && centavos > 0 ? '+' : '';
  const suffix = trim && cents === 0 ? '' : `.${String(cents).padStart(2, '0')}`;
  return `${prefix}₱${pesos}${suffix}`;
}

/** The plain number to put back into an amount field. */
export function toAmountText(centavos: number): string {
  return formatMoney(Math.abs(centavos), { trim: true }).slice(1);
}

/** Splits a total into equal parts; the last part takes the remainder so the sum is exact. */
export function splitEvenly(total: number, parts: number): number[] {
  if (!Number.isInteger(parts) || parts < 1 || total < parts) {
    throw new Error(`Cannot split ${total} into ${parts} parts`);
  }
  const each = Math.floor(total / parts);
  const result = new Array<number>(parts).fill(each);
  result[parts - 1] = total - each * (parts - 1);
  return result;
}

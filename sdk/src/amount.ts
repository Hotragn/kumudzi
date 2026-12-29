/** Stellar assets use seven decimals. */
export const UNIT = 10_000_000n;

/** Reads "12.5" as 125000000n. Throws on anything that is not a plain positive number. */
export function parseAmount(text: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(text.trim().replaceAll(',', ''));
  if (!match) throw new Error(`"${text}" is not an amount with up to 7 decimals`);
  return BigInt(match[1]!) * UNIT + BigInt((match[2] ?? '').padEnd(7, '0'));
}

/** Writes 125000000n as "12.50", keeping at least `decimals` places and dropping no digits. */
export function formatAmount(value: bigint, decimals = 2): string {
  const sign = value < 0n ? '-' : '';
  const size = value < 0n ? -value : value;
  const whole = (size / UNIT).toString().replace(/\B(?=(\d{3})+$)/g, ',');
  const fraction = (size % UNIT).toString().padStart(7, '0').replace(/0+$/, '').padEnd(decimals, '0');
  return sign + whole + (fraction ? `.${fraction}` : '');
}

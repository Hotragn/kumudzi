import type { Asset } from '@stellar/stellar-sdk';
import { formatAmount } from '@kumudzi/sdk';

const SYMBOLS: Record<string, string> = { USDpractice: '$', USDC: '$', GBPpractice: '£' };

export function money(amount: bigint, asset: Asset): string {
  const symbol = SYMBOLS[asset.getCode()];
  return symbol ? symbol + formatAmount(amount) : `${formatAmount(amount)} ${asset.getCode()}`;
}

export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

export const count = (n: number | bigint, one: string, many = `${one}s`) => `${n} ${Number(n) === 1 ? one : many}`;

export function span(seconds: number): string {
  if (seconds < 90) return count(Math.max(0, Math.ceil(seconds)), 'second');
  if (seconds < 5400) return count(Math.round(seconds / 60), 'minute');
  if (seconds < 172_800) return count(Math.round(seconds / 3600), 'hour');
  return count(Math.round(seconds / 86_400), 'day');
}

const DATE = { day: 'numeric', month: 'short', year: 'numeric' } as const;

export const day = (seconds: number | bigint) => new Date(Number(seconds) * 1000).toLocaleDateString('en-GB', DATE);

/** A calendar date such as a birth date, which is the same day everywhere. */
export const calendarDay = (date: string) => new Date(date).toLocaleDateString('en-GB', { ...DATE, timeZone: 'UTC' });

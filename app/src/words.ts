/** Turns what the contract says into what people say. */
import { UnknownOutcomeError, formatAmount } from '@kumudzi/sdk';
import type { Asset } from '@stellar/stellar-sdk';

const SYMBOLS: Record<string, string> = { USDpractice: '$', USDC: '$', GBPpractice: '£' };

/** "$25" for a whole amount and "$25.50" for any other. */
export function money(amount: bigint, asset: Asset): string {
  const figure = formatAmount(amount).replace(/\.00$/, '');
  const symbol = SYMBOLS[asset.getCode()];
  return symbol ? symbol + figure : `${figure} ${asset.getCode()}`;
}

export const count = (n: number | bigint, one: string, many = `${one}s`) =>
  `${Number(n).toLocaleString('en')} ${Number(n) === 1 ? one : many}`;

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** A small number inside a sentence. */
export const spell = (n: number) => SMALL[n] ?? n.toLocaleString('en');

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const first = (name: string) => name.split(' ')[0]!;

/** "Ruth", "Ruth and Daniel", "Ruth, Daniel and Mercy" */
export const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? 'Nobody') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** "Ruth's", or "your" for you. */
export const possessive = (name: string) => (name === 'You' ? 'your' : `${name}’s`);

export function span(seconds: number): string {
  if (seconds === 60) return '1 minute';
  if (seconds < 90) return count(Math.max(1, Math.ceil(seconds)), 'second');
  if (seconds < 5400) return count(Math.round(seconds / 60), 'minute');
  if (seconds === 86_400) return '1 day';
  if (seconds < 172_800) return count(Math.round(seconds / 3600), 'hour');
  return count(Math.round(seconds / 86_400), 'day');
}

export function ago(then: Date): string {
  const seconds = (Date.now() - then.getTime()) / 1000;
  if (seconds < 60) return 'just now';
  return seconds < 3600 ? `${count(Math.floor(seconds / 60), 'minute')} ago` : `${span(seconds)} ago`;
}

const DATE = { day: 'numeric', month: 'long', year: 'numeric' } as const;
export const day = (seconds: number | bigint) => new Date(Number(seconds) * 1000).toLocaleDateString('en-GB', DATE);
/** A calendar date such as a birth date, which is the same day everywhere. */
export const calendarDay = (date: string) => new Date(date).toLocaleDateString('en-GB', { ...DATE, timeZone: 'UTC' });

const NO_NETWORK = 'We could not reach the network. Check your connection and try again.';

/** The contract's own messages, for the people who use a fund. */
const ANSWERS: [RegExp, string][] = [
  [/owner of the book can do/i, 'Only the person whose money it is can take it out.'],
  [/cannot approve a claim that pays them/i, 'You cannot confirm a request that pays you or your own family.'],
  [/does not have enough approvals/i, 'Not enough people have confirmed this yet.'],
  [/already has a book/i, 'You are already in this fund.'],
  [/does not have that many stamps/i, 'You do not have that much in the fund.'],
  [/already in the book/i, 'This person is already covered.'],
  [/between 1 and 12 people/i, 'One family can cover up to 12 people.'],
  [/still in the waiting period/i, 'This person had not been covered for long enough on that date.'],
  [/had no stamps on the date/i, 'This family had no money in the fund on that date.'],
  [/funeral has already been paid/i, 'The fund has already paid for this funeral.'],
  [/date of death is in the future/i, 'The date of death is in the future.'],
  [/already answered/i, 'You have already answered this.'],
  [/no longer waiting for an answer/i, 'This request is already closed.'],
  [/officers have to admit/i, 'Two of the people who confirm have to let you in first.'],
  [/members still have time to object/i, 'People still have time to say that something is wrong.'],
  [/only members who are covered/i, 'Only families who are covered can do this.'],
  [/notice is still running/i, 'You asked for your money, and the waiting time is still running.'],
  [/notice is over/i, 'Your money is ready. Collect it first.'],
  [/book is leaving/i, 'This family asked for all of its money back. They have to leave it in before more can go in.'],
  [/nobody has asked for money back/i, 'Nobody asked for this money back.'],
  [/this money waits until there was time/i, 'A death was just confirmed. Your money waits until there was time to pay for that funeral.'],
  [/cannot read all names/i, 'This device does not know everybody in your family yet. Open the fund’s invitation again first.'],
  [/encrypted names take more/i, 'These names are too long. Shorten them.'],
  [/reported too often/i, 'This has been reported too often. Ask one of the people who confirm to report it.'],
  [/cannot pay itself/i, 'The money cannot go to the fund itself. Use the account of a person or a funeral home.'],
  [/nothing to pay/i, 'Nobody has money in the fund, so there is nothing to pay.'],
  [/enough lumens/i, 'This account has too little left for the network fee.'],
  // A second transaction was made while the first was still on its way, for example after a reload.
  [/txBadSeq/, 'Something from this account was still on its way. Look at the fund before you try again.'],
  [/refused the transaction|ran out of time|failed, transaction|^Transaction \w+ failed/i, 'The network did not take this, and nothing was sent. Try again.'],
  [/trustline|balance is not sufficient|resulting balance|insufficient/i, 'This account does not have enough money for that.'],
  [/Invalid contract ID|not lead to a Kumudzi|Contract data not found|is not a contract/i, 'This link does not lead to a Kumudzi fund.'],
  [/Unsupported address type|invalid checksum/i, 'That account code has a typing mistake. Copy it again.'],
  // The SDK also says this about an account it could not ask for.
  [/Account not found|Failed to fetch|Network ?Error|Load failed|timeout of|timed out|^cancell?ed$|aborted/i, NO_NETWORK],
];

export function messageOf(cause: unknown): string {
  if (cause instanceof UnknownOutcomeError) {
    return 'The network has not answered yet. This may still go through, so wait a minute before you try again.';
  }
  // A reply that was cut off, for example because the phone went to sleep.
  if (cause instanceof TypeError || cause instanceof SyntaxError) return NO_NETWORK;
  // The device asked for a fingerprint, and it was refused or took too long. Browsers do not say which.
  if ((cause as Error | null)?.name === 'NotAllowedError') return 'Your device did not confirm that it was you. Try again.';
  const text = String((cause as { message?: string } | null)?.message ?? cause);
  return ANSWERS.find(([pattern]) => pattern.test(text))?.[1] ?? text.split('\n')[0]!.replace(/^Error: /, '');
}

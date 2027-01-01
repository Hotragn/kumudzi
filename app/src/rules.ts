/** What a fund's figures mean for the people in it. Nothing here touches the page or the network. */
import { collectable, type Book, type Claim, type PersonDetails, type Report, type Rules, type Totals } from '@kumudzi/sdk';

/** When the first person in this family is covered, in seconds. Nothing if nobody is left to cover. */
export function coveredFrom({ people }: Pick<Book, 'people'>, { waiting }: Pick<Rules, 'waiting'>): number | undefined {
  const starts = people.filter(({ buried }) => !buried).map(({ since }) => Number(since + waiting));
  return starts.length ? Math.min(...starts) : undefined;
}

/**
 * Whether a request pays this account or comes from its family. The contract does
 * not let such a person confirm it.
 */
export const isInvolved = (address: string, { report }: { report: Pick<Report, 'book' | 'director' | 'family'> }, books: Map<string, Book>) =>
  [report.book, books.get(report.book)?.owner, report.director, report.family].includes(address);

const NOON = 43_200;

/** The day on this device's calendar, as a form wants it. */
export const calendar = (now: Date) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

/**
 * A day of death as the contract stores it, in seconds. Today is the present
 * moment, because the contract refuses the future. An earlier day is its noon in
 * UTC, which `dayOfDeath` knows again.
 */
export const secondsOfDeath = (date: string, today: string, now: bigint): bigint => {
  const noon = BigInt(Date.parse(date) / 1000 + NOON);
  return date === today || noon > now ? now : noon;
};

/** The day somebody died, the same one everywhere if it was given as a day. */
export const dayOfDeath = (died: bigint): string => {
  const moment = new Date(Number(died) * 1000);
  return Number(died % 86_400n) === NOON ? moment.toISOString().slice(0, 10) : calendar(moment);
};

export const isSamePerson = (a: PersonDetails, b: PersonDetails) => a.born === b.born && plain(a.name) === plain(b.name);
const plain = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

export type RequestState = 'asking' | 'waiting' | 'ready' | 'refused' | 'paid' | 'settled';

/** Where a request stands. `settled` means that another request already paid for this death. */
export function stateOf(claim: Claim, { rules, books, now }: { rules: Pick<Rules, 'window'>; books: Map<string, Book>; now: number }): RequestState {
  const { stage, report } = claim;
  if (stage.tag === 'Paid') return 'paid';
  if (books.get(report.book)?.people[report.person]?.buried) return 'settled';
  if (stage.tag === 'Stopped') return 'refused';
  if (stage.tag === 'Reported') return 'asking';
  return now < Number(stage.values[0] + rules.window) ? 'waiting' : 'ready';
}

/** Money that a family asked back and that has not returned yet. */
export interface Asked {
  /** How many funerals' worth comes back, if none happens before. */
  back: number;
  /** When the notice is over, in seconds. */
  ends: number;
  /** When they can collect it. Later than that, if a death was confirmed before. */
  ready: number;
  /** All of it, so that the family is not covered after that. */
  leaving: boolean;
}

export function askedOf(
  { notice }: Pick<Book, 'notice'>,
  left: number,
  { totals, rules }: { totals: Pick<Totals, 'held_until'>; rules: Pick<Rules, 'window'> },
): Asked | undefined {
  const back = left - notice.keep;
  return notice.ends > 0n && back > 0 ? { back, ends: Number(notice.ends), ready: Number(collectable(notice, totals, rules)), leaving: notice.keep === 0 } : undefined;
}

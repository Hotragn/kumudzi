/** What a fund's figures mean for the people in it. Nothing here touches the page or the network. */
import { collectable, type Book, type Claim, type Rules, type Totals } from '@kumudzi/sdk';

/** When the first person in this family is covered, in seconds. Nothing if nobody is left to cover. */
export function coveredFrom({ people }: Pick<Book, 'people'>, { waiting }: Pick<Rules, 'waiting'>): number | undefined {
  const starts = people.filter(({ buried }) => !buried).map(({ since }) => Number(since + waiting));
  return starts.length ? Math.min(...starts) : undefined;
}

/**
 * Whether a request pays this account or comes from its family. The contract does
 * not let such a person confirm it.
 */
export const isInvolved = (address: string, { report }: Claim, books: Map<string, Book>) =>
  [report.book, books.get(report.book)?.owner, report.director, report.family].includes(address);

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

/** What every part of a fund's screen needs to know. */
import { NEIGHBOURS, addressOf, stampsLeft, type Book, type Claim, type Practice, type Society } from '@kumudzi/sdk';
import { createContext, useContext } from 'react';
import { findPerson, useDevice, type Account } from '../device.ts';
import type { Snapshot } from '../useFund.ts';
import { first, money } from '../words.ts';

export interface Fund extends Snapshot {
  id: string;
  society: Society;
  /** Who this device acts as, if it has an account. */
  me?: Account;
  practice?: Practice;
  /** The network's clock, in seconds. */
  now: number;
  refresh(): Promise<void>;
}

export const FundContext = createContext<Fund | null>(null);

export interface Member {
  id: string;
  book: Book;
  /** Position in the fund, which decides the cloth. */
  place: number;
  name: string;
  yours: boolean;
  /** Funerals this family has already paid for. */
  left: number;
}

const byRow = (a: Member, b: Member) => a.place - b.place;

export function useFundParts() {
  const fund = useContext(FundContext)!;
  const { names, people } = useDevice();
  const { books, totals, rules, asset, me, practice } = fund;
  const address = me?.signer.address;

  // On the practice street everybody keeps the same cloth in every trial.
  const seats = practice?.actors.map(addressOf);
  const placeOf = (id: string, joined: number) => (seats ? (seats.indexOf(id) + NEIGHBOURS.length) % (NEIGHBOURS.length + 1) : joined);

  const members: Member[] = [...books]
    .map(([id, book], joined) => ({
      id,
      book,
      place: placeOf(id, joined),
      name: id === address ? 'You' : (names[id] ?? `Member ${joined + 1}`),
      // After the holder of a share dies, it belongs to whoever received the money.
      yours: book.owner === address,
      left: stampsLeft(book, totals),
    }))
    .sort(byRow);
  const nameOf = (id: string) =>
    id === address ? 'You' : (names[id] ?? members.find((member) => member.id === id)?.name ?? 'Somebody');

  return {
    ...fund,
    members,
    mine: members.find(({ id, yours }) => yours && id === address) ?? members.find(({ yours }) => yours),
    nameOf,
    firstOf: (id: string) => (names[id] || id === address ? first(nameOf(id)) : nameOf(id)),
    /** An amount for this many funerals. */
    worth: (funerals: number | bigint) => money(rules.stamp * BigInt(funerals), asset),
    show: (amount: bigint) => money(amount, asset),
    /** Everybody in the fund whose name this device knows. */
    known: Object.fromEntries([...books.keys(), ...fund.officers].flatMap((id) => (names[id] ? [[id, names[id]] as const] : []))),
    confirms: !!address && fund.officers.includes(address),
    /** Who a request is about, if this device was told. */
    whoDied: ({ report }: Claim) => {
      const seal = books.get(report.book)?.people[report.person]?.seal;
      return seal && findPerson(people, seal);
    },
  };
}

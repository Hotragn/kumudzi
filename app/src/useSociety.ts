import {
  Society,
  TESTNET,
  UnknownOutcomeError,
  assetOf,
  ledgerTime,
  type Book,
  type Claim,
  type Rules,
  type Totals,
} from '@kumudzi/sdk';
import type { Asset } from '@stellar/stellar-sdk';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface Snapshot {
  rules: Rules;
  officers: string[];
  totals: Totals;
  books: Map<string, Book>;
  claims: Map<number, Claim>;
  asset: Asset;
}

const REFRESH_MS = 6000;
/** Some changes, such as a new relative in a book, do not move the totals. */
const FULL_READ_EVERY = 5;

/** Keeps a live copy of one society, read straight from the ledger. */
export function useSociety(id: string) {
  const society = useMemo(() => new Society(TESTNET, id), [id]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState<string>();
  const started = useRef(0);
  const shown = useRef(0);
  const books = useRef<{ seen: string; all: Map<string, Book> }>(undefined);

  /** A quick look reads the books again only if the society's totals moved. */
  const read = useCallback(async (quick: boolean) => {
    const turn = ++started.current;
    try {
      await society.checkCode();
      const [rules, officers, totals] = await Promise.all([society.rules(), society.officers(), society.totals()]);
      const seen = Object.values(totals).join();
      const known = quick && books.current?.seen === seen ? books.current.all : undefined;
      const [all, claims, asset] = await Promise.all([
        known ?? society.roster(totals.books).then((roster) => society.books(roster)),
        society.claims(totals.claims),
        assetOf(TESTNET, rules.token),
      ]);
      // A slow answer must not replace a newer one.
      if (turn > shown.current) {
        shown.current = turn;
        books.current = { seen, all };
        setSnapshot({ rules, officers, totals, books: all, claims, asset });
        setError(undefined);
      }
    } catch (cause) {
      if (turn > shown.current) setError(messageOf(cause));
    }
  }, [society]);
  const refresh = useCallback(() => read(false), [read]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let looks = 0;
    // The next read starts only after the last one ends, however slow it was.
    const loop = async () => {
      if (document.hidden) looks = 0;
      else await read(looks++ % FULL_READ_EVERY !== 0);
      if (!stopped) timer = setTimeout(loop, REFRESH_MS);
    };
    void loop();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [read]);

  return { society, snapshot, error, refresh };
}

/** The network's clock in Unix seconds, ticking once a second. */
export function useNow(): number {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => {
    ledgerTime(TESTNET).then((time) => setOffset(Number(time) - Date.now() / 1000), () => {});
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, []);
  return now + offset;
}

/** The sentence a person should read, without the wrapping the SDK adds. */
export function messageOf(cause: unknown): string {
  const text = cause instanceof Error ? cause.message : String(cause);
  if (/trustline|balance is not sufficient|resulting balance|insufficient/i.test(text)) {
    return 'This account does not have enough money for that.';
  }
  if (/Invalid contract ID/i.test(text)) return 'This link is not the address of a society.';
  if (/Unsupported address type|invalid checksum/i.test(text)) {
    return 'One of the addresses has a typing mistake. Copy it again.';
  }
  if (cause instanceof UnknownOutcomeError) {
    return 'The network has not confirmed this yet. Check the page before you try again, because it may still go through.';
  }
  if (/Failed to fetch|Network ?Error|Load failed|timeout of/i.test(text)) {
    return 'Could not reach the Stellar testnet. Check your connection and try again.';
  }
  return text.split('\n')[0]!.replace(/^Error: /, '');
}

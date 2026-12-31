import {
  Society,
  TESTNET,
  assetOf,
  ledgerTime,
  type Book,
  type Claim,
  type Rules,
  type Totals,
} from '@kumudzi/sdk';
import type { Asset } from '@stellar/stellar-sdk';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { messageOf } from './words.ts';

export interface Snapshot {
  rules: Rules;
  officers: string[];
  totals: Totals;
  /** In the order people joined. */
  books: Map<string, Book>;
  claims: Map<number, Claim>;
  asset: Asset;
}

const REFRESH_MS = 5000;
/** Some changes, such as a new relative, do not move the totals. */
const FULL_READ_EVERY = 6;

/** Keeps a live copy of one fund, read straight from the ledger. */
export function useFund(id: string) {
  const society = useMemo(() => new Society(TESTNET, id), [id]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState<string>();
  const started = useRef(0);
  const shown = useRef(0);
  /** Reads that failed in a row. */
  const missed = useRef(0);
  const books = useRef<{ seen: string; all: Map<string, Book> }>(undefined);

  /** A quick look reads the members again only if the fund's totals moved. */
  const read = useCallback(
    async (quick: boolean) => {
      const turn = ++started.current;
      try {
        await society.checkCode();
        const [rules, officers, first] = await Promise.all([society.rules(), society.officers(), society.totals()]);
        let totals = first;
        for (;;) {
          const seen = marks(totals);
          const known = quick && books.current?.seen === seen ? books.current.all : undefined;
          const [all, claims, asset] = await Promise.all([
            known ?? inOrder(society, totals.books),
            society.claims(totals.claims),
            assetOf(TESTNET, rules.token),
          ]);
          // Something was paid between the two reads. Together they would show a fund that never existed.
          const after = await society.totals();
          if (marks(after) !== seen) {
            totals = after;
            continue;
          }
          // A slow answer must not replace a newer one.
          if (turn > shown.current) {
            shown.current = turn;
            books.current = { seen, all };
            setSnapshot({ rules, officers, totals, books: all, claims, asset });
            missed.current = 0;
            setError(undefined);
          }
          return;
        }
      } catch (cause) {
        // One slow answer is no news. The fund on the screen is still right.
        if (turn > shown.current && (++missed.current > 1 || !books.current)) setError(messageOf(cause));
      }
    },
    [society],
  );
  const refresh = useCallback(() => read(false), [read]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let looks = 0;
    // The next read starts only after the last one ends, however slow it was.
    const loop = async () => {
      clearTimeout(timer);
      if (document.hidden) looks = 0;
      else await read(looks++ % FULL_READ_EVERY !== 0);
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(loop, REFRESH_MS);
    };
    void loop();
    // A phone that was put away shows the present as soon as it is picked up.
    const wake = () => !document.hidden && void loop();
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [read]);

  return { society, snapshot, error, refresh };
}

/** Two equal results mean that no money moved in between. */
const marks = (totals: Totals) => Object.values(totals).join();

async function inOrder(society: Society, members: number): Promise<Map<string, Book>> {
  const roster = await society.roster(members);
  const found = await society.books(roster);
  return new Map(roster.flatMap((id) => (found.has(id) ? [[id, found.get(id)!] as const] : [])));
}

/** The network's clock in Unix seconds, ticking once a second. */
export function useNow(): number {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => {
    ledgerTime(TESTNET).then(
      (time) => setOffset(Number(time) - Date.now() / 1000),
      () => {},
    );
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, []);
  return now + offset;
}

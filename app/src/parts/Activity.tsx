/** What happened in the fund, newest first, in plain words. */
import { TESTNET, explorer, readActivity, type Entry } from '@kumudzi/sdk';
import { useEffect, useRef, useState } from 'react';
import { ago } from '../words.ts';
import { useFundParts } from './fund.ts';

/** Looks for news in the fund's history each time the fund was read. Nothing until the first look is over. */
export function useActivity(id: string, changed: unknown): Entry[] | undefined {
  const [entries, setEntries] = useState<Entry[]>();
  const cursor = useRef<string>(undefined);
  const reading = useRef(false);
  useEffect(() => {
    if (!changed || reading.current) return;
    reading.current = true;
    readActivity(TESTNET, id, cursor.current)
      .then((news) => {
        cursor.current = news.cursor;
        if (news.entries.length) setEntries((known = []) => [...known, ...news.entries]);
      })
      // The list is a convenience. The fund itself is read from the ledger.
      .catch(() => {})
      .finally(() => {
        reading.current = false;
        setEntries((known = []) => known);
      });
  }, [id, changed]);
  return entries;
}

const SHORT = 5;

export function Activity({ entries }: { entries?: Entry[] }) {
  const [all, setAll] = useState(false);
  const { firstOf, worth, show, claims, practice } = useFundParts();
  if (!entries) {
    return (
      <section>
        <h2>What happened</h2>
        <p className="note">Reading the history.</p>
      </section>
    );
  }
  if (!entries.length) return null;

  const familyOf = (claim: number) => {
    const book = claims.get(claim)?.report.book;
    return !book ? 'a family' : firstOf(book) === 'You' ? 'your family' : `${firstOf(book)}’s family`;
  };
  /** The objection that stopped a request, if one did. */
  const closing = (claim: number) =>
    claims.get(claim)?.stage.tag === 'Stopped' ? entries.findLast((entry) => entry.type === 'objected' && entry.claim === claim) : undefined;
  function tell(entry: Entry): string {
    switch (entry.type) {
      case 'joined':
        return `${firstOf(entry.book)} joined with ${worth(entry.stamps)}`;
      case 'bought':
        return entry.payer === entry.book
          ? `${firstOf(entry.book)} put in ${worth(entry.stamps)}`
          : `${firstOf(entry.payer)} put in ${worth(entry.stamps)} for ${firstOf(entry.book)}`;
      case 'notice_given':
        return `${firstOf(entry.book)} asked for ${entry.keep ? 'some' : 'all'} of ${firstOf(entry.book) === 'You' ? 'your' : 'their'} money back`;
      case 'notice_cancelled':
        return `${firstOf(entry.book)} left the money in after all`;
      case 'collected':
        return `${firstOf(entry.book)} took out ${worth(entry.stamps)}`;
      case 'reported':
        if (practice && firstOf(entry.reporter) === 'You') return 'You said that Daniel has died';
        return `${firstOf(entry.reporter)} reported a death in ${entry.reporter === entry.book ? 'the family' : familyOf(entry.claim)}`;
      case 'approved':
        return `${firstOf(entry.officer)} confirmed it`;
      case 'objected':
        if (entry.book === claims.get(entry.claim)?.report.book) {
          return practice ? 'Daniel said that he is alive, so the request was closed' : `${firstOf(entry.book)} said that this is not true, so the request was closed`;
        }
        return `${firstOf(entry.book)} said something is wrong${entry === closing(entry.claim) ? ', so the request was closed' : ''}`;
      case 'paid':
        return `${show(entry.amount)} was paid for a funeral in ${familyOf(entry.claim)}`;
      case 'officer_replaced':
        return `${firstOf(entry.new)} now confirms deaths instead of ${firstOf(entry.old)}`;
    }
  }

  const newest = [...entries].reverse();
  return (
    <section>
      <h2>What happened</h2>
      <ul className="activity">
        {(all ? newest : newest.slice(0, SHORT)).map((entry) => (
          <li key={entry.id} className={entry.type}>
            <a href={explorer('tx', entry.hash)} target="_blank" rel="noreferrer">
              <span>{tell(entry)}</span>
              <time dateTime={entry.at.toISOString()}>{ago(entry.at)}</time>
            </a>
          </li>
        ))}
      </ul>
      {!all && newest.length > SHORT && (
        <button type="button" className="plain" onClick={() => setAll(true)}>
          Show all {newest.length}
        </button>
      )}
    </section>
  );
}

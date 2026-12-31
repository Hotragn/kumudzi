import { readNames, type Book } from '@kumudzi/sdk';
import { useEffect, useRef } from 'react';
import { acceptNames, rememberPeople } from './device.ts';
import { cleanName } from './links.ts';

/** Learns who is in a fund from the encrypted names on the ledger, if this device has the key to them. */
export function useNames(books: Map<string, Book> | undefined, key: string | undefined) {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!books || !key) return;
    const fresh = [...books].filter(([id, { people }]) => {
      // A family can add people later.
      const mark = `${key} ${id} ${people.length}`;
      return !seen.current.has(mark) && seen.current.add(mark);
    });
    if (!fresh.length) return;
    void Promise.all(fresh.map(async ([id, book]) => [id, await readNames(key, book)] as const)).then((found) => {
      rememberPeople(found.flatMap(([, people]) => people));
      acceptNames(
        Object.fromEntries(
          found.flatMap(([id, [holder]]) => {
            const name = cleanName(holder?.name);
            return name ? [[id, name]] : [];
          }),
        ),
      );
    });
  }, [books, key]);
}

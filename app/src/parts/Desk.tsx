/** Sending transactions from the page, and telling the person what happened. */
import { explorer } from '@kumudzi/sdk';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { messageOf } from '../useSociety.ts';

interface Receipt {
  state: 'busy' | 'done' | 'failed';
  text: string;
  hash?: string;
}

interface Desk {
  busy: boolean;
  /** Runs one action and reports it. Resolves to true if it worked. */
  run(doing: string, done: string, action: () => Promise<{ hash: string } | void>): Promise<boolean>;
}

const DeskContext = createContext<Desk | null>(null);
export const useDesk = () => useContext(DeskContext)!;

export function DeskProvider({ refresh, children }: { refresh(): Promise<void>; children: ReactNode }) {
  const [receipt, setReceipt] = useState<Receipt>();
  const busy = receipt?.state === 'busy';
  const running = useRef(false);

  const run = useCallback<Desk['run']>(
    async (doing, done, action) => {
      // A second press can arrive before the button is drawn as disabled.
      if (running.current) return false;
      running.current = true;
      setReceipt({ state: 'busy', text: doing });
      try {
        const sent = await action();
        await refresh();
        setReceipt({ state: 'done', text: done, hash: sent?.hash });
        return true;
      } catch (cause) {
        setReceipt({ state: 'failed', text: messageOf(cause) });
        return false;
      } finally {
        running.current = false;
      }
    },
    [refresh],
  );

  return (
    <DeskContext.Provider value={useMemo(() => ({ busy, run }), [busy, run])}>
      {children}
      <div className={`receipt ${receipt?.state ?? 'empty'}`} role="status">
        {receipt && (
          <>
            <span className="receipt-mark" aria-hidden="true" />
            <p>
              {receipt.text}
              {receipt.hash && (
                <a href={explorer('tx', receipt.hash)} target="_blank" rel="noreferrer">
                  See the transaction
                </a>
              )}
            </p>
            {!busy && (
              <button type="button" className="quiet" onClick={() => setReceipt(undefined)}>
                Close
              </button>
            )}
          </>
        )}
      </div>
    </DeskContext.Provider>
  );
}

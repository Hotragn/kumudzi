import { TESTNET, explorer, verifySociety, type Check } from '@kumudzi/sdk';
import { useState } from 'react';
import { messageOf } from '../useSociety.ts';

/** Lets anyone recount the society's money from the ledger. */
export function Recount({ id }: { id: string }) {
  const [checks, setChecks] = useState<Check[]>();
  const [counting, setCounting] = useState(false);
  const [error, setError] = useState<string>();

  async function recount() {
    setCounting(true);
    setError(undefined);
    try {
      setChecks(await verifySociety(TESTNET, id, TESTNET.code));
    } catch (cause) {
      setError(messageOf(cause));
    }
    setCounting(false);
  }

  return (
    <section className="recount" aria-labelledby="recount-title">
      <h2 id="recount-title">Recount the money</h2>
      <p>
        You do not have to believe the officers or this page. Your browser can read every book from the{' '}
        <a href={explorer('contract', id)} target="_blank" rel="noreferrer">
          public ledger
        </a>{' '}
        and compare the stamps with the money.
      </p>
      <button onClick={recount} disabled={counting}>
        {counting ? 'Counting' : 'Recount every stamp'}
      </button>
      <div role="status">
        {error && <p className="problem shown">{error}</p>}
        {checks && (
          <ul>
            {checks.map(({ claim, ok, detail }) => (
              <li key={claim} className={ok ? 'ok' : 'bad'}>
                <strong>{ok ? 'Yes' : 'No'}</strong>
                <span>
                  {claim}
                  <small>{detail}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Lets anybody add up a fund's money from the public record. */
import { TESTNET, explorer, verifySociety, type Recount } from '@kumudzi/sdk';
import { useState } from 'react';
import { money } from '../words.ts';
import { Action, Cross, Done, Sheet, Tick } from './ui.tsx';

export function CheckSheet({ id, onClose }: { id: string; onClose(): void }) {
  const [recount, setRecount] = useState<Recount>();
  const record = (
    <a href={explorer('contract', id)} target="_blank" rel="noreferrer">
      public record
    </a>
  );

  if (!recount) {
    const add = async () => setRecount(await verifySociety(TESTNET, id, TESTNET.code));
    return (
      <Sheet
        title="Check the money yourself"
        onClose={onClose}
        foot={
          <Action act={add} doing="Adding it up">
            Add it up
          </Action>
        }
      >
        <p>You do not have to believe this app. It can read every family’s share from the {record}, add it up, and compare it with what the fund really holds.</p>
      </Sheet>
    );
  }

  const { checks, held, owed, asset } = recount;
  const fine = checks.every(({ ok }) => ok);
  return (
    <Sheet title={fine ? 'It adds up' : 'Something does not add up'} onClose={onClose} foot={<Done onClose={onClose} />}>
      <div className="moment">
        <p className="sum">{money(held, asset)}</p>
        <p className="how">is in the fund, and it owes its families {money(owed, asset)}</p>
      </div>
      <details open={!fine}>
        <summary>See all {checks.length} checks</summary>
        <ul className="answers">
          {checks.map(({ claim, ok, detail }) => (
            <li key={claim}>
              {ok ? <Tick /> : <Cross />}
              <span>
                {claim}
                <small>{detail}</small>
              </span>
            </li>
          ))}
        </ul>
      </details>
      <p className="note">Everything here comes from the {record}. Anybody can look at it, without this app.</p>
    </Sheet>
  );
}

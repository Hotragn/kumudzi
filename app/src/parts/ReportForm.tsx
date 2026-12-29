import { TESTNET, addressOf, ledgerTime, paperHash, parseAmount, type Book } from '@kumudzi/sdk';
import { useState, type FormEvent } from 'react';
import { findPerson, useDevice } from '../device.ts';
import { money } from '../words.ts';
import type { DeskProps } from './BookDesk.tsx';
import { useDesk } from './Desk.tsx';
import { ADDRESS, Field } from './Field.tsx';

const NOON = 12 * 3600;
const SAMPLE = 'practice death certificate';

interface Props extends DeskProps {
  id: string;
  book: Book;
  onDone(): void;
}

export function ReportForm({ society, snapshot, me, practice, id, book, onDone }: Props) {
  const { busy, run } = useDesk();
  const { people, names } = useDevice();
  const actor = (role: string) => {
    const found = practice?.actors.find((candidate) => candidate.role === role);
    return found ? addressOf(found) : '';
  };
  const today = new Date().toISOString().slice(0, 10);
  const living = book.people.map((person, i) => ({ ...person, i })).filter(({ buried }) => !buried);
  const [person, setPerson] = useState(living.at(-1)?.i ?? 0);
  const [died, setDied] = useState(today);
  const [director, setDirector] = useState(actor('director'));
  const [fee, setFee] = useState(practice ? '15.00' : '');
  const [family, setFamily] = useState(actor('family'));
  const [papers, setPapers] = useState<File>();
  const ready = snapshot.rules.stamp * BigInt(snapshot.totals.active);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = await run('Reporting the death', 'Reported. The officers can now check the papers', async () => {
      const bytes = papers ? new Uint8Array(await papers.arrayBuffer()) : new TextEncoder().encode(SAMPLE);
      const now = await ledgerTime(TESTNET);
      return society.report(me.signer, {
        book: id,
        person,
        died: died === today ? now : BigInt(Date.parse(died) / 1000 + NOON),
        director,
        director_fee: parseAmount(fee),
        family,
        papers: paperHash(bytes),
      });
    });
    if (sent) onDone();
  }

  return (
    <form onSubmit={submit} className="card">
      <h3>Report a death</h3>
      <p>
        {money(ready, snapshot.asset)} is ready today. The funeral director is paid first, and the family receives the
        rest.
      </p>
      <div className="pair">
        <div className="field">
          <label htmlFor="who">Who has died</label>
          <select id="who" value={person} onChange={(event) => setPerson(Number(event.target.value))}>
            {living.map(({ i, seal }) => (
              <option key={i} value={i}>
                {findPerson(people, seal)?.name ?? `Person ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
        <Field
          label="Date of death"
          type="date"
          max={today}
          value={died}
          onChange={(event) => setDied(event.target.value)}
          required
          problem="Choose a date that is not in the future."
        />
      </div>
      <div className="pair wide">
        <Field
          label="Funeral director's account"
          hint={names[director]}
          value={director}
          onChange={(event) => setDirector(event.target.value.trim())}
          {...ADDRESS}
        />
        <Field
          label="Their fee"
          hint="Can be 0"
          inputMode="decimal"
          pattern="[0-9]+(\.[0-9]{1,7})?"
          value={fee}
          onChange={(event) => setFee(event.target.value)}
          required
          problem="Enter an amount such as 1500.00."
        />
      </div>
      <Field
        label="Family's account"
        hint={names[family]}
        value={family}
        onChange={(event) => setFamily(event.target.value.trim())}
        {...ADDRESS}
      />
      <Field
        label="Death certificate or burial order"
        hint={
          practice
            ? 'Leave empty to use a sample. Only the fingerprint of the file goes on the ledger.'
            : 'The file stays here. Only its fingerprint goes on the ledger, so officers can check they saw the same one.'
        }
        type="file"
        onChange={(event) => setPapers(event.target.files?.[0])}
        required={!practice}
        problem="Choose the file you will show the officers."
      />
      <button disabled={busy}>Report to the officers</button>
    </form>
  );
}

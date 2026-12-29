/** Everything a member can do with a book: open it, fill it, use it. */
import {
  TESTNET,
  exchange,
  newPerson,
  quote,
  sealOf,
  stampsLeft,
  yourMother,
  yourself,
  type Book,
  type PersonDetails,
  type Practice,
  type Quote,
  type Society,
} from '@kumudzi/sdk';
import { Asset } from '@stellar/stellar-sdk';
import { useEffect, useState, type FormEvent } from 'react';
import { rememberPeople, type Identity } from '../device.ts';
import type { Snapshot } from '../useSociety.ts';
import { count, money } from '../words.ts';
import { useDesk } from './Desk.tsx';
import { Field } from './Field.tsx';

export interface DeskProps {
  society: Society;
  snapshot: Snapshot;
  me: Identity;
  practice?: Practice;
}

export function JoinForm({ society, snapshot, me, practice }: DeskProps) {
  const { busy, run } = useDesk();
  const { rules, asset } = snapshot;
  const [stamps, setStamps] = useState(2);
  const [people, setPeople] = useState<{ name: string; born: string }[]>(() =>
    practice ? [yourself(), yourMother()] : [{ name: '', born: '' }],
  );
  const edit = (i: number, change: object) =>
    setPeople(people.map((person, j) => (i === j ? { ...person, ...change } : person)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const details = people.map(({ name, born }) => newPerson(name, born));
    // Saved first, because the names cannot be recovered from the ledger.
    rememberPeople(details);
    await run('Opening your book', 'Your book is open', () =>
      society.join(me.signer, stamps, details.map(sealOf)),
    );
  }

  return (
    <form onSubmit={submit} className="card">
      <h3>Open your book</h3>
      <p>Names stay on this device. The ledger only gets a sealed fingerprint of each one.</p>
      {people.map((person, i) => (
        <div className="pair" key={i}>
          <Field
            label={i === 0 ? 'Your full name' : 'Relative you cover'}
            value={person.name}
            onChange={(event) => edit(i, { name: event.target.value })}
            required
            pattern=".*\S.*"
            problem="Enter a full name."
          />
          <Field
            label="Birth date"
            type="date"
            value={person.born}
            onChange={(event) => edit(i, { born: event.target.value })}
            required
            problem="Choose a birth date."
          />
        </div>
      ))}
      {people.length < 12 && (
        <button type="button" className="quiet" onClick={() => setPeople([...people, { name: '', born: '' }])}>
          Cover another relative
        </button>
      )}
      <Field
        label="Funerals to prepay"
        hint={`One stamp for each. You can turn unused stamps back into money.`}
        type="number"
        min={1}
        max={1000}
        value={stamps}
        onChange={(event) => setStamps(event.target.valueAsNumber || 0)}
        required
        problem="Choose between 1 and 1,000."
      />
      <button disabled={busy}>
        Join with {count(stamps, 'stamp')} for {money(rules.stamp * BigInt(stamps), asset)}
      </button>
    </form>
  );
}

export function BuyForm({ society, snapshot, me, practice, book }: DeskProps & { book: string }) {
  const { busy, run } = useDesk();
  const { rules, asset } = snapshot;
  const [stamps, setStamps] = useState(3);
  const [rate, setRate] = useState<Quote | null>();
  const pound = practice && new Asset(practice.pound.code, practice.pound.issuer);
  const paysInPounds = me.actor?.role === 'relative';
  const price = rules.stamp * BigInt(stamps);

  useEffect(() => {
    if (!paysInPounds || stamps < 1) return;
    let current = true;
    quote(TESTNET, pound!, asset, price).then(
      (next) => current && setRate(next),
      () => current && setRate(null),
    );
    return () => {
      current = false;
    };
  }, [paysInPounds, stamps]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await run('Buying stamps', `${count(stamps, 'stamp')} added to the book`, async () => {
      if (paysInPounds) {
        if (!rate) throw new Error('Nobody is changing pounds for dollars right now');
        await exchange(TESTNET, me.signer, pound!, asset, price, rate);
      }
      return society.buyStamps(me.signer, book, stamps);
    });
  }

  return (
    <form onSubmit={submit} className="inline">
      <Field
        label="Stamps to add"
        type="number"
        min={1}
        max={1000}
        value={stamps}
        onChange={(event) => setStamps(event.target.valueAsNumber || 0)}
        required
        problem="Choose between 1 and 1,000."
      />
      <button disabled={busy || (paysInPounds && !rate)}>
        Buy for {paysInPounds ? (rate ? money(rate.cost, pound!) : 'pounds') : money(price, asset)}
      </button>
      {paysInPounds && (
        <p className="hint">
          {rate === null
            ? 'Nobody is changing pounds for dollars right now.'
            : `The society is paid ${money(price, asset)}. The Stellar exchange changes the pounds on the way.`}
        </p>
      )}
    </form>
  );
}

export function BookActions(props: DeskProps & { book: Book; id: string; people: PersonDetails[] }) {
  const { society, snapshot, me, book, id } = props;
  const { busy, run } = useDesk();
  const [cash, setCash] = useState(1);
  const [name, setName] = useState('');
  const [born, setBorn] = useState('');
  const left = stampsLeft(book, snapshot.totals);

  async function addRelative(event: FormEvent) {
    event.preventDefault();
    const person = newPerson(name, born);
    rememberPeople([person]);
    const added = await run('Adding your relative', `${person.name} is now in your book`, () =>
      society.addPerson(me.signer, id, sealOf(person)),
    );
    if (added) {
      setName('');
      setBorn('');
    }
  }

  return (
    <div className="actions">
      <details open={left === 0}>
        <summary>Buy more stamps</summary>
        <BuyForm {...props} book={id} />
      </details>
      <details>
        <summary>Turn stamps back into money</summary>
        <form
          className="inline"
          onSubmit={(event) => {
            event.preventDefault();
            void run('Cashing in', `${money(snapshot.rules.stamp * BigInt(cash), snapshot.asset)} is back with you`, () =>
              society.cashIn(me.signer, id, cash),
            );
          }}
        >
          <Field
            label="Stamps to cash in"
            hint={left === cash ? 'With no stamps left, nobody in this book is covered.' : undefined}
            type="number"
            min={1}
            max={left}
            value={cash}
            onChange={(event) => setCash(event.target.valueAsNumber || 0)}
            required
            problem={`You have ${count(left, 'stamp')}.`}
          />
          <button disabled={busy || left === 0}>Take back {money(snapshot.rules.stamp * BigInt(cash), snapshot.asset)}</button>
        </form>
      </details>
      <details>
        <summary>Cover another relative</summary>
        <form onSubmit={addRelative}>
          <div className="pair">
            <Field label="Full name" value={name} onChange={(event) => setName(event.target.value)} required pattern=".*\S.*" problem="Enter a full name." />
            <Field label="Birth date" type="date" value={born} onChange={(event) => setBorn(event.target.value)} required problem="Choose a birth date." />
          </div>
          <button disabled={busy}>Add to the book</button>
        </form>
      </details>
    </div>
  );
}

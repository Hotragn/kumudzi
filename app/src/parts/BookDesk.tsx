/** Everything a member can do with a book: open it, fill it, use it. */
import {
  TESTNET,
  balanceOf,
  exchange,
  newPerson,
  quote,
  sealOf,
  stampsLeft,
  yourMother,
  yourself,
  type Book,
  type Practice,
  type Quote,
  type Society,
} from '@kumudzi/sdk';
import { Asset } from '@stellar/stellar-sdk';
import { useEffect, useState, type FormEvent } from 'react';
import { rememberPeople, setName, type Identity } from '../device.ts';
import type { Snapshot } from '../useSociety.ts';
import { count, money } from '../words.ts';
import { useDesk } from './Desk.tsx';
import { ADDRESS, Field } from './Field.tsx';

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

/** What a visitor sees before the officers have admitted them. */
export function AskToJoin({ society, me, needed }: DeskProps & { needed: number }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}#/s/${society.id}/admit-${me.signer.address}`;
  return (
    <div className="card">
      <h3>Ask the officers to admit you</h3>
      <p>
        Send this link to {count(needed, 'officer')} of the society. When they have admitted you, this page lets you open
        your book.
      </p>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
        }}
      >
        {copied ? 'Link copied' : 'Copy the link'}
      </button>
    </div>
  );
}

export function AdmitForm({ society, snapshot, me, asking }: DeskProps & { asking: string }) {
  const { busy, run } = useDesk();
  const [address, setAddress] = useState(asking);
  const [name, setNickname] = useState('');
  // Each admission starts from an untouched form.
  const [admissions, setAdmissions] = useState(0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const admitted = await run('Admitting the member', `You admitted ${name}`, () =>
      society.admit(me.signer, [address]),
    );
    if (admitted) {
      setName(address, name.trim());
      setAddress('');
      setNickname('');
      setAdmissions(admissions + 1);
    }
  }

  return (
    <details className="admit" open={!!asking}>
      <summary>Admit a new member</summary>
      <p className="hint">
        {count(snapshot.rules.approvals, 'officer')} must admit the same account before it can join.
      </p>
      <form onSubmit={submit} key={admissions}>
        <div className="pair">
          <Field label="Their name" hint="Kept on this device" value={name} onChange={(event) => setNickname(event.target.value)} required pattern=".*\S.*" problem="Enter a name you will recognise." />
          <Field label="Their account" value={address} onChange={(event) => setAddress(event.target.value.trim())} {...ADDRESS} />
        </div>
        <button disabled={busy}>Admit</button>
      </form>
    </details>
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
        // Dollars from an exchange whose purchase then failed are used first.
        const held = await balanceOf(TESTNET, asset, me.signer.address);
        if (held < price) await exchange(TESTNET, me.signer, pound!, asset, price, rate);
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

export function BookActions(props: DeskProps & { book: Book; id: string }) {
  const { society, snapshot, me, book, id } = props;
  const { busy, run } = useDesk();
  const [cash, setCash] = useState(1);
  const [name, setRelative] = useState('');
  const [born, setBorn] = useState('');
  // Counts relatives added, so that each one starts from an untouched form.
  const [added, setAdded] = useState(0);
  const left = stampsLeft(book, snapshot.totals);

  async function addRelative(event: FormEvent) {
    event.preventDefault();
    const person = newPerson(name, born);
    rememberPeople([person]);
    const worked = await run('Adding your relative', `${person.name} is now in your book`, () =>
      society.addPerson(me.signer, id, sealOf(person)),
    );
    if (worked) {
      setRelative('');
      setBorn('');
      setAdded(added + 1);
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
        <form onSubmit={addRelative} key={added}>
          <div className="pair">
            <Field label="Full name" value={name} onChange={(event) => setRelative(event.target.value)} required pattern=".*\S.*" problem="Enter a full name." />
            <Field label="Birth date" type="date" value={born} onChange={(event) => setBorn(event.target.value)} required problem="Choose a birth date." />
          </div>
          <button disabled={busy}>Add to the book</button>
        </form>
      </details>
    </div>
  );
}

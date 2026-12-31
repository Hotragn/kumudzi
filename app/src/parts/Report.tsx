/** Tells the fund that somebody has died. The family does it, or one of the people who confirm. */
import { TESTNET, canReceive, ledgerTime, paperHash, parseAmount } from '@kumudzi/sdk';
import { useId, useState } from 'react';
import { findPerson, useDevice } from '../device.ts';
import { first } from '../words.ts';
import { useFundParts, type Member } from './fund.ts';
import { Action, Field, Sheet } from './ui.tsx';

const NOON = 12 * 3600;
const ACCOUNT_CODE = {
  pattern: '[GC][A-Z2-7]{55}',
  spellCheck: false,
  autoCapitalize: 'characters',
  autoComplete: 'off',
  problem: 'An account code has 56 letters and numbers and starts with G.',
} as const;

export function ReportSheet({ family, onClose, onSent }: { family: Member; onClose(): void; onSent(claim: number): void }) {
  const { society, me, refresh, worth, totals, asset } = useFundParts();
  const { people } = useDevice();
  const form = useId();
  const today = new Date().toISOString().slice(0, 10);
  const living = family.book.people.map((person, i) => ({ ...person, i })).filter(({ buried }) => !buried);
  // Never suggest that the person who holds this phone has died.
  const only = living.length === 1 && !(family.yours && living[0]!.i === 0) ? living[0]!.i : undefined;
  const [person, setPerson] = useState<number | undefined>(only);
  const [died, setDied] = useState(today);
  const [home, setHome] = useState('');
  const [fee, setFee] = useState('');
  const [paper, setPaper] = useState<File>();
  const [direct, setDirect] = useState(false);
  const [heir, setHeir] = useState('');
  // The account of a family belongs to its first person. If they died, somebody else has to receive the money.
  const orphaned = !family.yours && person === 0;
  const receiver = family.yours ? me!.signer.address : orphaned ? heir : family.book.owner;

  async function send() {
    // Money for an account that cannot take it would stay in the fund.
    for (const [who, account] of [direct && (['The funeral home’s', home] as const), orphaned && (['The family’s', heir] as const)].filter((check) => !!check)) {
      if (!(await canReceive(TESTNET, asset, account))) throw new Error(`${who} account cannot receive this money. Ask for the code again.`);
    }
    const { value } = await society.report(me!.signer, {
      book: family.id,
      person: person!,
      died: died === today ? await ledgerTime(TESTNET) : BigInt(Date.parse(died) / 1000 + NOON),
      // Without a funeral home, all of it goes to the family.
      director: direct ? home : receiver,
      director_fee: direct ? parseAmount(fee) : 0n,
      family: receiver,
      papers: paperHash(new Uint8Array(await paper!.arrayBuffer())),
    });
    await refresh();
    onSent(value);
  }

  return (
    <Sheet
      title="Someone has died"
      onClose={onClose}
      foot={
        <Action submit={form} act={send} doing="Telling the fund">
          Tell the fund
        </Action>
      }
    >
      <p>
        We are sorry. The people who confirm will look at the certificate. Then {worth(totals.active)}, one gift from each family, goes to {family.yours ? 'your account on this device' : `${first(family.name)}’s family`}.
      </p>
      <form id={form}>
        <div className="field">
          <label htmlFor="who">Who has died</label>
          <select id="who" value={person ?? ''} required onChange={(event) => setPerson(Number(event.target.value))}>
            <option value="" disabled>
              Choose
            </option>
            {living.map(({ i, seal }) => (
              <option key={i} value={i}>
                {findPerson(people, seal)?.name ?? `Person ${i + 1}`}
              </option>
            ))}
          </select>
          <p className="problem">Choose the person who has died.</p>
        </div>
        <Field label="When" type="date" min="2000-01-01" max={today} value={died} onChange={(event) => setDied(event.target.value)} required problem="Choose the day they died." />
        <Field
          label="Photo or file of the death certificate"
          hint="It stays on this device. Send it to the people who confirm yourself, and the app shows them that it is the same file."
          type="file"
          onChange={(event) => setPaper(event.target.files?.[0])}
          required
          problem="Choose the file you will show them."
        />
        {orphaned && (
          <Field
            label="Who receives the money"
            value={heir}
            onChange={(event) => setHeir(event.target.value.trim())}
            {...ACCOUNT_CODE}
            required
            hint="The account code of somebody in the family. They also take over the family’s place in the fund."
          />
        )}
        <label className="check">
          <input type="checkbox" checked={direct} onChange={(event) => setDirect(event.target.checked)} /> Pay a funeral home directly
        </label>
        {direct && (
          <>
            <Field label="Their account code" value={home} onChange={(event) => setHome(event.target.value.trim())} {...ACCOUNT_CODE} required />
            <Field
              label="What they are owed"
              inputMode="decimal"
              pattern="(?!0*(\.0*)?$)[0-9]+(\.[0-9]{1,7})?"
              value={fee}
              onChange={(event) => setFee(event.target.value)}
              required
              hint={`They are paid first, out of the ${worth(totals.active)}. The family receives the rest.`}
              problem="Enter the amount, in numbers."
            />
          </>
        )}
      </form>
    </Sheet>
  );
}

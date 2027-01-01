/** Tells the fund that somebody has died. The family does it, or one of the people who confirm. */
import { TESTNET, canReceive, ledgerTime, paperHash, parseAmount } from '@kumudzi/sdk';
import { useId, useState } from 'react';
import { findPerson, useDevice } from '../device.ts';
import { linkTo } from '../links.ts';
import { first } from '../words.ts';
import { calendar, isInvolved, secondsOfDeath } from '../rules.ts';
import { useFundParts, type Member } from './fund.ts';
import { Action, Field, Share, Sheet, Tick } from './ui.tsx';

const ACCOUNT_CODE = {
  pattern: '[GC][A-Z2-7]{55}',
  spellCheck: false,
  autoCapitalize: 'characters',
  autoComplete: 'off',
  problem: 'An account code has 56 letters and numbers and starts with G or C.',
} as const;

export function ReportSheet({ family, onClose, onSent }: { family: Member; onClose(): void; onSent(claim: number): void }) {
  const { id, society, me, refresh, worth, totals, rules, asset, books, officers } = useFundParts();
  const { people, payees } = useDevice();
  const payee = payees[id];
  const form = useId();
  const today = calendar(new Date());
  const living = family.book.people.map((person, i) => ({ ...person, i })).filter(({ buried }) => !buried);
  // Never suggest that the person who holds this phone has died.
  const only = living.length === 1 && !(family.yours && living[0]!.i === 0) ? living[0]!.i : undefined;
  const [person, setPerson] = useState<number | undefined>(only);
  const [died, setDied] = useState(today);
  const [home, setHome] = useState(payee?.address ?? '');
  const [fee, setFee] = useState('');
  const [paper, setPaper] = useState<File>();
  const [direct, setDirect] = useState(!!payee);
  const [heir, setHeir] = useState('');
  // The account of a family belongs to its first person. If they died, somebody else has to receive the money.
  const orphaned = !family.yours && person === 0;
  const receiver = family.yours ? me!.signer.address : orphaned ? heir : family.book.owner;

  const gift = rules.stamp * BigInt(totals.active);
  /** Typed so far, if it is an amount. */
  const owed = /^\d+(\.\d{1,7})?$/.test(fee) ? parseAmount(fee) : 0n;

  async function send() {
    const report = { book: family.id, director: direct ? home : receiver, family: receiver };
    // Nobody confirms a request that pays them. With too few others, it could never be paid.
    if (officers.filter((officer) => !isInvolved(officer, { report }, books)).length < rules.approvals) {
      throw new Error(`Too few people could confirm this, because it pays some of them. Choose another account, or change who confirms first.`);
    }
    // Money for an account that cannot take it would stay in the fund.
    for (const [who, account] of [direct && (['The funeral home’s', home] as const), orphaned && (['The family’s', heir] as const)].filter((check) => !!check)) {
      if (!(await canReceive(TESTNET, asset, account))) throw new Error(`${who} account cannot receive this money. Ask for the code again.`);
    }
    const { value } = await society.report(me!.signer, {
      ...report,
      person: person!,
      died: secondsOfDeath(died, today, await ledgerTime(TESTNET)),
      // Without a funeral home, all of it goes to the family.
      director_fee: direct ? parseAmount(fee) : 0n,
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
      {family.left === 0 && <p>{family.yours ? 'Your' : 'This'} family has no money in the fund now. The fund only pays if it had some on the day of the death.</p>}
      <form id={form}>
        <label className="check">
          <input type="checkbox" checked={direct} onChange={(event) => setDirect(event.target.checked)} /> Pay a funeral home directly
        </label>
        {direct && (
          <>
            {payee?.address === home ? (
              <p>
                <Tick /> <b>{payee.name}</b> sent you its account, ending in {home.slice(-6)}.
              </p>
            ) : (
              <>
                <p>Send them this link. They send one back. Open it, and come back here.</p>
                <Share link={linkTo('receive', rules.name, id)} text={`Where can ${rules.name} pay you?`} kind="soft">
                  Ask the funeral home
                </Share>
                <Field label="Or enter their account code" value={home} onChange={(event) => setHome(event.target.value.trim())} {...ACCOUNT_CODE} required />
              </>
            )}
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
            {owed >= gift && gift > 0n && (
              <p className="problem">
                The fund gives {worth(totals.active)} now. {owed > gift ? 'The funeral home would not get all of it, and the' : 'The'} family would receive nothing.
              </p>
            )}
          </>
        )}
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
      </form>
    </Sheet>
  );
}

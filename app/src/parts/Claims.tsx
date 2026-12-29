import { explorer, paperHash, stampsLeft, type Claim, type Due } from '@kumudzi/sdk';
import { useState } from 'react';
import { detailsLink, findPerson, useDevice, type Identity } from '../device.ts';
import { calendarDay, count, day, money, short, span } from '../words.ts';
import type { DeskProps } from './BookDesk.tsx';
import { useDesk } from './Desk.tsx';
import { Field } from './Field.tsx';

const PAGE = 20;

/** Anyone can read the funerals. Only somebody with an account can act on them. */
type ClaimsProps = Omit<DeskProps, 'me' | 'practice'> & { me?: Identity; now: number };

export function Claims(props: ClaimsProps) {
  const [shown, setShown] = useState(PAGE);
  const claims = [...props.snapshot.claims].reverse();
  if (claims.length === 0) return <p className="empty">No deaths have been reported in this society.</p>;
  return (
    <>
      <ol className="claims" reversed>
        {claims.slice(0, shown).map(([id, claim]) => (
          <ClaimCard key={id} {...props} claim={claim} id={id} />
        ))}
      </ol>
      {claims.length > shown && (
        <button className="quiet" onClick={() => setShown(shown + PAGE)}>
          Show older reports
        </button>
      )}
    </>
  );
}

function ClaimCard({ society, snapshot, me, now, claim, id }: ClaimsProps & { claim: Claim; id: number }) {
  const { busy, run } = useDesk();
  const { people, names } = useDevice();
  const [copied, setCopied] = useState(false);
  const { rules, officers, books, totals, asset } = snapshot;
  const { report, stage, approvals, objections } = claim;
  const nameOf = (address: string) => names[address] ?? short(address);

  const book = books.get(report.book);
  const seal = book?.people[report.person]?.seal;
  const person = seal && findPerson(people, seal);
  const address = me?.signer.address;
  const closes = stage.tag === 'Approved' ? Number(stage.values[0] + rules.window) : 0;
  const open = stage.tag === 'Reported' || (stage.tag === 'Approved' && now < closes);
  const alreadyPaid = stage.tag !== 'Paid' && book?.people[report.person]?.buried;

  const mine = [...books].find(([, candidate]) => candidate.owner === address);
  const waited = mine?.[1].people.some(({ since }) => Number(since + rules.waiting) <= now);
  const canObject =
    open && !!mine && !!waited && stampsLeft(mine[1], totals) > 0 && !objections.includes(mine[0]) && !alreadyPaid;
  const own = !!address && [book?.owner, report.book, report.director, report.family].includes(address);
  const canApprove = stage.tag === 'Reported' && !!address && officers.includes(address) && !approvals.includes(address) && !own;
  const canPay = stage.tag === 'Approved' && now >= closes && !alreadyPaid;
  const unsent = stage.tag === 'Paid' && (!stage.values[0].director.sent || !stage.values[0].family.sent);

  const paid = stage.tag === 'Paid' ? stage.values[0] : undefined;
  const ready = rules.stamp * BigInt(totals.active);
  const toDirector = report.director_fee < ready ? report.director_fee : ready;

  const status = alreadyPaid
    ? 'Paid through another report'
    : {
        Reported: 'Waiting for officers',
        Approved: canPay ? 'Ready to pay' : `Open to objections for ${span(closes - now)}`,
        Stopped: 'Stopped by members',
        Paid: 'Paid',
      }[stage.tag];

  return (
    <li className={`claim ${stage.tag.toLowerCase()}`} id={`claim-${id}`}>
      <header>
        <h3>{person?.name ?? 'Name not shared with this device'}</h3>
        <span className="status">{status}</span>
      </header>
      <p className="facts">
        {person ? `Born ${calendarDay(person.born)}. These details match the sealed record. ` : ''}
        Died {day(report.died)}. Reported from the book of {nameOf(report.book)}.
      </p>

      <dl>
        <div>
          <dt>Officers who approved</dt>
          <dd>
            {approvals.length} of {rules.approvals}
            {approvals.length > 0 && <small>{approvals.map(nameOf).join(', ')}</small>}
          </dd>
        </div>
        <div>
          <dt>Members who objected</dt>
          <dd>
            {objections.length}
            <small>{rules.objections} would stop it</small>
          </dd>
        </div>
        <Payee label="Funeral director" address={report.director} due={paid?.director} expected={toDirector} />
        <Payee label="Family" address={report.family} due={paid?.family} expected={ready - toDirector} />
      </dl>
      <Papers expected={report.papers} />
      {stage.tag === 'Paid' && (
        <p className="facts">
          Funeral {stage.values[0].funeral}. {count(stage.values[0].members, 'member')} gave one stamp each.
        </p>
      )}

      <div className="buttons">
        {me && canApprove && (
          <button
            disabled={busy}
            onClick={() => run('Approving', 'Your approval is on record', () => society.approve(me.signer, id))}
          >
            I have checked the papers. Approve
          </button>
        )}
        {me && (canPay || unsent) && (
          <button
            disabled={busy}
            onClick={() =>
              run('Sending the money', 'Payment sent', () => society.pay(me.signer, id))
            }
          >
            {unsent ? 'Try the unpaid share again' : 'Pay now'}
          </button>
        )}
        {me && canObject && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              run('Recording your objection', 'Your objection is on record', () =>
                society.object(me.signer, mine![0], id),
              )
            }
          >
            Object to this claim
          </button>
        )}
        {open && person && (
          <button
            className="quiet"
            onClick={async () => {
              await navigator.clipboard.writeText(detailsLink(society.id, person));
              setCopied(true);
            }}
          >
            {copied ? 'Link copied' : 'Copy a private link for the officers'}
          </button>
        )}
      </div>
    </li>
  );

  function Payee({ label, address, due, expected }: { label: string; address: string; due?: Due; expected: bigint }) {
    const note = !due ? 'if paid today' : due.sent ? 'received' : 'the account could not receive it yet';
    return (
      <div>
        <dt>
          {label}
          {names[address] && <small>{names[address]}</small>}
        </dt>
        <dd>
          {money(due?.amount ?? expected, asset)}
          <small>{note}</small>
        </dd>
        <dd className="address">
          <a href={explorer(address.startsWith('C') ? 'contract' : 'account', address)} target="_blank" rel="noreferrer">
            {address}
          </a>
        </dd>
      </div>
    );
  }
}

/** Lets an officer check that they hold the same file the family reported with. */
function Papers({ expected }: { expected: Uint8Array }) {
  const [same, setSame] = useState<boolean>();

  async function compare(file?: File) {
    if (!file) return setSame(undefined);
    const hash = paperHash(new Uint8Array(await file.arrayBuffer()));
    setSame(hash.every((byte, i) => byte === expected[i]));
  }

  return (
    <details className="papers">
      <summary>Compare the papers you were sent</summary>
      <Field
        label="Death certificate or burial order"
        hint="The file is not uploaded"
        type="file"
        onChange={(event) => void compare(event.target.files?.[0])}
      />
      <p role="status" className={same ? 'match' : 'problem shown'}>
        {same === true && 'This is the file the family reported with.'}
        {same === false && 'This is a different file from the one the family reported with.'}
      </p>
    </details>
  );
}

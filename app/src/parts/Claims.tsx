import { stampsLeft, type Claim, type Due } from '@kumudzi/sdk';
import { useState } from 'react';
import { detailsLink, findPerson, useDevice } from '../device.ts';
import { calendarDay, count, day, money, short, span } from '../words.ts';
import type { DeskProps } from './BookDesk.tsx';
import { useDesk } from './Desk.tsx';

export function Claims(props: DeskProps & { now: number }) {
  const { claims } = props.snapshot;
  if (claims.length === 0) return <p className="empty">No deaths have been reported in this society.</p>;
  return (
    <ol className="claims" reversed>
      {claims
        .map((claim, id) => <ClaimCard key={id} {...props} claim={claim} id={id} />)
        .reverse()}
    </ol>
  );
}

function ClaimCard({ society, snapshot, me, now, claim, id }: DeskProps & { now: number; claim: Claim; id: number }) {
  const { busy, run } = useDesk();
  const { people, names } = useDevice();
  const [copied, setCopied] = useState(false);
  const { rules, officers, books, totals, asset } = snapshot;
  const { report, stage, approvals, objections } = claim;
  const nameOf = (address: string) => names[address] ?? short(address);

  const book = books.get(report.book);
  const seal = book?.people[report.person]?.seal;
  const person = seal && findPerson(people, seal);
  const address = me.signer.address;
  const closes = stage.tag === 'Approved' ? Number(stage.values[0] + rules.window) : 0;
  const open = stage.tag === 'Reported' || stage.tag === 'Approved';
  const alreadyPaid = open && book?.people[report.person]?.buried;

  const mine = [...books].find(([, candidate]) => candidate.owner === address);
  const waited = mine?.[1].people.some(({ since }) => Number(since + rules.waiting) <= now);
  const canObject =
    open && !!mine && !!waited && stampsLeft(mine[1], totals) > 0 && !objections.includes(mine[0]) && !alreadyPaid;
  const own = [book?.owner, report.book, report.director, report.family].includes(address);
  const canApprove = stage.tag === 'Reported' && officers.includes(address) && !approvals.includes(address) && !own;
  const canPay = stage.tag === 'Approved' && now >= closes && !alreadyPaid;
  const unsent = stage.tag === 'Paid' && (!stage.values[0].director.sent || !stage.values[0].family.sent);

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
        {stage.tag === 'Paid' ? (
          <>
            <Share label={nameOf(report.director)} due={stage.values[0].director} />
            <Share label={nameOf(report.family)} due={stage.values[0].family} />
          </>
        ) : (
          <div>
            <dt>Funeral director</dt>
            <dd>
              {money(report.director_fee, asset)}
              <small>{nameOf(report.director)}, the rest to the family</small>
            </dd>
          </div>
        )}
      </dl>
      {stage.tag === 'Paid' && (
        <p className="facts">
          Funeral {stage.values[0].funeral}. {count(stage.values[0].members, 'member')} gave one stamp each.
        </p>
      )}

      <div className="buttons">
        {canApprove && (
          <button
            disabled={busy}
            onClick={() => run('Approving', 'Your approval is on record', () => society.approve(me.signer, id))}
          >
            I have checked the papers. Approve
          </button>
        )}
        {(canPay || unsent) && (
          <button
            disabled={busy}
            onClick={() =>
              run('Sending the money', 'Payment sent', () => society.pay(me.signer, id))
            }
          >
            {unsent ? 'Try the unpaid share again' : 'Pay now'}
          </button>
        )}
        {canObject && (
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

  function Share({ label, due }: { label: string; due: Due }) {
    return (
      <div>
        <dt>{label}</dt>
        <dd>
          {money(due.amount, asset)}
          <small>{due.sent ? 'received' : 'the account could not receive it yet'}</small>
        </dd>
      </div>
    );
  }
}

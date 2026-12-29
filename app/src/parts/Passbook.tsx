import { stampsLeft, stampsUsed, type Book, type PersonDetails, type Rules, type Totals } from '@kumudzi/sdk';
import type { Asset } from '@stellar/stellar-sdk';
import { formatAmount } from '@kumudzi/sdk';
import { findPerson } from '../device.ts';
import { calendarDay, count, money, span } from '../words.ts';
import { Stamp } from './Stamp.tsx';

const SHOWN = 8;
const TILTS = [-14, 9, -5, 16, -9];

interface Props {
  title: string;
  yours: boolean;
  book: Book;
  rules: Rules;
  totals: Totals;
  asset: Asset;
  people: PersonDetails[];
  now: number;
}

export function Passbook({ title, yours, book, rules, totals, asset, people, now }: Props) {
  const left = stampsLeft(book, totals);
  const used = stampsUsed(book, totals);
  // Show the newest used stamps and leave most of the room for unused ones.
  const usedShown = Math.min(used, Math.max(3, SHOWN - left));
  const leftShown = Math.min(left, SHOWN - usedShown);
  const hidden = left - leftShown;

  return (
    <article className="passbook" aria-label={`Passbook of ${title}`}>
      <div className="leaf cover">
        <p className="leaf-label">Passbook</p>
        <h3>{title}</h3>
        <p className="worth">
          <strong>{money(rules.stamp * BigInt(left), asset)}</strong>
          <span>still {yours ? 'yours' : 'theirs'}, in {count(left, 'unused stamp')}</span>
        </p>
        <h4>People covered</h4>
        <ul className="covered">
          {book.people.map((person, i) => {
            const details = findPerson(people, person.seal);
            const ready = Number(person.since + rules.waiting);
            const state = person.buried
              ? 'Funeral paid'
              : ready > now
                ? `Covered in ${span(ready - now)}`
                : left > 0
                  ? 'Covered'
                  : 'No stamps left';
            return (
              <li key={i}>
                <span>
                  {details?.name ?? `Person ${i + 1}`}
                  <small>{details ? `born ${calendarDay(details.born)}` : 'name kept private'}</small>
                </span>
                <em className={state === 'Covered' ? 'ok' : undefined}>{state}</em>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="leaf stamps">
        <p className="leaf-label">
          {used > 0 ? `Has helped with ${count(used, 'funeral')}` : 'One stamp is used at each funeral'}
        </p>
        <div className="grid">
          {Array.from({ length: usedShown }, (_, i) => {
            const funeral = book.from + used - usedShown + i + 1;
            return (
              <Stamp
                key={`used-${funeral}`}
                value={formatAmount(rules.stamp)}
                postmark={`Funeral ${funeral}`}
                tilt={TILTS[funeral % TILTS.length]}
              />
            );
          })}
          {Array.from({ length: leftShown }, (_, i) => (
            <Stamp key={`left-${i}`} value={formatAmount(rules.stamp)} />
          ))}
          {Array.from({ length: SHOWN - usedShown - leftShown }, (_, i) => (
            <span key={`slot-${i}`} className="slot" />
          ))}
        </div>
        {hidden > 0 && <p className="more">and {count(hidden, 'more unused stamp')}</p>}
      </div>
    </article>
  );
}

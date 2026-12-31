/** The families in a fund, each one a piece of cloth with its money underneath. */
import type { CSSProperties } from 'react';
import { Cloth, Patchwork } from '../cloth.tsx';
import type { Member } from './fund.ts';

export interface Family {
  key: string;
  place: number;
  name: string;
  /** What they have in the fund, or nothing yet. */
  amount?: string;
  /** Their account is being made. */
  coming?: boolean;
  /** Nothing left in the fund. */
  spent?: boolean;
  /** The family everybody is looking at. */
  lit?: boolean;
  /** What just left their share for a funeral. */
  gave?: string;
  open?(): void;
}

/** Families in one row. The coins fly from place to place, so they need to know. */
const COLUMNS = 4;

export function Street({ families }: { families: Family[] }) {
  const to = families.findIndex(({ lit }) => lit);
  const giving = families.some(({ gave }) => gave);
  const focused = to >= 0 && !giving;
  const path = (from: number) =>
    to < 0
      ? undefined
      : ({ '--columns': (to % COLUMNS) - (from % COLUMNS), '--rows': Math.floor(to / COLUMNS) - Math.floor(from / COLUMNS) } as CSSProperties);
  return (
    <ul className={focused ? 'street focused' : 'street'}>
      {families.map(({ key, place, name, amount, coming, spent, lit, gave, open }, i) => (
        <li key={key} className={[amount ? 'in' : 'out', coming && 'coming', spent && 'spent', lit && 'lit'].filter(Boolean).join(' ')}>
          <button type="button" onClick={open} disabled={!open}>
            <span className="piece">
              {(amount || coming) && <Cloth place={place} />}
              {gave && (
                <i className="coin" style={path(i)}>
                  {gave}
                </i>
              )}
            </span>
            <b>{name}</b>
            <span className="amount">{amount ?? (coming ? 'joining' : name && 'not yet')}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Up to this many families fit on a phone with their names. */
export const STREET_LIMIT = 12;

export function Crowd({ members }: { members: Member[] }) {
  // One letter for each family, so that a thousand pieces are only drawn again if one changed.
  const filled = members.map(({ left }) => (left > 0 ? '1' : '0')).join('');
  return <Patchwork filled={filled} />;
}

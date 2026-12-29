import { stampsLeft } from '@kumudzi/sdk';
import { setName, useDevice } from '../device.ts';
import type { Snapshot } from '../useSociety.ts';
import { short } from '../words.ts';

interface Props {
  snapshot: Snapshot;
  now: number;
  editable: boolean;
  /** Lets an officer report a death on somebody else's book. */
  onReport?(book: string): void;
}

export function Members({ snapshot, now, editable, onReport }: Props) {
  const { names } = useDevice();
  const { books, totals, rules, officers } = snapshot;
  if (books.size === 0) return <p className="empty">Nobody has joined yet. Share the link to this page.</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Member</th>
            <th scope="col">Stamps left</th>
            <th scope="col">Standing</th>
            {onReport && <th scope="col">As an officer</th>}
          </tr>
        </thead>
        <tbody>
          {[...books].map(([id, book]) => {
            const left = stampsLeft(book, totals);
            const waiting = book.people.every(({ since }) => Number(since + rules.waiting) > now);
            const standing = left === 0 ? 'Out of stamps' : waiting ? 'Waiting period' : 'Covered';
            return (
              <tr key={id}>
                <th scope="row">
                  {editable ? (
                    <input
                      aria-label={`Name for ${short(id)}, kept on this device`}
                      placeholder={short(id)}
                      defaultValue={names[id]}
                      onBlur={(event) => setName(id, event.target.value.trim())}
                    />
                  ) : (
                    (names[id] ?? short(id))
                  )}
                  {officers.includes(id) && <small>Officer</small>}
                </th>
                <td className="number">{left}</td>
                <td className={left === 0 ? 'bad' : undefined}>{standing}</td>
                {onReport && (
                  <td>
                    <button type="button" className="quiet" onClick={() => onReport(id)}>
                      Report a death
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

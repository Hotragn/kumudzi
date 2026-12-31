/** Putting money in, for yourself or for somebody else, and taking it out. */
import { newPerson, sealOf, yourself } from '@kumudzi/sdk';
import { useId, useState } from 'react';
import { rememberPeople } from '../device.ts';
import { count, span } from '../words.ts';
import { useFundParts, type Member } from './fund.ts';
import { Action, Choice, Done, Field, NAME, Sheet } from './ui.tsx';

const PlayMoney = () => <span className="tag">Play money</span>;

const CHOICES = [2, 4, 8, 12];

function useAmounts() {
  const { worth } = useFundParts();
  return CHOICES.map((funerals) => ({ value: funerals, label: worth(funerals), note: count(funerals, 'funeral') }));
}

/** Joins a fund: who you are, who you cover, and how much you put in. */
export function JoinSheet({ onClose }: { onClose(): void }) {
  const { society, me, refresh, worth, rules } = useFundParts();
  const form = useId();
  const [funerals, setFunerals] = useState(4);
  const [people, setPeople] = useState([{ name: me?.name ?? '', born: '' }]);
  const edit = (i: number, change: object) =>
    setPeople(people.map((person, j) => (i === j ? { ...person, ...change } : person)));

  async function join() {
    const details = people.map(({ name, born }) => newPerson(name, born));
    // Saved first, because nobody can read the names back from the ledger.
    rememberPeople(details);
    await society.join(me!.signer, funerals, details.map(sealOf));
    await refresh();
    onClose();
  }

  return (
    <Sheet title={<>Put money in <PlayMoney /></>} onClose={onClose}
      foot={
        <Action submit={form} act={join} doing={`Sending ${worth(funerals)}`}>
          Put in {worth(funerals)}
        </Action>
      }
    >
      <form id={form}>
        <p>Each funeral takes {worth(1)} of it. What is not used stays yours, and you can take it out on any day.</p>
        <Choice label="How much" value={funerals} onChange={setFunerals} options={useAmounts()} />
        <h2>Who it covers</h2>
        {people.map((person, i) => (
          <div className="pair" key={i}>
            <Field label={i ? 'Family member' : 'You'} value={person.name} onChange={(event) => edit(i, { name: event.target.value })} {...NAME} problem="Enter a full name." />
            <Field label="Born" type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={person.born} onChange={(event) => edit(i, { born: event.target.value })} required problem="Enter a real date of birth." />
            {i > 0 && (
              <button type="button" className="plain" onClick={() => setPeople(people.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
        ))}
        {people.length < 12 && (
          <button type="button" className="plain" onClick={() => setPeople([...people, { name: '', born: '' }])}>
            Cover someone else in your family
          </button>
        )}
        <p className="note">
          The people who confirm compare the name and birth date with the death certificate. Neither is put on the public record. It only gets a code that nobody can turn back into a name.
          {rules.waiting > 0n && ` Your family is covered ${span(Number(rules.waiting))} after you join.`}
        </p>
      </form>
    </Sheet>
  );
}

/** On the practice street there is nothing to fill in. */
export function usePracticeJoin() {
  const { society, me, refresh } = useFundParts();
  return async (funerals: number) => {
    const you = yourself();
    rememberPeople([you]);
    await society.join(me!.signer, funerals, [sealOf(you)]);
    await refresh();
  };
}

export function AddSheet({ to, onClose }: { to: Member; onClose(): void }) {
  const { society, me, refresh, worth } = useFundParts();
  const [funerals, setFunerals] = useState(4);

  async function add() {
    await society.buyStamps(me!.signer, to.id, funerals);
    await refresh();
    onClose();
  }

  return (
    <Sheet title={<>{to.yours ? 'Put more in' : `Put money in for ${to.name}`} <PlayMoney /></>} onClose={onClose}>
      {!to.yours && <p>It becomes theirs. This is how somebody far away can keep their family covered.</p>}
      <Choice label="How much" value={funerals} onChange={setFunerals} options={useAmounts()} />
      <Action act={add} doing={`Sending ${worth(funerals)}`}>
        Put in {worth(funerals)}
      </Action>
    </Sheet>
  );
}

export function TakeOutSheet({ from, onClose }: { from: Member; onClose(): void }) {
  const { society, me, refresh, worth } = useFundParts();
  const steps = [...new Set([1, 2, 4, from.left])].filter((n) => n <= from.left);
  const [chosen, setFunerals] = useState(1);
  // A funeral can use some of it while this is open.
  const funerals = Math.min(chosen, from.left);
  const [taken, setTaken] = useState<{ amount: string; left: number }>();
  const options = steps.map((n) => ({ value: n, label: worth(n), note: n === from.left ? 'everything' : undefined }));

  async function take() {
    const next = { amount: worth(funerals), left: from.left - funerals };
    await society.cashIn(me!.signer, from.id, funerals);
    setTaken(next);
    void refresh();
  }

  if (taken) {
    return (
      <Sheet title={`${taken.amount} is back with you`} onClose={onClose} foot={<Done onClose={onClose} />}>
        <p>
          It is in your own account again, and nobody had to agree.{' '}
          {taken.left ? `You still have ${worth(taken.left)} in the fund.` : 'You have nothing left in the fund, so your family is not covered any more.'}
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Take money out" onClose={onClose}>
      <p>You have {worth(from.left)} in the fund. It is yours until a funeral uses it, and nobody has to agree.</p>
      <Choice label="How much" value={funerals} onChange={setFunerals} options={options} />
      {funerals === from.left && <p className="note">With nothing left in the fund, your family is not covered any more.</p>}
      <Action act={take} doing={`Taking out ${worth(funerals)}`}>
        Take out {worth(funerals)}
      </Action>
    </Sheet>
  );
}

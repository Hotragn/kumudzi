/** Putting money in, for yourself or for somebody else, and taking it out. */
import { newPerson, yourself, type PersonDetails } from '@kumudzi/sdk';
import { useId, useState } from 'react';
import { findPerson, rememberPeople, useDevice } from '../device.ts';
import { count, day, list, span, spell } from '../words.ts';
import { calendar, isSamePerson } from '../rules.ts';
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
  const { society, me, refresh, worth, rules, namesKey, officers, nameOf, practice } = useFundParts();
  const form = useId();
  const [funerals, setFunerals] = useState(4);
  const [people, setPeople] = useState([{ name: me?.name ?? '', born: '' }]);
  const edit = (i: number, change: object) =>
    setPeople(people.map((person, j) => (i === j ? { ...person, ...change } : person)));

  async function join() {
    const details = people.map(({ name, born }) => newPerson(name, born));
    const twice = details.find((person, i) => details.slice(0, i).some((other) => isSamePerson(other, person)));
    if (twice) throw new Error(`${twice.name} is in this list twice.`);
    rememberPeople(details);
    await society.join(me!.signer, funerals, details, namesKey);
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
        <p>Each funeral takes {worth(1)} of it. What is not used stays yours. If you ask for it back, it returns after {span(Number(rules.notice))}.</p>
        <Choice label="How much" value={funerals} onChange={setFunerals} options={useAmounts()} />
        {!practice && (
          <p>
            A death is confirmed by {spell(rules.approvals)} of these people: <b>{list(officers.map(nameOf))}</b>. Only put money in if you know them and trust them not to lie together.
          </p>
        )}
        <h2>Who it covers</h2>
        {people.map((person, i) => (
          <div className="pair" key={i}>
            <PersonFields label={i ? 'Family member' : 'You'} person={person} onChange={(change) => edit(i, change)} />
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
          Names and birth dates are locked before they are stored. Only people who were invited to this fund can read them. The people who confirm compare them with the death certificate.
          {rules.waiting > 0n && ` Your family is covered ${span(Number(rules.waiting))} after you join.`}
        </p>
      </form>
    </Sheet>
  );
}

function PersonFields({ label, person, onChange }: { label: string; person: { name: string; born: string }; onChange(change: { name?: string; born?: string }): void }) {
  return (
    <>
      <Field label={label} value={person.name} onChange={(event) => onChange({ name: event.target.value })} {...NAME} problem="Enter a full name." />
      <Field label="Born" type="date" min="1900-01-01" max={calendar(new Date())} value={person.born} onChange={(event) => onChange({ born: event.target.value })} required problem="Enter a real date of birth." />
    </>
  );
}

/** A baby, a new wife, a father who moved in. */
export function CoverSheet({ family, onClose }: { family: Member; onClose(): void }) {
  const { society, me, refresh, rules, namesKey } = useFundParts();
  const { people: known } = useDevice();
  const [person, setPerson] = useState({ name: '', born: '' });

  async function cover() {
    const details = newPerson(person.name, person.born);
    const covered = family.book.people.flatMap(({ seal, buried }) => (buried ? [] : (findPerson(known, seal) ?? [])));
    if (covered.some((other) => isSamePerson(other, details))) throw new Error(`${details.name} is already covered.`);
    rememberPeople([details]);
    const all: PersonDetails[] = [...family.book.people.flatMap(({ seal }) => findPerson(known, seal) ?? []), details];
    await society.addPerson(me!.signer, family.id, all, namesKey);
    await refresh();
    onClose();
  }

  return (
    <Sheet title="Cover someone else" onClose={onClose}>
      <p>
        It costs nothing more. {rules.waiting > 0n ? `They are covered ${span(Number(rules.waiting))} from now.` : 'They are covered from now on.'}
      </p>
      <form>
        <PersonFields label="Their name" person={person} onChange={(change) => setPerson({ ...person, ...change })} />
        <Action submit act={cover} doing="Adding them">
          Cover them
        </Action>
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
    await society.join(me!.signer, funerals, [you]);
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

/** "in 40 seconds" or "on 30 January 2027" */
export function when(ends: number, now: number): string {
  const left = ends - now;
  if (left > 50 && left < 90) return 'in about a minute';
  return left < 86_400 ? `in ${span(Math.max(1, left))}` : `on ${day(ends)}`;
}

/** Asks for money back. It returns after a while, so that nobody can leave when somebody has died. */
export function TakeOutSheet({ from, onClose }: { from: Member; onClose(): void }) {
  const { society, me, refresh, worth, rules, practice, now } = useFundParts();
  const steps = [...new Set([1, 2, 4, from.left])].filter((n) => n <= from.left);
  const [chosen, setFunerals] = useState(from.left);
  // A funeral can use some of it while this is open.
  const funerals = Math.min(chosen, from.left);
  const [asked, setAsked] = useState<{ amount: string; ends: number }>();
  const options = steps.map((n) => ({ value: n, label: worth(n), note: n === from.left ? 'everything' : undefined }));
  const notice = span(Number(rules.notice));

  async function ask() {
    const { value } = await society.giveNotice(me!.signer, from.id, from.left - funerals);
    setAsked({ amount: worth(funerals), ends: Number(value.notice.ends) });
    void refresh();
  }

  if (asked) {
    return (
      <Sheet title={`${asked.amount} is coming back to you`} onClose={onClose} foot={<Done onClose={onClose} />}>
        <p>You can collect it {when(asked.ends, now)}. If somebody dies before that, you still give to their funeral, and you are still covered. Until then you can change your mind.</p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Take money out" onClose={onClose}>
      <p>
        You have {worth(from.left)} in the fund. It is yours, and nobody has to agree. It comes back {notice} after you ask{practice && ', and in a real fund after about 30 days'}.
      </p>
      <p>Until then it still counts. So nobody can rush to take money out when they hear that somebody has died.</p>
      <Choice label="How much" value={funerals} onChange={setFunerals} options={options} />
      {funerals === from.left && <p className="note">After that, your family is not covered any more.</p>}
      <Action act={ask} doing="Asking the fund">
        Ask for {worth(funerals)} back
      </Action>
    </Sheet>
  );
}

/** Money that was asked back: when it comes, and the buttons for it. */
export function Returning({ from }: { from: Member }) {
  const { society, me, refresh, worth, now } = useFundParts();
  const { back, ends, ready } = from.asked!;
  const act = (action: () => Promise<unknown>) => async () => {
    await action();
    await refresh();
  };
  if (ends > now) {
    return (
      <>
        <p className="how">
          {worth(back)} of it comes back to you {when(ends, now)}. Until then it still helps when somebody dies.
        </p>
        <Action kind="soft" act={act(() => society.cancelNotice(me!.signer, from.id))} doing="Telling the fund">
          Leave it in the fund
        </Action>
      </>
    );
  }
  return (
    <>
      <p className="how">
        {ready > now ? `A death was just confirmed, so your money still waits for it. You can collect your ${worth(back)} ${when(ready, now)}.` : `Your ${worth(back)} is ready.`}
      </p>
      {ready <= now && (
        <Action act={act(() => society.collect(me!.signer, from.id))} doing={`Sending you ${worth(back)}`}>
          Collect {worth(back)}
        </Action>
      )}
    </>
  );
}

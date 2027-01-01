/** A family asks the fund to pay for a funeral. The people who confirm answer here. */
import { CERTIFICATE, certificateFile, explorer, paperHash, type Claim } from '@kumudzi/sdk';
import { useState, type CSSProperties } from 'react';
import { Cloth } from '../cloth.tsx';
import { dayOfDeath, isInvolved, isSamePerson, stateOf } from '../rules.ts';
import { calendarDay, count, first, list, possessive, span, spell } from '../words.ts';
import { useFundParts } from './fund.ts';
import { Action, Cross, Done, Field, Share, Sheet, Tick } from './ui.tsx';

export const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** How a request would divide the money today, or did when it was paid. */
function useShares(claim: Claim) {
  const { rules, totals } = useFundParts();
  const { report, stage } = claim;
  if (stage.tag === 'Paid') {
    const { director, family, members } = stage.values[0];
    return { home: director.amount, family: family.amount, members };
  }
  const total = rules.stamp * BigInt(totals.active);
  const home = report.director_fee < total ? report.director_fee : total;
  return { home, family: total - home, members: totals.active };
}

/** Whose mother, sister or neighbour, in as many words as this device knows. */
export function useAbout(claim: Claim) {
  const { whoDied, firstOf, practice, mine } = useFundParts();
  const person = whoDied(claim);
  const yours = claim.report.book === mine?.id;
  const family = `${possessive(yours ? 'You' : firstOf(claim.report.book))} family`;
  let died = person ? person.name : `Somebody in ${family}`;
  if (practice) died = claim.report.person === 0 ? firstOf(claim.report.book) : `Ruth’s mother, ${first(person?.name ?? 'Grace')},`;
  return { person, yours, family, died };
}

/** Whether a member may still say that something is wrong. */
function useCanDoubt(claim: Claim) {
  const fund = useFundParts();
  const { mine, rules, now } = fund;
  const state = stateOf(claim, fund);
  const waited = mine?.book.people.some(({ since }) => Number(since + rules.waiting) <= now);
  return (state === 'asking' || state === 'waiting') && !!mine && !!waited && mine.left > 0 && !(mine.asked?.leaving && mine.asked.ends <= now) && !claim.objections.includes(mine.id);
}

/** Who else in the fund has this name and birth date, as far as this device can read. The contract cannot know. */
function useTwin({ report }: Claim): 'paid' | 'covered' | undefined {
  const { books, whoDied, nameOfSeal } = useFundParts();
  const person = whoDied({ report } as Claim);
  if (!person) return undefined;
  const twins = [...books].flatMap(([id, { people }]) =>
    people.filter((_, i) => id !== report.book || i !== report.person).filter(({ seal }) => {
      const other = nameOfSeal(seal);
      return other && isSamePerson(other, person);
    }),
  );
  return twins.some(({ buried }) => buried) ? 'paid' : twins.length ? 'covered' : undefined;
}

export function RequestSheet({ id, onClose }: { id: number; onClose(): void }) {
  const fund = useFundParts();
  const { claims, books, society, me, mine, confirms, refresh, firstOf, nameOf, show, rules, practice, now, invitation, toStop } = fund;
  const [doubting, setDoubting] = useState<'doubt' | 'stop'>();
  /** One answer at a time. The other button is gone until this one has arrived. */
  const [answering, setAnswering] = useState(false);
  const claim = claims.get(id)!;
  const { report, approvals, objections } = claim;
  const { person, family, died } = useAbout(claim);
  const shares = useShares(claim);
  const twin = useTwin(claim);
  const [compared, setCompared] = useState(false);
  const state = stateOf(claim, fund);
  const address = me?.signer.address;
  const involved = !!address && isInvolved(address, claim, books);
  const canConfirm = state === 'asking' && confirms && !involved && !approvals.includes(address!) && !(mine && objections.includes(mine.id));
  const canDoubt = useCanDoubt(claim) && !involved;
  // Whoever it is about knows best who is alive. Their word closes the request, until it is paid.
  const canStop = mine?.id === report.book && ['asking', 'waiting', 'ready'].includes(state);
  const aboutYou = canStop && report.person === 0;

  /** Enough of an account to compare it on the phone with the family. */
  const ending = (account: string) => (practice ? undefined : `Account ending in ${account.slice(-6)}`);

  const send = async (action: () => Promise<unknown>) => {
    setAnswering(true);
    try {
      await action();
      await refresh();
      onClose();
    } finally {
      setAnswering(false);
    }
  };

  if (doubting) {
    return (
      <Sheet
        title={doubting === 'stop' ? 'Stop this request?' : 'Is something wrong?'}
        onClose={onClose}
        foot={
          <>
            <Action key="object" act={() => send(() => society.object(me!.signer, mine!.id, id))} doing="Sending your answer">
              {doubting === 'stop' ? 'Yes, stop it' : 'Yes, something is wrong'}
            </Action>
            {!answering && (
              <button type="button" className="soft" onClick={() => setDoubting(undefined)}>
                Go back
              </button>
            )}
          </>
        }
      >
        {doubting === 'stop' ? (
          <p>It is about your own family, so your word alone closes it. Nothing is paid, and everyone in the fund will see that you said so.</p>
        ) : (
          <p>
            Everyone in the fund will see that you said so, and you cannot take it back. If {spell(toStop)} members say it, the request is closed and nothing is paid.
          </p>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet
      title={canConfirm ? 'Can you confirm this?' : aboutYou ? 'Somebody says that you have died' : practice || state === 'waiting' || state === 'ready' ? `${died} has died` : state === 'asking' ? (involved ? 'The fund has your request' : 'A death was reported') : state === 'refused' ? 'This request was closed' : 'This funeral was already paid'}
      onClose={onClose}
      foot={
        (canConfirm || canDoubt || canStop || (state === 'ready' && me)) && (
          <>
            {canConfirm && !practice && !compared && <p className="note">You have not compared the certificate yet.</p>}
            {canConfirm && (
              <Action key="approve" act={() => send(() => society.approve(me!.signer, id))} doing="Confirming">
                Yes, I confirm it
              </Action>
            )}
            {state === 'ready' && me && !aboutYou && (
              <Action act={() => send(() => society.pay(me.signer, id))} doing={`Sending ${show(shares.home + shares.family)}`}>
                Send the money
              </Action>
            )}
            {canStop && !answering && (
              <button type="button" className={aboutYou ? 'main' : 'soft'} onClick={() => setDoubting('stop')}>
                {aboutYou ? 'I am alive. Stop it' : 'Stop this request'}
              </button>
            )}
            {canDoubt && !answering && (
              <button type="button" className="soft" onClick={() => setDoubting('doubt')}>
                Something is wrong
              </button>
            )}
          </>
        )
      }
    >
      {practice && same(report.papers, paperHash(certificateFile())) ? (
        <>
          {canConfirm && (
            <p>
              Ruth asks for <b>{show(shares.home + shares.family)}</b>: {show(shares.home)} for the funeral home and {show(shares.family)} for her family. You know Ruth, so in real life you would call her first.
            </p>
          )}
          <Certificate />
        </>
      ) : (
        <Papers claim={claim} name={person?.name} born={person?.born} yours={involved} onMatch={setCompared} />
      )}

      {twin && !practice && (
        <p className="problem">
          {twin === 'paid' ? 'The fund has already paid for somebody with this name and birth date. Ask the family before you answer.' : 'Somebody with this name and birth date is covered a second time in this fund. The fund should pay only once.'}
        </p>
      )}

      <Split
        title="Who will be paid"
        parts={[
          { name: known(nameOf(report.director), 'The funeral home'), code: ending(report.director), amount: show(shares.home) },
          { name: known(firstOf(report.family), family), code: ending(report.family), amount: show(shares.family) },
        ].filter((_, i) => i === 1 || shares.home > 0n || report.director !== report.family)}
      />
      <p className="note">
        {!practice && !involved && 'Compare the account endings with the family. Names are only what somebody typed in. '}
        {count(shares.members, 'family gives', 'families give')} {show(rules.stamp)} each. The money cannot go to anybody else.
        {['asking', 'waiting', 'ready'].includes(state) && ' Somebody who asks for their own money back now still gives, if the money is sent soon.'}
      </p>

      <ul className="answers">
        {approvals.map((who) => (
          <li key={who}>
            <Tick /> {firstOf(who)} confirmed it
          </li>
        ))}
        {objections.map((who) => (
          <li key={who}>
            <Cross /> {firstOf(who)} said something is wrong
          </li>
        ))}
      </ul>

      {canConfirm && !canDoubt && !answering && (
        <p className="note">If something is wrong, do not confirm it, and tell the others. Only families with money in the fund can object.</p>
      )}
      {!practice && mine?.left === 0 && !involved && !canConfirm && (state === 'asking' || state === 'waiting') && (
        <p className="note">You have no money in the fund now, so you cannot object. If something is wrong, tell the others.</p>
      )}
      {involved && state === 'asking' && (
        <>
          <p className="note">
            It takes {spell(rules.approvals)} people to confirm this. You cannot confirm a request that pays you or your family.
          </p>
          {!aboutYou && (
            <Share link={invitation} text={`${died} has died. Please look at the request in ${rules.name}.`}>
              Tell the group
            </Share>
          )}
        </>
      )}
      {state === 'waiting' && claim.stage.tag === 'Approved' && (
        <p className="note">
          {list(approvals.map(firstOf))} confirmed it. Members have {span(Number(claim.stage.values[0] + rules.window) - now)} left to say that something is wrong. Then the money can go.
        </p>
      )}
      {!practice && !involved && mine && (state === 'asking' || state === 'waiting') && (
        <>
          <p className="note">Phones do not ring by themselves. Make sure that everybody has seen this.</p>
          <Share link={invitation} text={`A death was reported in ${rules.name}. Please look at it, and say so if something is wrong.`} kind="soft">
            Tell the group
          </Share>
        </>
      )}
      {state === 'refused' && <p className="note">{objections.includes(report.book) ? `${firstOf(report.book)} said that it is not true` : 'Enough members said that something is wrong'}, so nothing was paid. If it was a mistake, the family can ask again, and everybody can object again.</p>}
    </Sheet>
  );
}

/** A name, or what to call them if this device does not know it. */
const known = (name: string, other: string) => (name === 'Somebody' ? other : name);

function Split({ title, parts }: { title: string; parts: { name: string; code?: string; amount: string; sent?: boolean }[] }) {
  return (
    <dl className="split" aria-label={title}>
      {parts.map(({ name, code, amount, sent }) => (
        <div key={name}>
          <dt>
            {name}
            {code && <small>{code}</small>}
            {sent === false && <small>Their account could not receive it yet</small>}
          </dt>
          <dd>
            {amount} {sent && <Tick />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Certificate() {
  const { title, name, born, place, number } = CERTIFICATE;
  return (
    <figure className="certificate">
      <figcaption>Sent by Ruth</figcaption>
      <h2>{title}</h2>
      <dl>
        <div>
          <dt>Name</dt>
          <dd>{name}</dd>
        </div>
        <div>
          <dt>Born</dt>
          <dd>{calendarDay(born)}</dd>
        </div>
        <div>
          <dt>Died</dt>
          <dd>Today</dd>
        </div>
        <div>
          <dt>Signed</dt>
          <dd>{place}</dd>
        </div>
      </dl>
      <small>{number}, an example for this practice fund</small>
    </figure>
  );
}

/** Who died and when. Everybody but the family can compare their copy of the certificate. */
function Papers({ claim, name, born, yours, onMatch }: { claim: Claim; name?: string; born?: string; yours: boolean; onMatch(match: boolean): void }) {
  const [match, setMatch] = useState<boolean>();

  async function compare(file?: File) {
    const match = file && same(paperHash(new Uint8Array(await file.arrayBuffer())), claim.report.papers);
    setMatch(match);
    onMatch(!!match);
  }

  return (
    <>
      <p>
        {name
          ? `${name}, born ${calendarDay(born!)}, died on ${calendarDay(dayOfDeath(claim.report.died))}.`
          : `Died on ${calendarDay(dayOfDeath(claim.report.died))}. Open the fund’s invitation again to see the name.`}
      </p>
      {!yours && (
        <Field
          label="Check the death certificate"
          hint="Choose the copy the family sent you. It is only compared, and it never leaves this device."
          type="file"
          onChange={(event) => void compare(event.target.files?.[0])}
        />
      )}
      <p role="status" className={match ? 'good' : 'bad'}>
        {match === true && 'This is the same file the family reported with.'}
        {match === false && 'This is a different file from the one the family reported with.'}
      </p>
    </>
  );
}

/** The families' cloths come together in the one that needs help. */
function Gather({ to }: { to: string }) {
  const { members } = useFundParts();
  const receiver = members.find(({ id }) => id === to);
  const givers = members.filter(({ id }) => id !== to).slice(0, 7);
  if (!receiver) return null;
  return (
    <div className="gather" aria-hidden="true">
      <div>
        {givers.map(({ id, place }, i) => (
          <span key={id} style={{ '--from': i - (givers.length - 1) / 2 } as CSSProperties}>
            <Cloth place={place} />
          </span>
        ))}
      </div>
      <Cloth place={receiver.place} className="receiver" />
    </div>
  );
}

/** What a funeral was paid. Opens by itself when the money goes. */
export function PaidSheet({ id, hash, onClose }: { id: number; hash?: string; onClose(): void }) {
  const { claims, firstOf, nameOf, show, rules, toStop, mine, me, worth, practice, society, refresh } = useFundParts();
  const claim = claims.get(id)!;
  const { home, family, members } = useShares(claim);
  const about = useAbout(claim);
  const { report, stage } = claim;
  if (stage.tag !== 'Paid') return null;
  const { director, family: theirs } = stage.values[0];
  const complete = director.sent && theirs.sent;

  async function again() {
    await society.pay(me!.signer, id);
    await refresh();
  }

  return (
    <Sheet
      title={complete ? `${about.yours ? 'Your family' : about.family} has the money` : 'Part of the money is still waiting'}
      onClose={onClose}
      foot={
        <>
          {!complete && me && (
            <Action act={again} doing="Trying again">
              Try to send it again
            </Action>
          )}
          <Done onClose={onClose} />
        </>
      }
    >
      <div className="moment">
        <Gather to={report.book} />
        <p className="sum">{show(home + family)}</p>
        <p className="how">
          {show(rules.stamp)} from each of {count(members, 'family', 'families')}
        </p>
      </div>
      {mine && claim.objections.includes(mine.id) && (
        <p>
          You said that something is wrong, and everyone can see that. But {list(claim.approvals.map(firstOf))} confirmed it, and it takes {spell(toStop)} objections to stop a payment.
        </p>
      )}
      <Split
        title="Who was paid"
        parts={[
          { name: known(nameOf(report.director), 'The funeral home'), amount: show(home), sent: director.sent },
          { name: known(firstOf(report.family), 'The family'), amount: show(family), sent: theirs.sent },
        ].filter((_, i) => i === 1 || home > 0n)}
      />
      <p>
        {complete ? 'It went straight to them. Nobody held it in between.' : 'It stays in the fund for them, and anybody can try again.'}
        {mine && ` You have ${worth(mine.left)} left in the fund.`}
      </p>
      {practice && <p className="note">This was quick because it is practice. In a real fund, everyone first gets time to say if something is wrong.</p>}
      {hash && (
        <a className="plain" href={explorer('tx', hash)} target="_blank" rel="noreferrer">
          See this payment on the public record
        </a>
      )}
    </Sheet>
  );
}

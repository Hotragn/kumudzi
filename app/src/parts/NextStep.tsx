/** The one thing to do now. It stays at the bottom of a phone, under the thumb. */
import { PRACTICE, addressOf, practiceActor } from '@kumudzi/sdk';
import { useEffect, useRef, type ReactNode } from 'react';
import { capital, count, first, list, span, spell } from '../words.ts';
import { isInvolved, stateOf } from '../rules.ts';
import { useFundParts } from './fund.ts';
import { usePracticeJoin, when } from './Money.tsx';
import { InviteButton } from './People.tsx';
import { useAbout } from './Request.tsx';
import { useTriedAll, type Attempts } from './Steal.tsx';
import { Action } from './ui.tsx';

export type Open =
  | { sheet: 'join' | 'ask' | 'account' | 'check' | 'steal' | 'take' | 'replace' }
  | { sheet: 'request' | 'paid'; claim: number }
  | { sheet: 'person' | 'add' | 'cover' | 'report'; member: string }
  | { sheet: 'let-in'; address: string; name: string };

export function Bar({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  const heading = useRef<HTMLElement>(null);
  const shown = useRef(title);
  useEffect(() => {
    // The button that led here is gone. Without this, a keyboard would have to start again at the top.
    if (shown.current !== title && document.activeElement === document.body) heading.current!.focus({ preventScroll: true });
    shown.current = title;
  }, [title]);
  return (
    <aside className="bar">
      <div role="status">
        <strong ref={heading} tabIndex={-1}>
          {title}
        </strong>
        {children && <p>{children}</p>}
      </div>
      {action}
    </aside>
  );
}

const Go = ({ onClick, children }: { onClick(): void; children: ReactNode }) => (
  <button type="button" className="main" onClick={onClick}>
    {children}
  </button>
);

const Wait = ({ children }: { children: ReactNode }) => (
  <>
    <span className="spinner" aria-hidden="true" /> {children}
  </>
);

interface Step {
  /** People who still have to let you in, once that is known. */
  needed?: number;
  tried: Attempts;
  /** The coins are on their way. */
  giving: boolean;
  /** Whether the visitor has read that they are in, and wants to go on. */
  started: boolean;
  onStart(): void;
  open(next: Open): void;
}

export function NextStep(step: Step) {
  const fund = useFundParts();
  if (step.giving) {
    return <Bar title={`Every family gives ${fund.worth(1)}.`}>It goes straight to the people in the request.</Bar>;
  }
  return fund.practice ? <PracticeStep {...step} /> : <RealStep {...step} />;
}

function PracticeStep({ tried, started, onStart, open }: Step) {
  const { mine, claims, worth, totals, practice, now } = useFundParts();
  const triedAll = useTriedAll(tried);
  const ruth = addressOf(practiceActor(practice!.actors, 'ruth'));
  const join = usePracticeJoin();

  if (!mine) {
    const amount = worth(PRACTICE.stamps);
    return (
      <Bar
        title="You live here too. Will you join them?"
        action={
          <Action act={() => join(PRACTICE.stamps)} doing={`Sending your ${amount}`}>
            Put in {amount}
          </Action>
        }
      >
        That covers you, and pays your part of the next {count(PRACTICE.stamps, 'funeral')}.
      </Bar>
    );
  }
  if (!started) {
    return (
      <Bar title="You’re in. You are covered." action={<Go onClick={onStart}>Continue</Go>}>
        A real fund has a waiting time before cover starts. Here it starts at once.
      </Bar>
    );
  }
  if (totals.funerals === 0) {
    const [id] = [...claims].find(([, { report }]) => report.book === ruth) ?? [];
    return id === undefined ? (
      <Bar title="Months go by.">
        <Wait>Then Ruth writes to the fund.</Wait>
      </Bar>
    ) : (
      <PracticeRequest id={id} open={open} />
    );
  }
  if (!triedAll) {
    return (
      <Bar title="Is the rest safe?" action={<Go onClick={() => open({ sheet: 'steal' })}>Try to take it</Go>}>
        There is still {worth(totals.stamps)} in the fund. See whether you can get at it.
      </Bar>
    );
  }
  return (
    <Bar
      title="That is how Kumudzi works."
      action={
        <a className="button main" href="#/new">
          Start a fund with your people
        </a>
      }
    >
      {mine.asked && mine.asked.ready <= now ? (
        <>
          Your {worth(mine.asked.back)} is ready.{' '}
          <button type="button" className="inline" onClick={() => document.querySelector('.yours')!.scrollIntoView({ block: 'center' })}>
            Go and collect it
          </button>
        </>
      ) : !mine.left
        ? 'You left, and what you had not used came back to you. Nobody had to agree.'
        : mine.asked
          ? `Your ${worth(mine.asked.back)} comes back to you ${when(mine.asked.ready, now)}.`
          : `Your ${worth(mine.left)} stays in the fund for the next funeral.`}
    </Bar>
  );
}

function PracticeRequest({ id, open }: { id: number; open(next: Open): void }) {
  const fund = useFundParts();
  const { claims, firstOf, mine } = fund;
  const claim = claims.get(id)!;
  const { died } = useAbout(claim);
  const title = `${died} has died.`;
  if (stateOf(claim, fund) !== 'asking') {
    const doubted = claim.objections.includes(mine!.id);
    return (
      <Bar title={doubted ? `${list(claim.approvals.map(firstOf))} both confirmed it.` : 'Two people have confirmed it.'}>
        <Wait>
          {doubted && 'You were the only one who said no, and it takes two. '}The money is on its way to {first(firstOf(claim.report.book))}.
        </Wait>
      </Bar>
    );
  }
  if (claim.objections.includes(mine!.id)) {
    return (
      <Bar title="You said that something is wrong.">
        <Wait>Nothing is paid unless another person confirms it. Esnath is looking at it.</Wait>
      </Bar>
    );
  }
  if (!claim.approvals.length) {
    return (
      <Bar title={title}>
        <Wait>Ruth has asked the fund for help. Daniel is looking at the certificate she sent.</Wait>
      </Bar>
    );
  }
  return (
    <Bar title={title} action={<Go onClick={() => open({ sheet: 'request', claim: id })}>Look at the certificate</Go>}>
      Daniel confirmed it for the fund. One more person has to, and you can.
    </Bar>
  );
}

function RealStep({ needed, open }: Step) {
  const fund = useFundParts();
  const { mine, me, books, claims, confirms, worth, members, rules, totals, officers, now } = fund;
  const address = me?.signer.address;
  const going = [...claims].filter(([, claim]) => ['asking', 'waiting', 'ready'].includes(stateOf(claim, fund)));
  const [forYou] =
    going.find(
      ([, claim]) =>
        stateOf(claim, fund) === 'asking' &&
        confirms &&
        !isInvolved(address!, claim, books) &&
        ![...claim.approvals, ...claim.objections].includes(address!),
    ) ?? [];

  // Being asked to confirm comes first, then what became of your answer, then your own place in the fund.
  if (forYou !== undefined) return <RequestBar id={forYou} forYou open={open} />;
  const [aboutYou] = going.find(([, { report }]) => report.book === mine?.id && report.person === 0) ?? [];
  if (aboutYou !== undefined) {
    return (
      <Bar title="Somebody says that you have died" action={<Go onClick={() => open({ sheet: 'request', claim: aboutYou })}>Look at it</Go>}>
        If that is not true, you can stop it alone.
      </Bar>
    );
  }
  const answered = going.find(([, claim]) => claim.approvals.includes(address!))?.[0];
  if (!mine && answered !== undefined) return <RequestBar id={answered} open={open} />;
  if (!mine) {
    // A link to somebody's trial, opened on another phone.
    if (rules.name === PRACTICE.name && rules.window === 0n && officers.length === 8) {
      return (
        <Bar
          title="This is somebody else’s practice fund"
          action={
            <a className="button main" href="#/try">
              Try one yourself
            </a>
          }
        >
          You can look around. To take part, open one of your own.
        </Bar>
      );
    }
    // Unknown so far, or a share that already belongs to somebody else.
    if (me && (needed === undefined || books.has(me.signer.address))) return null;
    if (!me || needed) {
      return (
        <Bar title={`Do you belong to ${rules.name}?`} action={<Go onClick={() => open({ sheet: 'ask' })}>{me ? 'Ask to be let in' : 'Join this fund'}</Go>}>
          Each family gives {worth(1)} when somebody dies.
        </Bar>
      );
    }
    return (
      <Bar title={members.length ? 'You can join now' : 'You go first'} action={<Go onClick={() => open({ sheet: 'join' })}>Put your money in</Go>}>
        Each family gives {worth(1)} when somebody dies.
      </Bar>
    );
  }
  if (mine.left === 0) {
    return (
      <Bar title="You have no money in the fund" action={<Go onClick={() => open({ sheet: 'add', member: mine.id })}>Put money in</Go>}>
        Your family is not covered until you put money in.
      </Bar>
    );
  }
  if (going.length > 0) return <RequestBar id={going[0]![0]} open={open} />;
  if (mine.asked && mine.asked.ready <= now) {
    return <Bar title={`Your ${worth(mine.asked.back)} is ready`}>You asked for it back. Collect it under “Your money”.</Bar>;
  }
  if (mine.left === 1 && !mine.asked && totals.funerals > 0) {
    return (
      <Bar title="Your money lasts for one more funeral" action={<Go onClick={() => open({ sheet: 'add', member: mine.id })}>Put more in</Go>}>
        After that your family is not covered. A relative abroad can also pay for you.
      </Bar>
    );
  }
  if (members.length === 1) {
    return (
      <Bar title="Now bring the others in" action={<InviteButton kind="main" />}>
        The more families there are, the more each one receives.
      </Bar>
    );
  }
  return null;
}

function RequestBar({ id, forYou, open }: { id: number; forYou?: boolean; open(next: Open): void }) {
  const fund = useFundParts();
  const { claims, rules, toStop, firstOf, me, now } = fund;
  const claim = claims.get(id)!;
  const { died, person, family } = useAbout(claim);
  const state = stateOf(claim, fund);
  const title = state === 'asking' ? 'A death was reported' : `${died} has died.`;
  const look = (label: string) => <Go onClick={() => open({ sheet: 'request', claim: id })}>{label}</Go>;

  if (state === 'ready') {
    const objections = claim.objections.length;
    return (
      <Bar title="The time to object is over." action={look(me ? 'Send the money' : 'See the request')}>
        {objections ? `${count(objections, 'member', 'members')} objected, and it takes ${spell(toStop)} to stop it.` : 'Nobody objected.'} The money can go now.
      </Bar>
    );
  }
  if (state === 'waiting' && claim.stage.tag === 'Approved') {
    return (
      <Bar title={title} action={look('See the request')}>
        It is confirmed. If something is wrong, members can say so for {span(Number(claim.stage.values[0] + rules.window) - now)} more.
      </Bar>
    );
  }
  const missing = rules.approvals - claim.approvals.length;
  return (
    <Bar title={title} action={look(forYou ? 'Look at the request' : 'See the request')}>
      It is about {person ? person.name : `somebody in ${family}`}.{' '}
      {claim.approvals.length > 0 && `${list(claim.approvals.map(firstOf))} confirmed it. `}
      {claim.objections.length > 0 && `${list(claim.objections.map(firstOf))} said something is wrong. `}
      {forYou && missing === 1 ? 'One more person has to, and you can.' : `${capital(spell(missing))} more ${missing === 1 ? 'person has' : 'people have'} to confirm it.`}
    </Bar>
  );
}

/** Walks a newcomer through one funeral, using the same page as a real society. */
import { addressOf, stampsLeft, stampsUsed, type Practice } from '@kumudzi/sdk';
import type { Identity } from '../device.ts';
import type { Snapshot } from '../useSociety.ts';
import { money, span } from '../words.ts';

interface Props {
  practice: Practice;
  snapshot: Snapshot;
  me: Identity;
  now: number;
  become(actorId: string): void;
}

interface Step {
  title: string;
  text: string;
  /** Who has to act. Nobody when the step is only waiting. */
  actor?: string;
}

const STEPS = 6;
const MOTHER = 1;

export function Guide({ practice, snapshot, me, now, become }: Props) {
  const { step, number } = nextStep(practice, snapshot, now);
  const actor = step.actor && practice.actors.find(({ id }) => id === step.actor);
  const mustSwitch = actor && actor.id !== me.actor?.id;
  return (
    <section className={number > STEPS ? 'guide finished' : 'guide'} aria-label="Practice guide">
      <p className="guide-count">{number > STEPS ? 'Finished' : `Step ${number} of ${STEPS}`}</p>
      <div aria-live="polite">
        <h2>{step.title}</h2>
        <p>{step.text}</p>
      </div>
      {mustSwitch && <button onClick={() => become(actor.id)}>Continue as {actor.name.split(' ')[0]}</button>}
      {number > STEPS && (
        <a className="button" href="#/found">
          Start your own society
        </a>
      )}
    </section>
  );
}

function nextStep(practice: Practice, { rules, totals, books, claims, asset }: Snapshot, now: number): { step: Step; number: number } {
  const you = addressOf(practice.actors.find(({ role }) => role === 'you')!);
  const book = books.get(you);
  if (!book) {
    return {
      number: 1,
      step: {
        actor: 'grace',
        title: 'You are Grace. Open your book',
        text: `Seven neighbours have already joined. Cover yourself and your mother, Agnes. Each stamp is ${money(rules.stamp, asset)} for one future funeral.`,
      },
    };
  }
  const claim = [...claims.values()].findLast(({ report, stage }) => report.book === you && report.person === MOTHER && stage.tag !== 'Stopped');
  if (!claim && stampsLeft(book, totals) + stampsUsed(book, totals) < 5) {
    return {
      number: 2,
      step: {
        actor: 'chikondi',
        title: 'Family abroad can fill the book',
        text: 'Your daughter Chikondi lives in London and holds pounds. She buys three stamps. They belong to your book, and she cannot take them back.',
      },
    };
  }
  if (!claim) {
    const ready = Number(book.people[MOTHER]!.since + rules.waiting);
    return {
      number: 3,
      step: {
        actor: 'grace',
        title: 'Your mother has died',
        text:
          ready > now
            ? `New members wait before they are covered, so nobody can join after a death. Yours ends in ${span(ready - now)}.`
            : 'Report it from your book. Say who the funeral director is and what they charge. The form is filled in for you.',
      },
    };
  }
  if (claim.stage.tag === 'Reported') {
    const officer = ['joseph', 'mercy', 'peter'].find(
      (id) => !claim.approvals.includes(addressOf(practice.actors.find((actor) => actor.id === id)!)),
    );
    return {
      number: 4,
      step: {
        actor: officer,
        title: 'Officers check the papers',
        text: `${rules.approvals} of the three officers must approve. They confirm the death and the accounts to be paid. They never hold the money.`,
      },
    };
  }
  if (claim.stage.tag === 'Approved') {
    const closes = Number(claim.stage.values[0] + rules.window);
    return {
      number: closes > now ? 5 : 6,
      step:
        closes > now
          ? {
              title: `Members can object for ${span(closes - now)}`,
              text: `If ${rules.objections} members object, the claim stops, even though officers approved it. Switch to Daniel or Ruth to see how.`,
            }
          : {
              title: 'Send the money',
              text: 'Nobody objected. Anyone can press Pay now, because the contract already knows who receives what.',
            },
    };
  }
  const payout = claim.stage.tag === 'Paid' ? claim.stage.values[0] : undefined;
  return {
    number: STEPS + 1,
    step: {
      title: `${money(payout!.director.amount + payout!.family.amount, asset)} arrived`,
      text: `${payout!.members} members gave one stamp each. Your other stamps are still yours: cash one in, or recount the society's money below.`,
    },
  };
}

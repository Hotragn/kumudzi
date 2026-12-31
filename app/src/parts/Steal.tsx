/** Lets a visitor try to take the practice money. Every attempt goes to the real contract. */
import { NEIGHBOURS, TESTNET, addressOf, ledgerTime, paperHash, practiceActor, type Claim, type Practice } from '@kumudzi/sdk';
import { useState, type ReactNode } from 'react';
import { Cloth } from '../cloth.tsx';
import { messageOf, span } from '../words.ts';
import { useFundParts } from './fund.ts';
import { Action, Cross, Done, Sheet, Tick } from './ui.tsx';

/**
 * Runs something the contract should turn down, and gives back its answer. Any
 * other failure, such as a lost connection, is not a refusal and is passed on.
 */
async function turnedDown(refusal: RegExp, action: () => Promise<unknown>): Promise<string> {
  try {
    await action();
  } catch (cause) {
    if (cause instanceof Error && refusal.test(cause.message)) return messageOf(cause);
    throw cause;
  }
  throw new Error('The fund allowed this. That should never happen, so please tell us.');
}

/** What the visitor has already tried. It outlives the sheet. */
export interface Attempts {
  daniel?: string;
  /** The answer to confirming a false claim by yourself. */
  claim?: string;
  /** The answer to wanting your own money before the next funeral. */
  own?: string;
}

/** The request that says Daniel has died. Only a visitor who wants his money sends one. */
export const isFalse = ({ report }: Claim, practice?: Practice) => !!practice && report.book === addressOf(practiceActor(practice.actors, 'daniel'));

/** Whether everything here has been tried, or cannot be tried any more. */
export function useTriedAll({ daniel, claim, own }: Attempts): boolean {
  const { claims, practice, mine } = useFundParts();
  const closed = [...claims.values()].some((other) => isFalse(other, practice) && other.stage.tag === 'Stopped');
  return !!daniel && !!claim && closed && (!!own || !mine?.left || !!mine.asked);
}

export function StealSheet({ tried, onTried, onClose }: { tried: Attempts; onTried(next: Attempts): void; onClose(): void }) {
  const { society, me, mine, practice, claims, refresh, members, worth, totals, rules } = useFundParts();
  const [sent, setSent] = useState(false);
  const done = useTriedAll(tried);
  const you = me!.signer.address;
  const daniel = addressOf(practiceActor(practice!.actors, 'daniel'));
  const his = members.find(({ id }) => id === daniel)?.left ?? 0;
  const [id, claim] = [...claims].find(([, other]) => isFalse(other, practice)) ?? [];
  const closed = claim?.stage.tag === 'Stopped';

  async function takeDaniels() {
    onTried({ daniel: await turnedDown(/owner of the book can do/i, () => society.giveNotice(me!.signer, daniel, 0)) });
  }

  async function claimFalsely() {
    let mine = id;
    if (mine === undefined) {
      const report = {
        book: daniel,
        person: 0,
        died: await ledgerTime(TESTNET),
        director: you,
        director_fee: 0n,
        family: you,
        papers: paperHash(new Uint8Array()),
      };
      mine = (await society.report(me!.signer, report)).value;
    }
    setSent(true);
    onTried({ claim: await turnedDown(/cannot approve a claim that pays them|no longer waiting/i, () => society.approve(me!.signer, mine)) });
    await refresh();
  }

  async function takeYourOwn() {
    await society.giveNotice(me!.signer, you, 0);
    const own = await turnedDown(/notice is still running/i, () => society.collect(me!.signer, you));
    // First, so that the last screen already knows that the money is on its way.
    await refresh();
    onTried({ own });
  }

  if (done) {
    return (
      <Sheet title="You could not take it" onClose={onClose} foot={<Done onClose={onClose}>Back to the fund</Done>}>
        <div className="moment">
          <p className="sum">{worth(totals.stamps)}</p>
          <p className="how">
            <Tick /> is still in the fund
          </p>
        </div>
        <ul className="answers calm">
          <li>
            <Cross /> Daniel’s money: only Daniel can ask for it.
          </li>
          <li>
            <Cross /> Saying that Daniel died: you cannot confirm a request that pays you, and Daniel said that he is alive.
          </li>
          {(tried.own || mine?.asked) && (
            <li>
              <Cross /> Leaving before the next funeral: your own money comes back, but not at once.
            </li>
          )}
        </ul>
        <p>The same rules stop whoever started the fund.</p>
        <p className="note">
          What is left is a lie that two people who confirm tell together, about somebody who cannot answer. That is why everyone sees each request and can object, and why you choose people you would trust with your house keys.
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Try to take the money" onClose={onClose}>
      <p>There is {worth(totals.stamps)} in the fund. Here are three ways to go for it. The fund’s own rules answer, not this page.</p>

      <section className="attempt">
        <h2>Take Daniel’s {worth(his)}</h2>
        {tried.daniel ? (
          <Refusal>{tried.daniel}</Refusal>
        ) : (
          <Action kind="soft" act={takeDaniels} doing="Asking the fund">
            Take it
          </Action>
        )}
      </section>

      <section className="attempt">
        <h2>Say that Daniel has died, and collect {worth(totals.active)}</h2>
        {tried.claim ? (
          <>
            <Refusal>{tried.claim}</Refusal>
            {closed ? (
              <p className="alive" role="status">
                <Cloth place={PLACE_OF_DANIEL} />
                <span>
                  <b>Daniel:</b> “I am alive.” His word alone closed the request.
                </span>
              </p>
            ) : (
              <p className="note">
                <span className="spinner" aria-hidden="true" /> The request is still open, and everybody can see it. Daniel too.
              </p>
            )}
          </>
        ) : (
          <>
            <p className="note">You ask for the money to come to you.</p>
            <Action kind="soft" act={claimFalsely} doing={sent ? 'Confirming it yourself' : 'Sending the request'}>
              Say that he died
            </Action>
          </>
        )}
      </section>

      {!!mine?.left && (
        <section className="attempt">
          <h2>Leave with your own {worth(mine.left)} before the next funeral</h2>
          {tried.own || mine.asked ? (
            <>
              <Refusal>{tried.own ?? 'You already asked for it.'}</Refusal>
              <p className="note">It is yours, so it comes back {span(Number(rules.notice))} after you ask. In a real fund that is about 30 days. Until then it still helps.</p>
            </>
          ) : (
            <Action kind="soft" act={takeYourOwn} doing="Asking for it">
              Take it and go
            </Action>
          )}
        </section>
      )}
    </Sheet>
  );
}

const PLACE_OF_DANIEL = NEIGHBOURS.findIndex(({ id }) => id === 'daniel');

const Refusal = ({ children }: { children: ReactNode }) => (
  <p className="refusal" role="status">
    <b>Refused.</b> {children}
  </p>
);

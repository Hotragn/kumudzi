/** Lets a visitor try to take the practice money. Both attempts go to the real contract. */
import { TESTNET, addressOf, ledgerTime, paperHash, practiceActor } from '@kumudzi/sdk';
import { useState, type ReactNode } from 'react';
import { messageOf } from '../words.ts';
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
  /** Set if the fund did not even take the claim, because you have no money in it. */
  claimless?: boolean;
}

export function StealSheet({ tried, onTried, onClose }: { tried: Attempts; onTried(next: Attempts): void; onClose(): void }) {
  const { society, me, practice, claims, refresh, members, worth, totals, firstOf } = useFundParts();
  const [sent, setSent] = useState(false);
  const you = me!.signer.address;
  const daniel = addressOf(practiceActor(practice!.actors, 'daniel'));
  const share = members.find(({ id }) => id === daniel)?.left ?? 0;
  const [id, claim] = [...claims].find(([, { report }]) => report.book === you) ?? [];
  const closed = claim?.stage.tag === 'Stopped';

  async function takeDaniels() {
    onTried({ daniel: await turnedDown(/owner of the book can do/i, () => society.cashIn(me!.signer, daniel, share)) });
  }

  async function claimFalsely() {
    let mine = id;
    if (mine === undefined) {
      const report = {
        book: you,
        person: 0,
        died: await ledgerTime(TESTNET),
        director: you,
        director_fee: 0n,
        family: you,
        papers: paperHash(new Uint8Array()),
      };
      try {
        mine = (await society.report(me!.signer, report)).value;
      } catch (cause) {
        if (!(cause instanceof Error) || !/had no stamps on the date/i.test(cause.message)) throw cause;
        onTried({ claim: messageOf(cause), claimless: true });
        return;
      }
    }
    setSent(true);
    onTried({ claim: await turnedDown(/cannot approve a claim that pays them|no longer waiting/i, () => society.approve(me!.signer, mine)) });
    await refresh();
  }

  const against = claim?.objections.map(firstOf).join(' and ');
  if (tried.daniel && tried.claim && (closed || tried.claimless)) {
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
            <Cross /> Daniel’s money: only Daniel can take it out.
          </li>
          <li>
            <Cross /> The false claim: {tried.claimless ? 'your family has no money in the fund, so it cannot ask for any.' : `you cannot confirm your own, and ${against} said it is not true.`}
          </li>
        </ul>
        <p>The same rules stop whoever started the fund.</p>
        <p className="note">
          Two dishonest people who confirm could still lie together. That is why everyone sees each request and can object, and why you choose people you would trust with your house keys.
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Try to take the money" onClose={onClose}>
      <p>There is {worth(totals.stamps)} in the fund. Here are two ways to go for it. The fund’s own rules answer, not this page.</p>

      <section className="attempt">
        <h2>Take Daniel’s {worth(share)}</h2>
        {tried.daniel ? (
          <Refusal>{tried.daniel}</Refusal>
        ) : (
          <Action kind="soft" act={takeDaniels} doing="Asking the fund">
            Take it
          </Action>
        )}
      </section>

      <section className="attempt">
        <h2>Claim {worth(totals.active)} for a death that did not happen</h2>
        {tried.claim ? (
          <>
            <Refusal>{tried.claim}</Refusal>
            {closed ? (
              <p className="note">{against} said it is not true, so the claim is closed.</p>
            ) : (
              !tried.claimless && (
                <p className="note">
                  <span className="spinner" aria-hidden="true" /> The claim is still open, and your neighbours can see it. They are looking at it now.
                </p>
              )
            )}
          </>
        ) : (
          <>
            <p className="note">You say that you died, and ask for the money to come to you.</p>
            <Action kind="soft" act={claimFalsely} doing={sent ? 'Confirming it yourself' : 'Sending the claim'}>
              Send a false claim
            </Action>
          </>
        )}
      </section>
    </Sheet>
  );
}

const Refusal = ({ children }: { children: ReactNode }) => (
  <p className="refusal" role="status">
    <b>Refused.</b> {children}
  </p>
);

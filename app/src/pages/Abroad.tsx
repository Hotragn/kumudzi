/** A relative opened a link that asks them to keep a family covered. They are not in the fund and need no account. */
import { PaymentFromAbroad, TESTNET, explorer, inPounds, isLeaving, matches, newPayment, practiceDollar, practicePound, stampsLeft, type PersonDetails } from '@kumudzi/sdk';
import { useRef, useState } from 'react';
import { keepPayment, paymentArrived, useDevice } from '../device.ts';
import { useFund } from '../useFund.ts';
import { capital, count, first, money, possessive } from '../words.ts';
import { Action, Choice, Tick } from '../parts/ui.tsx';

const CHOICES = [2, 4, 8, 12];

export function AbroadPage({ id, book: family, person }: { id: string; book: string; person?: PersonDetails }) {
  const { society, snapshot, error, refresh } = useFund(id);
  // From an earlier visit, if the page was closed before the money arrived.
  const unfinished = useDevice().payments[family];
  const [funerals, setFunerals] = useState(unfinished?.stamps ?? 4);
  const payment = useRef<PaymentFromAbroad>(undefined);
  const started = !!unfinished;
  const [paid, setPaid] = useState<{ exchange?: string; hash?: string; left: number }>();
  const book = snapshot?.books.get(family);

  // The name has to open one of the seals on the ledger, or anybody could ask for money in another family's name.
  if (!snapshot || !book || !person || !book.people.some(({ seal, buried }) => !buried && matches(person, seal)) || !snapshot.asset.equals(practiceDollar(TESTNET))) {
    return (
      <div className="page notice" role="status">
        {error || snapshot ? (
          <>
            <h1>We could not open this link</h1>
            <p>{error ?? 'It does not lead to a family that can be helped this way. Ask for a new one.'}</p>
          </>
        ) : (
          <>
            <h1>One moment</h1>
            <p>
              <span className="spinner" aria-hidden="true" /> Reading the fund. This takes a few seconds.
            </p>
          </>
        )}
      </div>
    );
  }

  // In the practice fund, whoever opens this is also the family that asked.
  const practising = person.name === 'You';
  const who = first(person.name);
  const theirs = `${possessive(who)} family`;
  const { rules, totals, asset } = snapshot;
  const left = stampsLeft(book, totals);
  const dollars = (n: number) => money(rules.stamp * BigInt(n), asset);
  const pounds = (n: number) => money(inPounds(rules.stamp * BigInt(n)), practicePound(TESTNET));

  async function send() {
    // A second try goes on with the same payment, so nobody pays twice.
    payment.current ??= new PaymentFromAbroad(society, family, unfinished ?? newPayment(funerals), (pending) => keepPayment(family, pending));
    const hash = await payment.current.send();
    paymentArrived(family);
    setPaid({ exchange: payment.current.exchange, hash, left: left + funerals });
    void refresh();
  }

  if (paid) {
    return (
      <div className="page start">
        <h1>{capital(theirs)} is covered for {count(paid.left, 'funeral')}</h1>
        <p className="lead">
          <Tick /> Your {pounds(funerals)} became {dollars(funerals)} and is in the fund now.
        </p>
        <p>It belongs to {practising ? 'you' : who}. It pays {possessive(who)} part when somebody in the fund dies, and keeps the family covered.</p>
        <p className="receipts">
          {paid.exchange && (
            <a href={explorer('tx', paid.exchange)} target="_blank" rel="noreferrer">
              See the exchange
            </a>
          )}
          {paid.hash && (
            <a href={explorer('tx', paid.hash)} target="_blank" rel="noreferrer">
              See the payment
            </a>
          )}
        </p>
        <a className="button soft" href={`#/f/${id}`}>
          Look at the fund
        </a>
      </div>
    );
  }
  if (isLeaving(book, totals) && !started) {
    return (
      <div className="page notice">
        <h1>{capital(theirs)} is leaving this fund</h1>
        <p>The family asked for its money back, so the fund takes no more for it. You do not need to send anything.</p>
      </div>
    );
  }
  return (
    <div className="page start">
      <h1>Keep {theirs} covered</h1>
      <p className="lead">
        {practising ? 'This is what your relative in another country would see. You are' : `${who} is`} in {rules.name}, a fund that pays a family when someone dies. {capital(possessive(who))} money in it {left ? `is enough for ${count(left, 'more funeral', 'more funerals')}` : 'is used up, so the family is not covered'}.
      </p>
      <form>
        {started ? (
          <p>
            Your {pounds(funerals)} has not arrived in the fund yet. This page remembers it, so you can go on here and never pay twice.
          </p>
        ) : (
          <Choice label="How much" value={funerals} onChange={setFunerals} options={CHOICES.map((n) => ({ value: n, label: pounds(n), note: count(n, 'funeral') }))} />
        )}
        <Action act={send} doing={`Sending ${pounds(funerals)}`}>
          {started ? 'Finish sending' : 'Send'} {pounds(funerals)}
        </Action>
        {!practising && (
          <p className="note">
            The fund really covers somebody called {person.name}. Only pay if {who} sent you this link.
          </p>
        )}
        <p className="note">
          It arrives as {dollars(funerals)}. Stellar changes the pounds on the way, at our fixed practice rate of £0.75 for $1. This is play money, so you need no account and no bank.
        </p>
      </form>
    </div>
  );
}

/** A relative opened a link that asks them to keep a family covered. They are not in the fund and need no account. */
import { PaymentFromAbroad, TESTNET, explorer, inPounds, practiceDollar, practicePound, stampsLeft } from '@kumudzi/sdk';
import { useRef, useState } from 'react';
import { useFund } from '../useFund.ts';
import { count, first, money, possessive } from '../words.ts';
import { Action, Choice, Tick } from '../parts/ui.tsx';

const CHOICES = [2, 4, 8, 12];

export function AbroadPage({ id, book: family, name }: { id: string; book: string; name: string }) {
  const { society, snapshot, error, refresh } = useFund(id);
  const [funerals, setFunerals] = useState(4);
  const payment = useRef<PaymentFromAbroad>(undefined);
  const [started, setStarted] = useState(false);
  const [paid, setPaid] = useState<{ exchange?: string; hash?: string; left: number }>();
  const who = first(name);
  const book = snapshot?.books.get(family);

  if (!snapshot || !book || !snapshot.asset.equals(practiceDollar(TESTNET))) {
    return (
      <div className="page notice" role="status">
        {error || snapshot ? (
          <>
            <h1>We could not open this link</h1>
            <p>{error ?? 'It does not lead to a family that can be helped this way. Ask for a new one.'}</p>
          </>
        ) : (
          <>
            <h1>{name}</h1>
            <p>
              <span className="spinner" aria-hidden="true" /> Reading the fund. This takes a few seconds.
            </p>
          </>
        )}
      </div>
    );
  }

  const { rules, totals, asset } = snapshot;
  const left = stampsLeft(book, totals);
  const dollars = (n: number) => money(rules.stamp * BigInt(n), asset);
  const pounds = (n: number) => money(inPounds(rules.stamp * BigInt(n)), practicePound(TESTNET));

  async function send() {
    // A second try goes on with the same payment, so nobody pays twice.
    payment.current ??= new PaymentFromAbroad(society, family, funerals);
    setStarted(true);
    const hash = await payment.current.send();
    setPaid({ exchange: payment.current.exchange, hash, left: left + funerals });
    void refresh();
  }

  if (paid) {
    return (
      <div className="page start">
        <h1>{possessive(who)} family is covered for {count(paid.left, 'funeral')}</h1>
        <p className="lead">
          <Tick /> Your {pounds(funerals)} became {dollars(funerals)} and is in the fund now.
        </p>
        <p>It belongs to {who}. It pays {possessive(who)} part when somebody in the fund dies, and keeps the family covered.</p>
        <p>
          {paid.exchange && (
            <a href={explorer('tx', paid.exchange)} target="_blank" rel="noreferrer">
              See the exchange
            </a>
          )}
        </p>
        <p>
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
  return (
    <div className="page start">
      <h1>Keep {possessive(who)} family covered</h1>
      <p className="lead">
        {who} is in {rules.name}, a fund that pays a family when someone dies. {possessive(who)} money in it {left ? `is enough for ${count(left, 'more funeral', 'more funerals')}` : 'is used up, so the family is not covered'}.
      </p>
      <form>
        {started ? (
          <p>
            You are sending {pounds(funerals)}, which puts {dollars(funerals)} into the fund.
          </p>
        ) : (
          <Choice label="How much" value={funerals} onChange={setFunerals} options={CHOICES.map((n) => ({ value: n, label: pounds(n), note: count(n, 'funeral') }))} />
        )}
        <Action act={send} doing={`Sending ${pounds(funerals)}`}>
          Send {pounds(funerals)}
        </Action>
        <p className="note">
          It arrives as {dollars(funerals)}. Stellar changes the pounds on the way, at our fixed practice rate of £0.75 for $1. This is play money, so you need no account and no bank.
        </p>
      </form>
    </div>
  );
}

/** The practice street fills up while its accounts are made. */
import { NEIGHBOURS, PRACTICE, formatAmount } from '@kumudzi/sdk';
import { useEffect, useState } from 'react';
import { Bar } from '../parts/NextStep.tsx';
import { Street } from '../parts/Street.tsx';
import { forgetSeen, markSeen, startPractice, useOpening } from '../opening.ts';
import { first } from '../words.ts';

const whole = (amount: bigint) => `$${formatAmount(amount, 0)}`;
const SHARE = PRACTICE.stamp * BigInt(PRACTICE.stamps);

export function TryPage() {
  useState(forgetSeen);
  const { joined, fund, error, running } = useOpening();
  useEffect(() => {
    if (fund) {
      markSeen();
      location.replace(`#/f/${fund}`);
    } else if (!error) {
      void startPractice();
    }
  }, [fund, error, running]);
  return <Filling joined={joined} error={error} />;
}

/** Fills the empty half of a large screen until there is something to show there. */
export const Ahead = () => (
  <section className="ahead">
    <h2>What you will do</h2>
    <ol>
      <li>Put in {whole(SHARE)}, like everybody else.</li>
      <li>Look at a request for help, and answer it.</li>
      <li>Try to take the money for yourself.</li>
    </ol>
  </section>
);

export function Filling({ joined, error }: { joined: string[]; error?: string }) {
  const there = NEIGHBOURS.filter(({ id }) => joined.includes(id));
  return (
    <div className="page fund filling">
      <div className="pot">
        <h1>
          {PRACTICE.name} <span className="tag">Practice</span>
        </h1>
        <p className="sum">{whole(SHARE * BigInt(there.length))}</p>
        <p className="how">
          Eight families from one street. Each puts in {whole(SHARE)}. When someone dies, every family gives {whole(PRACTICE.stamp)} of it to the family that needs it.
        </p>
        <Street
          families={[
            ...NEIGHBOURS.map(({ id, name }, place) => ({
              key: id,
              place,
              name: first(name),
              amount: joined.includes(id) ? whole(SHARE) : undefined,
              coming: !joined.includes(id) && !error,
            })),
            { key: 'you', place: NEIGHBOURS.length, name: 'You' },
          ]}
        />
        {error ? (
          <Bar
            title="That did not work."
            action={
              <button type="button" className="main" onClick={() => void startPractice()}>
                Try again
              </button>
            }
          >
            {error}
          </Bar>
        ) : (
          <Bar title={there.length < NEIGHBOURS.length ? 'Your neighbours are joining.' : 'Everybody is in, except you.'}>
            <span className={there.length < NEIGHBOURS.length ? 'wait' : 'wait late'} aria-hidden="true" />
            {joined.includes('isaac')
              ? `Isaac works in London. He paid £${formatAmount(PRACTICE.pounds, 0)}, and it arrived as ${whole(SHARE)}.`
              : there.length
                ? 'Each of them pays from an account of their own.'
                : 'This can take half a minute.'}
          </Bar>
        )}
      </div>
      <Ahead />
    </div>
  );
}

/** Kept here so the home page can show the same figures. */
export const EXAMPLE = {
  saved: whole(SHARE * 8n),
  share: whole(SHARE), gift: whole(PRACTICE.stamp), fee: whole(PRACTICE.fee), left: whole(PRACTICE.stamp * 8n - PRACTICE.fee), total: whole(PRACTICE.stamp * 8n) };

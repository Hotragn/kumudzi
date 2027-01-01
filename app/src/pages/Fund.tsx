/** One fund. Everybody in it sees this same screen. */
import { TESTNET, neighboursMove, pause } from '@kumudzi/sdk';
import { useEffect, useRef, useState } from 'react';
import { accountsFor, keepAccounts, rememberFund, useDevice, type Account } from '../device.ts';
import { useOpening } from '../opening.ts';
import { Activity, useActivity } from '../parts/Activity.tsx';
import { CheckSheet } from '../parts/Check.tsx';
import { AddSheet, CoverSheet, JoinSheet, Returning, TakeOutSheet } from '../parts/Money.tsx';
import { NextStep, type Open } from '../parts/NextStep.tsx';
import { AbroadButton, AccountSheet, AskSheet, InviteButton, LetInSheet, PersonSheet, ReplaceSheet } from '../parts/People.tsx';
import { ReportSheet } from '../parts/Report.tsx';
import { PaidSheet, RequestSheet, useAbout } from '../parts/Request.tsx';
import { StealSheet, isFalse, type Attempts } from '../parts/Steal.tsx';
import { Crowd, STREET_LIMIT, Street, type Family } from '../parts/Street.tsx';
import { FundContext, useFundParts, type Fund, type Member } from '../parts/fund.ts';
import { coveredFrom, stateOf, type RequestState } from '../rules.ts';
import { useFund, useNow } from '../useFund.ts';
import { useNames } from '../useNames.ts';
import { capital, count, day, first, possessive, spell } from '../words.ts';
import { Ahead, Filling } from './Try.tsx';

/** What a link asks one of the people who confirm to agree to. */
interface Asks {
  /** The funeral home has just sent its account. */
  payee?: boolean;
  asking?: { address: string; name: string };
  replacing?: { old: string; address: string; name: string };
}

export function FundPage({ id, asking, replacing, payee }: { id: string } & Asks) {
  const { society, snapshot, error, refresh } = useFund(id);
  const device = useDevice();
  const opening = useOpening();
  const now = useNow();
  const practice = device.practices[id];
  const [chosen, setChosen] = useState<Account>();
  const accounts = accountsFor(id, device);
  const inFund = accounts.find(({ signer: { address } }) => snapshot?.books.has(address) || snapshot?.officers.includes(address));
  const me = chosen ?? inFund ?? accounts[0];

  useNames(snapshot?.books, device.keys[id]);
  useEffect(() => void keepAccounts(), []);
  const name = snapshot?.rules.name;
  useEffect(() => {
    if (name) rememberFund(id, name);
  }, [id, name]);

  if (!snapshot) {
    // Only right after it was filled. Later, the same words would say that you are not in it.
    if (practice && !error && opening.fund === id) return <Filling joined={practice.actors.map((actor) => actor.id)} />;
    return (
      <div className="page notice" role="status">
        {error ? (
          <>
            <h1>We could not open this fund</h1>
            <p>{error}</p>
            <button type="button" className="main" onClick={() => void refresh()}>
              Try again
            </button>
          </>
        ) : (
          <Opening name={device.funds[id]} />
        )}
      </div>
    );
  }
  const fund: Fund = { ...snapshot, id, society, me, practice, now, refresh };
  return (
    <FundContext value={fund}>
      <Screen key={asking?.address ?? replacing?.address} onMe={setChosen} asking={asking} replacing={replacing} payee={payee} offline={error} />
    </FundContext>
  );
}

function Opening({ name = 'Opening the fund' }: { name?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <h1>{name}</h1>
      <p>
        <span className="spinner" aria-hidden="true" /> {slow ? 'Still waiting for the network. It is slow at the moment.' : 'Reading the fund. This takes a few seconds.'}
      </p>
    </>
  );
}

/** How long the coins take to leave the families before the result is shown. */
const COINS_MS = 1700;

function Screen({ onMe, asking, replacing, payee, offline }: { onMe(me: Account): void; offline?: string } & Asks) {
  const fund = useFundParts();
  const { id, society, me, practice, members, mine, totals, claims, rules, worth, show, officers } = fund;
  const [open, setOpen] = useState<Open | undefined>(asking ? { sheet: 'let-in', ...asking } : replacing ? { sheet: 'replace' } : payee && mine ? { sheet: 'report', member: mine.id } : undefined);
  // A trial that ended with the false request being closed does not ask for it again.
  const [tried, setTried] = useState<Attempts>(() =>
    [...claims.values()].some((claim) => isFalse(claim, practice) && claim.stage.tag === 'Stopped') ? { daniel: 'You tried this before.', claim: 'You tried this before.' } : {},
  );
  // A trial that is opened again goes on from where it was.
  const [started, setStarted] = useState(claims.size > 0);
  const close = () => setOpen(undefined);
  const activity = useActivity(id, fund.totals);
  const paying = usePayments(fund, (claim) => setOpen((now) => now ?? { sheet: 'paid', claim }));
  const giving = paying !== undefined;
  useNeighbours(fund);

  const [needed, setNeeded] = useState<number>();
  const address = me?.signer.address;
  useEffect(() => {
    if (!address || mine) return setNeeded(undefined);
    let current = true;
    society.admissionsNeeded(address).then((n) => current && setNeeded(n), () => {});
    return () => {
      current = false;
    };
  }, [society, address, !!mine, totals]);

  // Everybody in a young fund may still be in the waiting time.
  const starts = members.filter(({ left }) => left > 0).flatMap(({ book }) => coveredFrom(book, rules) ?? []);
  // The clock here can be a few seconds behind, which only matters if there is a waiting time.
  const start = starts.length && rules.waiting > 0n ? Math.min(...starts) : 0;
  const yourStart = (rules.waiting > 0n && mine && mine.left > 0 && coveredFrom(mine.book, rules)) || 0;

  const going = [...claims].filter(([, claim]) => ['asking', 'waiting', 'ready'].includes(stateOf(claim, fund)));
  // The family everybody is thinking of. A practice visitor hears about it only after pressing Continue.
  const helping = claims.get(paying ?? going.find(([, claim]) => !practice || (started && !isFalse(claim, practice)))?.[0] ?? -1)?.report.book;

  const families: Family[] = members.map((member) => ({
    key: member.id,
    place: member.place,
    name: first(member.name) === 'Member' ? member.name : first(member.name),
    amount: worth(member.left),
    spent: member.left === 0,
    lit: helping === member.id,
    gave: giving && member.book.from < totals.funerals && member.book.until >= totals.funerals ? worth(1) : undefined,
    open: () => setOpen({ sheet: 'person', member: member.id }),
  }));
  if (!mine && (practice || !members.length)) families.push({ key: 'you', place: members.length, name: 'You' });
  // A young fund shows that there is room for more.
  for (let place = families.length; !practice && place < 4; place++) {
    families.push({ key: `free ${place}`, place, name: place === members.length && mine ? 'Next' : '' });
  }
  const latest = [...claims].at(-1);
  const refused = !practice && latest && stateOf(latest[1], fund) === 'refused' ? latest[0] : undefined;
  const unpaid = [...claims].filter(([, claim]) => says[stateOf(claim, fund)]).reverse();
  const paid = [...claims].filter(([, claim]) => stateOf(claim, fund) === 'paid').reverse();
  const member = open && 'member' in open ? members.find((candidate) => candidate.id === open.member) : undefined;

  return (
    <div className="page fund">
      <div className="pot">
        <h1>
          {rules.name}
          <span className="tag">{practice ? 'Practice' : 'Play money'}</span>
        </h1>
        <p className="sum">{worth(totals.stamps)}</p>
        <p className="how">
          {totals.active > 0 ? (
            <>
              saved by {count(totals.active, 'family', 'families')}.{' '}
              {!helping ? (
                <>
                  When someone dies, each gives {worth(1)}. That makes <b>{worth(totals.active)}</b>
                  {practice && !mine && (
                    <>
                      , or <b>{worth(totals.active + 1)}</b> with you
                    </>
                  )}
                  .{start > fund.now && ` Cover starts on ${day(start)}.`}
                </>
              ) : giving ? (
                `The money is going to ${possessive(fund.firstOf(helping))} family.`
              ) : (
                <>
                  <b>{worth(totals.active)}</b> of it is for {possessive(fund.firstOf(helping))} family.
                </>
              )}
            </>
          ) : members.length ? (
            'Nobody has money in the fund right now.'
          ) : (
            `${rules.name} is ready. Put in the first money, then invite the others.`
          )}
          {totals.unsent > 0n && ` Another ${show(totals.unsent)} is waiting to be sent.`}
        </p>
        {members.length <= STREET_LIMIT ? <Street families={families} /> : <Crowd members={members} />}
        {refused !== undefined && (
          <button type="button" className="plain" onClick={() => setOpen({ sheet: 'request', claim: refused })}>
            The last request was refused, and nothing was paid
          </button>
        )}
        {offline && <p className="problem">{offline}</p>}
        <NextStep needed={needed} tried={tried} giving={giving} started={started} onStart={() => setStarted(true)} open={setOpen} />
      </div>

      <div className="rest">
        {practice && !mine && <Ahead />}
        {mine && (
          <section className="yours">
            <h2>Your money</h2>
            <p className="sum">{worth(mine.left)}</p>
            <p className="how">{mine.left ? `enough for ${count(mine.left, 'funeral')}` : 'Your family is not covered.'}</p>
            {yourStart > fund.now && <p className="how">Your family is covered from {day(yourStart)}.</p>}
            <div className="pair">
              <button type="button" className="soft" onClick={() => setOpen({ sheet: 'add', member: mine.id })}>
                Put in
              </button>
              {!mine.asked && (
                <button type="button" className="soft" onClick={() => setOpen({ sheet: 'take' })} disabled={mine.left === 0}>
                  Take out
                </button>
              )}
            </div>
            {mine.asked && <Returning from={mine} />}
            {!mine.asked?.leaving && (!practice || totals.funerals > 0) && <AbroadButton member={mine} />}
            {!practice && (
              <button type="button" className="plain" onClick={() => setOpen({ sheet: 'report', member: mine.id })}>
                Someone in my family has died
              </button>
            )}
          </section>
        )}
        <RunningLow members={members} onOpen={(member) => setOpen({ sheet: 'person', member })} />
        {!practice && !mine && needed === 0 && going.length > 0 && (
          <button type="button" className="soft" onClick={() => setOpen({ sheet: 'join' })}>
            Put your own money in
          </button>
        )}
        {!practice && mine && members.length > 1 && <InviteButton kind="soft" />}
        {!practice && unpaid.length > 0 && (
          <section>
            <h2>Requests</h2>
            <ul className="helped">
              {unpaid.map(([claim]) => (
                <Going key={claim} id={claim} onOpen={() => setOpen({ sheet: 'request', claim })} />
              ))}
            </ul>
          </section>
        )}
        {paid.length > 0 && (
          <section>
            <h2>Families helped</h2>
            <ul className="helped">
              {paid.map(([claim, { report, stage }]) => (
                <li key={claim}>
                  <button type="button" onClick={() => setOpen({ sheet: 'paid', claim })}>
                    <span className="start-case">
                      {possessive(fund.firstOf(report.book))} family
                      {stage.tag === 'Paid' && !(stage.values[0].director.sent && stage.values[0].family.sent) && <span className="note"> part of it is still waiting</span>}
                    </span>
                    <b>{stage.tag === 'Paid' && show(stage.values[0].director.amount + stage.values[0].family.amount)}</b>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Activity entries={activity} />
        <section className="trust">
          <h2>How this fund is kept safe</h2>
          <p>
            Nobody holds the money. The fund’s own rules do, and nobody can change them. A payment needs {spell(rules.approvals)} people to confirm the death. {practice ? 'On this street, all eight families can.' : `${capital(spell(officers.length))} people can do that here.`}
          </p>
          <button type="button" className="plain" onClick={() => setOpen({ sheet: 'check' })}>
            Check the money yourself
          </button>
          {!practice && fund.confirms && (
            <button type="button" className="plain" onClick={() => setOpen({ sheet: 'replace' })}>
              Change who confirms
            </button>
          )}
          {!practice && (
            <button type="button" className="plain" onClick={() => setOpen({ sheet: 'account' })}>
              {me ? `You are ${me.name} here. Change` : 'Use an account you already have'}
            </button>
          )}
        </section>
        {practice && (
          <p className="note">
            This is a practice fund. The neighbours are invented and the money is play money. The payments are real transactions on the test side of Stellar, a public payment network, and you can look up each one.
          </p>
        )}
      </div>

      {open?.sheet === 'join' && <JoinSheet onClose={close} />}
      {open?.sheet === 'ask' && !mine && me && needed === 0 && <JoinSheet onClose={close} />}
      {open?.sheet === 'ask' && !mine && !(me && needed === 0) && <AskSheet needed={needed} onMe={onMe} onClose={close} />}
      {open?.sheet === 'let-in' && <LetInSheet address={open.address} name={open.name} onClose={close} />}
      {open?.sheet === 'account' && <AccountSheet onMe={onMe} onClose={close} />}
      {open?.sheet === 'check' && <CheckSheet id={id} onClose={close} />}
      {open?.sheet === 'request' && claims.has(open.claim) && <RequestSheet id={open.claim} onClose={close} />}
      {open?.sheet === 'paid' && claims.has(open.claim) && (
        <PaidSheet id={open.claim} hash={activity?.find((entry) => entry.type === 'paid' && entry.claim === open.claim)?.hash} onClose={close} />
      )}
      {open?.sheet === 'steal' && <StealSheet tried={tried} onTried={(next) => setTried((before) => ({ ...before, ...next }))} onClose={close} />}
      {open?.sheet === 'take' && mine && <TakeOutSheet from={mine} onClose={close} />}
      {open?.sheet === 'report' && member && (
        <ReportSheet family={member} onClose={close} onSent={(claim) => setOpen({ sheet: 'request', claim })} />
      )}
      {open?.sheet === 'person' && member && (
        <PersonSheet
          member={member}
          onAdd={me && (() => setOpen({ sheet: 'add', member: member.id }))}
          onCover={!practice && member.yours && member.book.people.length < 12 ? () => setOpen({ sheet: 'cover', member: member.id }) : undefined}
          onReport={!practice && fund.confirms && !member.yours ? () => setOpen({ sheet: 'report', member: member.id }) : undefined}
          onClose={close}
        />
      )}
      {open?.sheet === 'replace' && <ReplaceSheet chosen={replacing} onClose={close} />}
      {open?.sheet === 'cover' && member && <CoverSheet family={member} onClose={close} />}
      {open?.sheet === 'add' && member && <AddSheet to={member} onClose={close} />}
    </div>
  );
}

const LOW_SHOWN = 5;

/** Families whose money is almost used up. The others can speak to them, or pay for them, before they lose their cover. */
function RunningLow({ members, onOpen }: { members: Member[]; onOpen(member: string): void }) {
  const { mine, totals } = useFundParts();
  // Before the first funeral nobody has used any.
  const low = totals.funerals > 0 ? members.filter(({ left, yours, asked }) => left <= 1 && !yours && !asked) : [];
  if (!mine || !low.length) return null;
  return (
    <section>
      <h2>Running low</h2>
      <ul className="helped">
        {low.slice(0, LOW_SHOWN).map(({ id, name, left }) => (
          <li key={id}>
            <button type="button" onClick={() => onOpen(id)}>
              <span>{name}</span>
              <span className="note">{left ? 'enough for 1 funeral' : 'not covered'}</span>
            </button>
          </li>
        ))}
      </ul>
      {low.length > LOW_SHOWN && <p className="note">And {count(low.length - LOW_SHOWN, 'more family', 'more families')}.</p>}
    </section>
  );
}

/** What the list says about a request that was not paid. */
const says: Partial<Record<RequestState, string>> = { asking: 'needs an answer', waiting: 'confirmed', ready: 'can be paid', refused: 'refused' };

/** One request that was not paid, or not yet. */
function Going({ id, onOpen }: { id: number; onOpen(): void }) {
  const fund = useFundParts();
  const claim = fund.claims.get(id)!;
  const { died } = useAbout(claim);
  const state = stateOf(claim, fund);
  return (
    <li>
      <button type="button" onClick={onOpen}>
        <span>{died}</span>
        <span className="note">{state === 'asking' ? `${spell(fund.rules.approvals - claim.approvals.length)} more to confirm` : says[state]}</span>
      </button>
    </li>
  );
}

/** Notices a payment that happens while the fund is open, and lets the coins go before `show`. Gives back the claim while they do. */
function usePayments(fund: Fund, show: (claim: number) => void): number | undefined {
  const [paying, setPaying] = useState<number>();
  const known = useRef<Set<number>>(undefined);
  useEffect(() => {
    const paid = [...fund.claims].filter(([, { stage }]) => stage.tag === 'Paid').map(([id]) => id);
    const fresh = known.current && paid.find((id) => !known.current!.has(id));
    known.current = new Set(paid);
    if (fresh === undefined) return;
    setPaying(fresh);
    setTimeout(() => {
      setPaying(undefined);
      show(fresh);
    }, COINS_MS);
  }, [fund.claims]);
  return paying;
}

/** A neighbour needs a moment to pick up the phone. */
const MOMENT_MS = 1200;

/** Lets the neighbours of a practice fund act, one at a time, whenever it is their turn. */
function useNeighbours({ practice, books, claims, refresh }: Fund) {
  const busy = useRef(false);
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (!practice || busy.current) return;
    const move = neighboursMove(TESTNET, practice, { books, claims });
    if (!move || done.current.has(move.key)) return;
    busy.current = true;
    void (async () => {
      await pause(MOMENT_MS);
      try {
        await move.act();
        done.current.add(move.key);
      } catch {
        // The next look at the ledger shows whether it is still their turn.
      }
      busy.current = false;
      await refresh();
    })();
  }, [practice, books, claims]);
}

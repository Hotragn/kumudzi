import { signerOf } from '@kumudzi/sdk';
import { useEffect, useState } from 'react';
import { identitiesFor, useDevice, type Identity } from '../device.ts';
import { AdmitForm, AskToJoin, BookActions, BuyForm, JoinForm } from '../parts/BookDesk.tsx';
import { Claims } from '../parts/Claims.tsx';
import { DeskProvider } from '../parts/Desk.tsx';
import { Guide } from '../parts/Guide.tsx';
import { IdentityBar } from '../parts/Identity.tsx';
import { Members } from '../parts/Members.tsx';
import { Passbook } from '../parts/Passbook.tsx';
import { Recount } from '../parts/Recount.tsx';
import { ReportForm } from '../parts/ReportForm.tsx';
import { useNow, useSociety, type Snapshot } from '../useSociety.ts';
import { count, money, span } from '../words.ts';

export function SocietyPage({ id, asking = '' }: { id: string; asking?: string }) {
  const { society, snapshot, error, refresh } = useSociety(id);
  const device = useDevice();
  const now = useNow();
  const [chosen, setChosen] = useState<Identity>();
  const [reporting, setReporting] = useState<string>();
  const practice = device.practices[id];
  const me = chosen ?? identitiesFor(id, device)[0];

  // Asked again after every read, so the form appears once an officer admits them.
  const [admitted, setAdmitted] = useState(false);
  const applicant = me?.signer.address;
  useEffect(() => {
    if (!applicant) return;
    let current = true;
    society.canJoin(applicant).then((answer) => current && setAdmitted(answer), () => {});
    return () => {
      current = false;
    };
  }, [society, applicant, snapshot]);

  if (!snapshot) {
    return (
      <div className="page loading" role="status">
        <p>{error ? `This society could not be opened. ${error}` : 'Reading the society from the ledger'}</p>
        {error && <button onClick={refresh}>Try again</button>}
      </div>
    );
  }

  const { books, officers, rules, totals, asset } = snapshot;
  const address = me?.signer.address;
  const you = practice?.actors.find(({ role }) => role === 'you');
  const youAddress = you && signerOf(you).address;
  // A relative abroad sees the book they are helping with.
  const myBook =
    me?.actor?.role === 'relative' && youAddress
      ? ([youAddress, books.get(youAddress)] as const)
      : [...books].find(([, book]) => book.owner === address);
  const isOfficer = !!address && officers.includes(address);
  const props = me && { society, snapshot, me, practice };
  const choose = (next: Identity) => {
    setChosen(next);
    setReporting(undefined);
  };
  const reportBook = reporting ? books.get(reporting) : undefined;

  return (
    <DeskProvider refresh={refresh}>
      <div className="page society">
        {practice && me && (
          <Guide
            practice={practice}
            snapshot={snapshot}
            me={me}
            now={now}
            become={(actorId) => choose(identitiesFor(id, device).find(({ actor }) => actor?.id === actorId)!)}
          />
        )}
        <header className="masthead">
          <div>
            <h1>{rules.name}</h1>
            <RulesLine snapshot={snapshot} />
          </div>
          <div className="ready">
            <strong>{money(rules.stamp * BigInt(totals.active), asset)}</strong>
            <span>ready if someone dies today</span>
            <small>
              {count(totals.active, 'member')} with stamps, {count(totals.funerals, 'funeral')} paid
            </small>
          </div>
        </header>

        <IdentityBar society={id} snapshot={snapshot} me={me} onChange={choose} />

        <div className="columns">
          <section aria-labelledby="book-title">
            <h2 id="book-title">{me?.actor?.role === 'relative' ? "Grace's book" : 'Your book'}</h2>
            {!props ? (
              <p className="empty">Create a test account or connect a wallet to join this society.</p>
            ) : !myBook?.[1] ? (
              me.actor?.role === 'relative' ? (
                <p className="empty">Grace has not opened her book yet.</p>
              ) : (
                admitted ? <JoinForm key={address} {...props} /> : <AskToJoin {...props} />
              )
            ) : (
              <>
                <Passbook
                  yours={me.actor?.role !== 'relative'}
                  title={device.names[myBook[0]] ?? me.name}
                  book={myBook[1]}
                  rules={rules}
                  totals={totals}
                  asset={asset}
                  people={device.people}
                  now={now}
                />
                {me.actor?.role === 'relative' ? (
                  <BuyForm {...props} book={myBook[0]} />
                ) : (
                  <>
                    <BookActions key={address} {...props} id={myBook[0]} book={myBook[1]} people={device.people} />
                    {reporting !== myBook[0] && (
                      <button className="secondary" onClick={() => setReporting(myBook[0])}>
                        Report a death
                      </button>
                    )}
                  </>
                )}
              </>
            )}
            {props && reporting && reportBook && (
              <ReportForm key={reporting + address} {...props} id={reporting} book={reportBook} onDone={() => setReporting(undefined)} />
            )}
          </section>

          <section aria-labelledby="funerals-title">
            <h2 id="funerals-title">Funerals</h2>
            {props && <Claims {...props} now={now} />}
          </section>
        </div>

        <section aria-labelledby="members-title">
          <h2 id="members-title">Members</h2>
          {props && isOfficer && !practice && <AdmitForm key={asking} {...props} asking={asking} />}
          <Members
            snapshot={snapshot}
            now={now}
            editable={!practice}
            onReport={isOfficer && !practice ? setReporting : undefined}
          />
        </section>
        <Recount id={id} />
      </div>
    </DeskProvider>
  );
}

function RulesLine({ snapshot: { rules, officers, asset } }: { snapshot: Snapshot }) {
  return (
    <p className="rules">
      Each member gives {money(rules.stamp, asset)} to each funeral. People are covered{' '}
      {rules.waiting === 0n ? 'as soon as they join' : `after ${span(Number(rules.waiting))}`}. {rules.approvals} of {officers.length} officers must approve a claim, and{' '}
      {count(rules.objections, 'member')} can stop it within {span(Number(rules.window))}. These rules cannot be changed.
    </p>
  );
}

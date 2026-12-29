import { signerOf } from '@kumudzi/sdk';
import { Fragment, useEffect, useState } from 'react';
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

  // Asked again after every read, so the form appears once the officers admit them.
  const [needed, setNeeded] = useState<number>();
  const applicant = me?.signer.address;
  useEffect(() => {
    if (!applicant) return;
    let current = true;
    society.admissionsNeeded(applicant).then((answer) => current && setNeeded(answer), () => {});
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
  const isRelative = me?.actor?.role === 'relative';
  // Someone can own two books after a relative who had one has died.
  const myBooks = [...books].filter(([book, { owner }]) => (isRelative ? book === youAddress : owner === address));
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
            <h2 id="book-title">{isRelative ? "Grace's book" : 'Your book'}</h2>
            {!props ? (
              <p className="empty">Create a test account or connect a wallet to join this society.</p>
            ) : myBooks.length === 0 ? (
              isRelative ? (
                <p className="empty">Grace has not opened her book yet.</p>
              ) : needed === 0 ? (
                <JoinForm key={address} {...props} />
              ) : (
                needed !== undefined && <AskToJoin {...props} needed={needed} />
              )
            ) : (
              myBooks.map(([bookId, book]) => (
                <Fragment key={bookId}>
                  <Passbook
                    yours={!isRelative}
                    title={device.names[bookId] ?? 'Your book'}
                    book={book}
                    rules={rules}
                    totals={totals}
                    asset={asset}
                    people={device.people}
                    now={now}
                  />
                  {isRelative ? (
                    <BuyForm {...props} book={bookId} />
                  ) : (
                    <>
                      <BookActions key={address} {...props} id={bookId} book={book} />
                      {reporting !== bookId && (
                        <button className="secondary" onClick={() => setReporting(bookId)}>
                          Report a death
                        </button>
                      )}
                    </>
                  )}
                </Fragment>
              ))
            )}
            {props && reporting && reportBook && (
              <ReportForm key={reporting + address} {...props} id={reporting} book={reportBook} onDone={() => setReporting(undefined)} />
            )}
          </section>

          <section aria-labelledby="funerals-title">
            <h2 id="funerals-title">Funerals</h2>
            <Claims society={society} snapshot={snapshot} me={me} now={now} />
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

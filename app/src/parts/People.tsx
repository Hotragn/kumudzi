/** Letting people in, and who this phone acts as. */
import { useState } from 'react';
import { acceptNames, accountsFor, createAccount, prepare, useDevice, type Account } from '../device.ts';
import { inviteLink, linkTo } from '../links.ts';
import { connectVarial } from '../varial.ts';
import { capital, count, first, list, spell } from '../words.ts';
import { Cloth } from '../cloth.tsx';
import { useFundParts, type Member } from './fund.ts';
import { Action, Copy, Field, NAME, Share, Sheet } from './ui.tsx';

export function InviteButton({ kind }: { kind: 'main' | 'soft' }) {
  const { id, known, rules } = useFundParts();
  return (
    <Share link={inviteLink(id, known)} text={`Join our funeral fund, ${rules.name}`} kind={kind}>
      Invite a family
    </Share>
  );
}

/** Somebody opened a fund's link and wants to be part of it. */
export function AskSheet({ needed, onMe, onClose }: { needed?: number; onMe(me: Account): void; onClose(): void }) {
  const { id, me, rules, officers, known } = useFundParts();
  const [name, setNickname] = useState('');
  const askable = officers.flatMap((officer) => (known[officer] ? first(known[officer]) : []));

  if (me && needed === undefined) {
    return (
      <Sheet title={`Join ${rules.name}`} onClose={onClose}>
        <p role="status">
          <span className="spinner" aria-hidden="true" /> One moment.
        </p>
      </Sheet>
    );
  }

  if (me && needed) {
    return (
      <Sheet title="Ask to be let in" onClose={onClose}>
        <p>
          {count(needed, 'person', 'people')} from {rules.name} {needed === 1 ? 'has' : 'have'} to let you in. Send this link to {askable.length ? list(askable) : 'the people who confirm'}. Come back here when they have opened it.
        </p>
        <Share link={linkTo('f', id, 'let-in', me.signer.address, me.name)} text={`${first(me.name)} wants to join ${rules.name}`}>
          Send the link
        </Share>
      </Sheet>
    );
  }
  return (
    <Sheet title={`Join ${rules.name}`} onClose={onClose}>
      <form>
        <Field label="Your name" value={name} onChange={(event) => setNickname(event.target.value)} {...NAME} autoComplete="name" problem="Enter the name they know you by." />
        <Action submit act={async () => onMe(await createAccount(name))} doing="Getting you ready">
          Continue
        </Action>
      </form>
      <p className="note">This makes an account on this device, with $500 of play money. Nothing in it is real.</p>
    </Sheet>
  );
}

/** One of the people who confirm was sent a link by somebody who wants to join. */
export function LetInSheet({ address, name, onClose }: { address: string; name: string; onClose(): void }) {
  const { society, me, confirms, rules } = useFundParts();
  /** How many people still have to let them in, once you have. */
  const [missing, setMissing] = useState<number>();
  const done = missing !== undefined;

  async function letIn() {
    await society.admit(me!.signer, [address]);
    if (name !== 'Somebody') acceptNames({ [address]: name });
    setMissing(await society.admissionsNeeded(address));
  }

  return (
    <Sheet title={done ? `You let ${first(name)} in` : `Let ${name} in?`} onClose={onClose}>
      {done ? (
        <p>
          {missing ? `${capital(spell(missing))} more of the people who confirm ${missing === 1 ? 'has' : 'have'} to do the same. Then ${first(name)} can put money in.` : `${first(name)} can put money in now.`}
        </p>
      ) : confirms ? (
        <>
          <p>
            Only do this if you know {first(name)}. It takes {spell(rules.approvals)} of the people who confirm, so nobody can fill the fund with strangers.
          </p>
          <Action act={letIn} doing={`Letting ${first(name)} in`}>
            Let {first(name)} in
          </Action>
        </>
      ) : (
        <p>Only the people who confirm deaths can let somebody in. Send this link to one of them.</p>
      )}
    </Sheet>
  );
}

export function PersonSheet({ member, onAdd, onReport, onClose }: { member: Member; onAdd?(): void; onReport?(): void; onClose(): void }) {
  const { worth, officers, rules } = useFundParts();
  return (
    <Sheet title={member.name} onClose={onClose}>
      <div className="person">
        <Cloth place={member.place} />
        <p>
          <strong>{worth(member.left)}</strong> in the fund.{' '}
          {member.left ? `Enough for ${count(member.left, 'funeral')}.` : `${member.yours ? 'Your' : 'This'} family is not covered.`}
        </p>
      </div>
      <p>
        Covers {count(member.book.people.length, 'person', 'people')}.{' '}
        {officers.includes(member.id) && `${member.yours ? 'You are' : `${first(member.name)} is`} one of the ${officers.length} who can confirm a death. It takes ${spell(rules.approvals)}.`}
      </p>
      {onAdd && (
        <button type="button" className="soft" onClick={onAdd}>
          {member.yours ? 'Put more in' : `Put money in for ${first(member.name)}`}
        </button>
      )}
      {onReport && (
        <button type="button" className="plain" onClick={onReport}>
          Someone in this family has died
        </button>
      )}
    </Sheet>
  );
}

/** Which account this phone uses here. Most people only ever have one. */
export function AccountSheet({ onMe, onClose }: { onMe(me: Account): void; onClose(): void }) {
  const { id, me } = useFundParts();
  const accounts = accountsFor(id, useDevice());
  const use = (account: Account) => {
    onMe(account);
    onClose();
  };
  return (
    <Sheet title="Who are you here?" onClose={onClose}>
      <ul className="accounts">
        {accounts.map((account) => (
          <li key={account.signer.address}>
            <button type="button" className="soft" aria-pressed={account.signer.address === me?.signer.address} onClick={() => use(account)}>
              {account.name}
            </button>
          </li>
        ))}
      </ul>
      <Action kind="plain" act={async () => use(await prepare(await connectVarial()))} doing="Asking Varial">
        Use a Stellar wallet (Varial) instead
      </Action>
      {me && (
        <div className="code">
          <p>
            <b>Your account code</b> <span>{me.signer.address}</span>
          </p>
          <p className="note">Somebody who wants to pay a funeral’s money to you needs this code. It is safe to share.</p>
          <Copy text={me.signer.address}>Copy the code</Copy>
        </div>
      )}
    </Sheet>
  );
}

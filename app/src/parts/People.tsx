/** Letting people in, and who this phone acts as. */
import { useEffect, useState } from 'react';
import { PRACTICE, TESTNET, addressOf, explorer, formatAmount, practiceActor, practiceDollar } from '@kumudzi/sdk';
import { acceptNames, accountsFor, findAccount, findPerson, prepare, useDevice, type Account } from '../device.ts';
import { canUsePasskeys } from '../passkey.ts';
import { abroadLink, linkTo } from '../links.ts';
import { connectVarial } from '../varial.ts';
import { capital, count, first, list, possessive, spell } from '../words.ts';
import { Cloth } from '../cloth.tsx';
import { useFundParts, type Member } from './fund.ts';
import { useEnter } from './Enter.tsx';
import { Action, Choice, Copy, Done, Field, NAME, Share, Sheet } from './ui.tsx';

export function InviteButton({ kind }: { kind: 'main' | 'soft' }) {
  const { invitation, rules } = useFundParts();
  return (
    <Share link={invitation} text={`Join our funeral fund, ${rules.name}`} kind={kind}>
      Invite a family
    </Share>
  );
}

/** Somebody opened a fund's link and wants to be part of it. */
export function AskSheet({ needed, onMe, onClose }: { needed?: number; onMe(me: Account): void; onClose(): void }) {
  const { id, me, rules, askable } = useFundParts();
  const [name, setNickname] = useState('');
  const { make, note } = useEnter(onMe);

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
        <Action submit act={async () => onMe(await make(name))} doing="Getting you ready">
          Continue
        </Action>
      </form>
      {note}
    </Sheet>
  );
}

/** One of the people who confirm was sent a link by somebody who wants to join. */
export function LetInSheet({ address, name, onClose }: { address: string; name: string; onClose(): void }) {
  const { society, me, confirms, rules, books } = useFundParts();
  /** How many people still have to let them in, once you have. */
  const [missing, setMissing] = useState<number>();
  const done = missing !== undefined;
  const joined = books.has(address);

  async function letIn() {
    await society.admit(me!.signer, [address]);
    if (name !== 'Somebody') acceptNames({ [address]: name });
    setMissing(await society.admissionsNeeded(address));
  }

  return (
    <Sheet title={joined ? `${first(name)} is already in the fund` : done ? `You let ${first(name)} in` : `Let ${name} in?`} onClose={onClose}>
      {joined ? (
        <p>There is nothing left to do here.</p>
      ) : done ? (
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

/** Somebody else takes over from one of the people who confirm. Two of them have to agree, each on their own phone. */
export function ReplaceSheet({ chosen, onClose }: { chosen?: { old: string; address: string; name: string }; onClose(): void }) {
  const { id, society, me, officers, confirms, nameOf, firstOf, rules, refresh } = useFundParts();
  const others = officers.filter((officer) => officer !== me?.signer.address);
  const [old, setOld] = useState(others[0] ?? '');
  const [agreed, setAgreed] = useState(false);
  const taken = chosen && officers.includes(chosen.address) ? chosen : undefined;
  // Two of them have agreed by now, each after seeing this name.
  useEffect(() => {
    if (taken && taken.name !== 'Somebody') acceptNames({ [taken.address]: taken.name });
  }, [taken?.address]);

  if (!confirms) {
    return (
      <Sheet title="Change who confirms" onClose={onClose}>
        <p>Only the people who confirm deaths can do this. Send this link to one of them.</p>
      </Sheet>
    );
  }
  if (!chosen) {
    return (
      <Sheet title="Change who confirms" onClose={onClose}>
        <p>If one of you has lost their phone or can no longer do it, choose who takes over. {capital(spell(rules.approvals))} of you have to agree.</p>
        <Choice label="Whose place is it?" value={old} onChange={setOld} options={others.map((officer) => ({ value: officer, label: nameOf(officer) }))} />
        <p>Send this to the new person. They say yes and send you a link back. Open it, and pass it on to the others.</p>
        <Share key={old} link={linkTo('help', rules.name, first(me!.name), id, old)} text={`Will you help confirm deaths for ${rules.name}?`}>
          Send the link
        </Share>
      </Sheet>
    );
  }

  const { address, name } = chosen;
  const done = officers.includes(address);
  async function agree() {
    await society.replaceOfficer(me!.signer, chosen!.old, address);
    if (name !== 'Somebody') acceptNames({ [address]: name });
    await refresh();
    setAgreed(true);
  }
  if (done || !officers.includes(chosen.old)) {
    return (
      <Sheet title={done ? chosen.address === me?.signer.address ? 'You confirm deaths now' : `${first(name)} confirms deaths now` : 'This was already changed'} onClose={onClose} foot={<Done onClose={onClose} />}>
        <p>{done ? `${capital(list(officers.map((officer) => (officer === me?.signer.address ? 'you' : officer === address ? first(name) : firstOf(officer)))))} can confirm a death. It takes ${spell(rules.approvals)}.` : 'The person this link would replace is not one of the people who confirm any more.'}</p>
      </Sheet>
    );
  }
  return (
    <Sheet title={agreed ? 'You agreed' : `${name} instead of ${nameOf(chosen.old) === 'You' ? 'you' : nameOf(chosen.old)}?`} onClose={onClose}>
      {agreed ? (
        <>
          <p>One more of you has to agree. Send them this same link.</p>
          <Share link={linkTo('f', id, 'replace', chosen.old, address, name)} text={`Please agree that ${name} confirms deaths for ${rules.name}`}>
            Send the link
          </Share>
        </>
      ) : (
        <>
          <p>
            {first(name)} would confirm deaths, and {nameOf(chosen.old) === 'You' ? 'you' : firstOf(chosen.old)} would not any more. Only agree if you know {first(name)} and spoke to them yourself.
          </p>
          <Action act={agree} doing="Sending your answer">
            I agree
          </Action>
        </>
      )}
    </Sheet>
  );
}

/** Lets somebody who is not in the fund pay for a family that is. */
export function AbroadButton({ member }: { member: Member }) {
  const { id, rules, asset, nameOfSeal } = useFundParts();
  const [person] = member.book.people.flatMap(({ seal, buried }) => (buried ? [] : (nameOfSeal(seal) ?? [])));
  if (!person || !asset.equals(practiceDollar(TESTNET))) return null;
  return (
    <Share link={abroadLink(id, member.id, person)} text={`Will you help keep ${member.yours ? 'my' : possessive(first(person.name))} family covered in ${rules.name}?`} kind="soft">
      Ask a relative abroad to pay
    </Share>
  );
}

export function PersonSheet({ member, onAdd, onCover, onReport, onClose }: { member: Member; onAdd?(): void; onCover?(): void; onReport?(): void; onClose(): void }) {
  const { worth, officers, rules, practice } = useFundParts();
  const { people } = useDevice();
  // Only what this device can read. The rest of the family is a number.
  const names = member.book.people.flatMap(({ seal, buried }) => (buried ? [] : (findPerson(people, seal)?.name ?? [])));
  const living = member.book.people.filter(({ buried }) => !buried).length;
  const isaac = practice && addressOf(practiceActor(practice.actors, 'isaac')) === member.id;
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
        Covers {names.length === living && !practice ? list(names) : count(living, 'person', 'people')}.{' '}
        {officers.includes(member.id) && `${member.yours ? 'You are' : `${first(member.name)} is`} one of the ${officers.length} who can confirm a death. It takes ${spell(rules.approvals)}.`}
      </p>
      {isaac && (
        <p>
          Isaac works in London. He paid £{formatAmount(PRACTICE.pounds, 0)}, and it arrived as {worth(PRACTICE.stamps)} in the same moment.{' '}
          <a href={explorer('tx', practice.opened)} target="_blank" rel="noreferrer">
            See the exchange
          </a>
        </p>
      )}
      {onAdd && (
        <button type="button" className="soft" onClick={onAdd}>
          {member.yours ? 'Put more in' : `Put money in for ${first(member.name)}`}
        </button>
      )}
      {!member.asked?.leaving && <AbroadButton member={member} />}
      {onCover && (
        <button type="button" className="plain" onClick={onCover}>
          Cover someone else in your family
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
  const [able, setAble] = useState(false);
  useEffect(() => void canUsePasskeys.then(setAble), []);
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
      {able && (
        <Action kind="plain" act={async () => use(await findAccount())} doing="Looking for your account">
          Find my account with my fingerprint or face
        </Action>
      )}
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

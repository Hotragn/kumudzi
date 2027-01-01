/** Somebody was asked for an account: to confirm deaths, or to be paid for a funeral. */
import { useState } from 'react';
import { ownAccount, useDevice } from '../device.ts';
import { linkTo } from '../links.ts';
import { useEnter } from '../parts/Enter.tsx';
import { Action, Field, NAME, Share } from '../parts/ui.tsx';

/** `replacing` says whose place it is, if the fund has already started. */
export function HelperPage({ fund, founder, replacing }: { fund: string; founder: string; replacing?: { fund: string; old: string } }) {
  const [name, setName] = useState('');
  const me = ownAccount(useDevice());
  const { make, note } = useEnter(() => {});
  const answer = me && (replacing ? linkTo('f', replacing.fund, 'replace', replacing.old, me.signer.address, me.name) : linkTo('new', 'add', me.signer.address, me.name));
  return (
    <div className="page start">
      <h1>{founder} asks for your help</h1>
      <p className="lead">
        {fund} is a fund that pays a family when someone dies. {founder} asks you to be one of the people who check that a death is true. Two of you have to agree. You never hold the money.
      </p>
      {answer ? (
        <>
          <Share link={answer} text={`Yes, I will help with ${fund}`}>
            Say yes and send it back to {founder}
          </Share>
          <p className="note">{founder} opens your link, and then {replacing ? 'you take over once two of them have agreed' : 'the fund can start'}.</p>
        </>
      ) : (
        <form>
          <Field label="Your name" value={name} onChange={(event) => setName(event.target.value)} {...NAME} autoComplete="name" problem="Enter the name they know you by." />
          <Action submit act={() => make(name)} doing="Getting you ready">
            Continue
          </Action>
          {note}
        </form>
      )}
    </div>
  );
}

/** A funeral home was asked where the fund can pay it. */
export function ReceivePage({ name: fund, fund: id }: { name: string; fund: string }) {
  const [name, setName] = useState('');
  const me = ownAccount(useDevice());
  const { make, note } = useEnter(() => {});
  return (
    <div className="page start">
      <h1>{fund} can pay you directly</h1>
      <p className="lead">{fund} is a fund that pays for funerals. The family asks where your money should go. It is sent once two people have confirmed the death.</p>
      {me ? (
        <>
          <Share link={linkTo('f', id, 'pay-to', me.signer.address, me.name)} text={`${me.name} can be paid here`}>
            Send the family your account
          </Share>
          <p className="note">They open your link, and then the request names you as the funeral home. The money arrives in the account on this device.</p>
        </>
      ) : (
        <form>
          <Field label="Name of your funeral home" value={name} onChange={(event) => setName(event.target.value)} {...NAME} autoComplete="organization" problem="Enter the name the family knows." />
          <Action submit act={() => make(name)} doing="Getting you ready">
            Continue
          </Action>
          {note}
        </form>
      )}
    </div>
  );
}

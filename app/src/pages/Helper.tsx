/** Somebody was asked to be one of the people who confirm a death. */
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

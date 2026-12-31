/** Somebody was asked to be one of the people who confirm a death. */
import { useState } from 'react';
import { createAccount, ownAccount, useDevice } from '../device.ts';
import { linkTo } from '../links.ts';
import { Action, Field, NAME, Share } from '../parts/ui.tsx';

export function HelperPage({ fund, founder }: { fund: string; founder: string }) {
  const [name, setName] = useState('');
  const me = ownAccount(useDevice());
  return (
    <div className="page start">
      <h1>{founder} asks for your help</h1>
      <p className="lead">
        {fund} is a fund that pays a family when someone dies. {founder} asks you to be one of the people who check that a death is true. Two of you have to agree. You never hold the money.
      </p>
      {me ? (
        <>
          <Share link={linkTo('new', 'add', me.signer.address, me.name)} text={`Yes, I will help with ${fund}`}>
            Say yes and send it back to {founder}
          </Share>
          <p className="note">{founder} opens your link, and then the fund can start.</p>
        </>
      ) : (
        <form>
          <Field label="Your name" value={name} onChange={(event) => setName(event.target.value)} {...NAME} autoComplete="name" problem="Enter the name they know you by." />
          <Action submit act={() => createAccount(name)} doing="Getting you ready">
            Continue
          </Action>
          <p className="note">This makes an account on this device. It is a test version with play money.</p>
        </form>
      )}
    </div>
  );
}

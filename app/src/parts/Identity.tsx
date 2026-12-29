import { TESTNET, allowAsset, balanceOf, fund } from '@kumudzi/sdk';
import { useEffect, useState } from 'react';
import { createKey, identitiesFor, useDevice, type Identity } from '../device.ts';
import { connectVarial } from '../varial.ts';
import type { Snapshot } from '../useSociety.ts';
import { money, short } from '../words.ts';
import { useDesk } from './Desk.tsx';

const ROLES = { you: 'you', officer: 'officer', member: 'member', relative: 'relative abroad' } as Record<string, string>;

/** Balances are shown to two decimals. */
const CENT = 100_000n;

interface Props {
  society: string;
  snapshot: Snapshot;
  me?: Identity;
  onChange(me: Identity): void;
}

/** Chooses who this browser is acting as. */
export function IdentityBar({ society, snapshot, me, onChange }: Props) {
  const device = useDevice();
  const { busy, run } = useDesk();
  const [balance, setBalance] = useState<bigint>();
  const { asset, totals } = snapshot;
  const address = me?.signer.address;
  const practice = !!device.practices[society];
  const identities = identitiesFor(society, device);

  useEffect(() => {
    if (!address) return;
    let current = true;
    balanceOf(TESTNET, asset, address).then(
      (amount) => current && setBalance(amount),
      () => current && setBalance(undefined),
    );
    return () => {
      current = false;
    };
  }, [address, totals]);

  const isMe = (identity: Identity) => identity.signer.address === address;

  return (
    <section className="identity" aria-label="Who you are acting as">
      <p>{practice ? 'Practice as' : 'Acting as'}</p>
      <div className="people">
        {identities.map((identity) => (
          <button
            key={identity.signer.address}
            className="person"
            aria-pressed={isMe(identity)}
            onClick={() => onChange(identity)}
          >
            {identity.name}
            {identity.actor && <small>{ROLES[identity.actor.role]}</small>}
          </button>
        ))}
        {me && !identities.some(isMe) && (
          <button className="person" aria-pressed="true">
            {me.name}
            <small>{short(me.signer.address)}</small>
          </button>
        )}
        {!practice && (
          <>
            <button
              className="quiet"
              disabled={busy}
              onClick={() =>
                run('Creating a test account', 'Your test account is ready', async () => {
                  const created = createKey(`Account ${identities.length + 1}`);
                  await fund(TESTNET, created);
                })
              }
            >
              Create a test account
            </button>
            <button
              className="quiet"
              disabled={busy}
              onClick={() =>
                run('Asking Varial', 'Varial is connected', async () => onChange(await connectVarial()))
              }
            >
              Use Varial
            </button>
          </>
        )}
      </div>
      {me && balance !== undefined && me.actor?.role !== 'relative' && (
        <p className="balance">
          Holds {money(balance - (balance % CENT), asset)}
          {balance === 0n && !asset.isNative() && (
            <button
              className="quiet"
              disabled={busy}
              onClick={() =>
                run(`Setting up ${asset.getCode()}`, `This account can now hold ${asset.getCode()}`, async () => ({
                  hash: await allowAsset(TESTNET, me.signer, asset),
                }))
              }
            >
              Allow {asset.getCode()} on this account
            </button>
          )}
        </p>
      )}
    </section>
  );
}

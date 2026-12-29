/**
 * A practice society on testnet. The people are invented. The contract, the
 * accounts and the payments are real testnet ones, and the command line demo
 * and the web app both use this file.
 */
import { Keypair } from '@stellar/stellar-sdk';
import { UNIT } from './amount.ts';
import { fund, openPracticeBank, type PracticeMoney } from './dollars.ts';
import type { Network } from './network.ts';
import { newPerson, sealOf, type PersonDetails } from './people.ts';
import { keySigner, type Signer } from './signer.ts';
import { Society, type Rules } from './society.ts';

export interface Actor {
  id: string;
  name: string;
  role: 'you' | 'officer' | 'member' | 'relative' | 'director' | 'family';
  secret: string;
}

/** Everything needed to continue a practice society later. Holds testnet keys only. */
export interface Practice {
  society: string;
  actors: Actor[];
  /** Names behind the seals, by book address. */
  people: Record<string, PersonDetails[]>;
  dollar: { code: string; issuer: string };
  pound: { code: string; issuer: string };
}

export interface Note {
  text: string;
  hash?: string;
}

export const PRACTICE = {
  name: 'Riverside Funeral Society',
  stamp: 3n * UNIT,
  waiting: 15n,
  window: 20n,
  approvals: 2,
  objections: 2,
  neighbourStamps: 4,
};

const YOU = { id: 'grace', name: 'Grace Banda', born: '1979-04-12' };
export const YOUR_MOTHER = { name: 'Agnes Banda', born: '1948-09-30' };

const NEIGHBOURS = [
  { id: 'joseph', name: 'Joseph Phiri', born: '1968-02-03', role: 'officer' },
  { id: 'mercy', name: 'Mercy Chirwa', born: '1975-11-21', role: 'officer' },
  { id: 'peter', name: 'Peter Mwale', born: '1982-06-17', role: 'officer' },
  { id: 'esnath', name: 'Esnath Gondwe', born: '1990-01-09', role: 'member' },
  { id: 'daniel', name: 'Daniel Moyo', born: '1986-08-25', role: 'member' },
  { id: 'ruth', name: 'Ruth Kamanga', born: '1971-03-14', role: 'member' },
  { id: 'isaac', name: 'Isaac Tembo', born: '1994-12-02', role: 'member' },
] as const;

const OUTSIDERS = [
  { id: 'chikondi', name: 'Chikondi Banda, in London', role: 'relative' },
  { id: 'director', name: 'Lakeview Funeral Directors', role: 'director' },
  { id: 'family', name: 'The Banda family', role: 'family' },
] as const;

/** Creates the accounts, founds the society and lets seven neighbours join. */
export async function openPractice(network: Network, say: (note: Note) => void): Promise<Practice> {
  const actors: Actor[] = [
    { id: YOU.id, name: YOU.name, role: 'you' as const },
    ...NEIGHBOURS.map(({ id, name, role }) => ({ id, name, role })),
    ...OUTSIDERS,
  ].map((actor) => ({ ...actor, secret: Keypair.random().secret() }));

  say({ text: 'Asking the testnet faucet for an account' });
  const bank = Keypair.random();
  await fund(network, bank.publicKey());
  const money = await openPracticeBank(
    network,
    bank,
    actors.map(({ role, secret }) => ({
      key: Keypair.fromSecret(secret),
      dollars: role === 'director' || role === 'family' || role === 'relative' ? 0n : 60n * UNIT,
      ...(role === 'relative' && { pounds: 100n * UNIT }),
    })),
  );
  say({ text: 'Opened eleven accounts with practice money', hash: money.hash });

  const officers = actors.filter(({ role }) => role === 'officer').map(addressOf);
  const rules: Rules = {
    name: PRACTICE.name,
    token: money.token,
    stamp: PRACTICE.stamp,
    waiting: PRACTICE.waiting,
    window: PRACTICE.window,
    approvals: PRACTICE.approvals,
    objections: PRACTICE.objections,
  };
  const founded = await Society.found(network, keySigner(bank), rules, officers);
  const society = founded.value;
  say({ text: `Founded ${PRACTICE.name} with three officers`, hash: founded.hash });

  const joiners = actors.filter(({ role }) => role === 'member' || role === 'you');
  for (const officer of actors.filter(({ role }) => role === 'officer').slice(0, PRACTICE.approvals)) {
    const { hash } = await society.admit(signerOf(officer), joiners.map(addressOf));
    say({ text: `${officer.name} admitted the new members`, hash });
  }

  const people: Practice['people'] = {};
  await Promise.all(
    NEIGHBOURS.map(async ({ id, name, born }) => {
      const signer = signerOf(actors.find((actor) => actor.id === id)!);
      const self = newPerson(name, born);
      people[signer.address] = [self];
      const { hash } = await society.join(signer, PRACTICE.neighbourStamps, [sealOf(self)]);
      say({ text: `${name} joined with ${PRACTICE.neighbourStamps} stamps`, hash });
    }),
  );
  const { dollar, pound } = money;
  return { society: society.id, actors, people, dollar: plainAsset(dollar), pound: plainAsset(pound) };
}

export const signerOf = (actor: Actor): Signer => keySigner(Keypair.fromSecret(actor.secret));
export const addressOf = (actor: Actor): string => Keypair.fromSecret(actor.secret).publicKey();

/** Grace's own details, for the form she would fill in. */
export const yourself = () => newPerson(YOU.name, YOU.born);
export const yourMother = () => newPerson(YOUR_MOTHER.name, YOUR_MOTHER.born);

function plainAsset(asset: PracticeMoney['dollar']) {
  return { code: asset.getCode(), issuer: asset.getIssuer()! };
}

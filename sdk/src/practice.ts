/**
 * A practice fund on testnet: a street of eight families, one of which is you.
 * The people are invented. The contract, the accounts and the payments are real
 * testnet ones, and each neighbour acts from an account of their own.
 */
import { Keypair } from '@stellar/stellar-sdk';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { UNIT } from './amount.ts';
import { fund, openAccounts, practiceDollar } from './dollars.ts';
import type { Network } from './network.ts';
import { newPerson, paperHash, type PersonDetails } from './people.ts';
import { ledgerTime } from './rpc.ts';
import { keySigner, type Signer } from './signer.ts';
import { Society, type Book, type Claim } from './society.ts';

export interface Actor {
  id: string;
  name: string;
  secret: string;
}

/** Everything needed to continue a practice fund later. Holds testnet keys only. */
export interface Practice {
  society: string;
  actors: Actor[];
  /** Names behind the seals. */
  people: PersonDetails[];
  /** The transaction that opened the accounts, in which Isaac changed his pounds. */
  opened: string;
}

export interface Note {
  text: string;
  hash?: string;
  /** The neighbour who just joined. */
  joined?: string;
}

export const PRACTICE = {
  name: 'Acacia Road',
  /** What each family gives to one funeral. */
  stamp: 25n * UNIT,
  /** Funerals each family has paid for in advance. */
  stamps: 4,
  approvals: 2,
  objections: 2,
  /** What the funeral home asks for. The family gets the rest. */
  fee: 150n * UNIT,
  /** What Isaac changes into his share of the fund. */
  pounds: 75n * UNIT,
  /** In seconds. A real fund would take about 30 days. */
  notice: 60n,
};

export const NEIGHBOURS = [
  { id: 'ruth', name: 'Ruth Kamanga', born: '1971-03-14' },
  { id: 'daniel', name: 'Daniel Moyo', born: '1986-08-25' },
  { id: 'esnath', name: 'Esnath Gondwe', born: '1990-01-09' },
  { id: 'joseph', name: 'Joseph Phiri', born: '1968-02-03' },
  { id: 'mercy', name: 'Mercy Chirwa', born: '1975-11-21' },
  // Works in London, and pays in pounds.
  { id: 'isaac', name: 'Isaac Tembo', born: '1994-12-02' },
  { id: 'peter', name: 'Peter Mwale', born: '1982-06-17' },
] as const;

const RUTHS_MOTHER = { name: 'Grace Kamanga', born: '1949-05-02' };
const FUNERAL_HOME = { id: 'home', name: 'Lakeview Funeral Home' };

/** The words on the practice certificate. Its fingerprint goes on the ledger, as a real one would. */
export const CERTIFICATE = {
  title: 'Certificate of death',
  name: RUTHS_MOTHER.name,
  born: RUTHS_MOTHER.born,
  place: 'Practice District Hospital',
  number: 'PRACTICE-0417',
};
export const certificateFile = () => utf8ToBytes(JSON.stringify(CERTIFICATE));

/**
 * Creates the accounts, starts the fund and lets seven neighbours pay in.
 * The accounts and the contract are independent, so they are made side by side.
 */
export async function openPractice(network: Network, say: (note: Note) => void): Promise<Practice> {
  const actors: Actor[] = [{ id: 'you', name: 'You' }, ...NEIGHBOURS.map(({ id, name }) => ({ id, name })), FUNERAL_HOME].map(
    (actor) => ({ ...actor, secret: Keypair.random().secret() }),
  );
  const families = actors.filter(({ id }) => id !== FUNERAL_HOME.id);
  const price = PRACTICE.stamp * BigInt(PRACTICE.stamps);

  const [bank, founder] = [Keypair.random(), Keypair.random()];
  const accounts = fund(network, bank.publicKey())
    .then(() =>
      openAccounts(
        network,
        bank,
        actors.map(({ id, secret }) => ({
          key: Keypair.fromSecret(secret),
          dollars: id === 'home' ? 0n : id === 'you' ? 5n * price : price,
          ...(id === 'isaac' && { pounds: PRACTICE.pounds }),
        })),
      ),
    )
    .then((hash) => {
      say({ text: 'Opened nine accounts with practice money. Isaac, in London, changed 75 pounds into 100 dollars', hash });
      return hash;
    });
  const founding = fund(network, founder.publicKey()).then(async () => {
    const founded = await Society.found(
      network,
      keySigner(founder),
      {
        name: PRACTICE.name,
        token: practiceDollar(network).contractId(network.passphrase),
        stamp: PRACTICE.stamp,
        // A real fund gives people time. Here a visitor would only sit and wait.
        waiting: 0n,
        window: 0n,
        notice: PRACTICE.notice,
        approvals: PRACTICE.approvals,
        objections: PRACTICE.objections,
      },
      families.map(addressOf),
    );
    say({ text: `Started the ${PRACTICE.name} fund`, hash: founded.hash });
    return founded.value;
  });
  const [society, opened] = await Promise.all([founding, accounts]);

  const people: PersonDetails[] = [];
  await Promise.all(
    NEIGHBOURS.map(async ({ id, name, born }) => {
      const covered = [newPerson(name, born)];
      if (id === 'ruth') covered.push(newPerson(RUTHS_MOTHER.name, RUTHS_MOTHER.born));
      people.push(...covered);
      const { hash } = await society.join(signerOf(practiceActor(actors, id)), PRACTICE.stamps, covered);
      say({ text: `${name} put in money for ${PRACTICE.stamps} funerals`, hash, joined: id });
    }),
  );
  return { society: society.id, actors, people, opened };
}

export const practiceActor = (actors: Actor[], id: string): Actor => actors.find((actor) => actor.id === id)!;
export const signerOf = (actor: Actor): Signer => keySigner(Keypair.fromSecret(actor.secret));
export const addressOf = (actor: Actor): string => Keypair.fromSecret(actor.secret).publicKey();

/** The part of a fund that the neighbours react to. */
export interface Scene {
  books: Map<string, Book>;
  claims: Map<number, Claim>;
}

export interface Move {
  /** The same for as long as the same thing is left to do. */
  key: string;
  act(): Promise<Note>;
}

/**
 * What the neighbours would do next, or nothing. It only depends on the ledger,
 * so a trial that was interrupted continues from wherever it stopped.
 */
export function neighboursMove(network: Network, practice: Practice, { books, claims }: Scene): Move | undefined {
  const society = new Society(network, practice.society);
  const who = (id: string) => practiceActor(practice.actors, id);
  const [ruth, daniel] = [addressOf(who('ruth')), addressOf(who('daniel'))];
  if (!books.has(addressOf(who('you')))) return;

  const all = [...claims];
  if (!all.some(([, { report }]) => report.book === ruth)) {
    return {
      key: 'report',
      async act() {
        const { hash } = await society.report(signerOf(who('ruth')), {
          book: ruth,
          person: 1,
          died: await ledgerTime(network),
          director: addressOf(who('home')),
          director_fee: PRACTICE.fee,
          family: ruth,
          papers: paperHash(certificateFile()),
        });
        return { text: 'Ruth Kamanga reported that her mother died', hash };
      },
    };
  }
  for (const [id, claim] of all) {
    // Only a visitor who wants the money reports that Daniel has died.
    const alive = claim.report.book === daniel;
    if (!alive && claim.report.book !== ruth) continue;
    // Two open tabs can report the same death twice. Only one of them is ever paid.
    if (books.get(claim.report.book)?.people?.[claim.report.person]?.buried) continue;
    if (alive) {
      if (claim.stage.tag !== 'Reported') continue;
      return {
        key: `alive ${id}`,
        async act() {
          const { hash } = await society.object(signerOf(who('daniel')), daniel, id);
          return { text: 'Daniel Moyo said that he is alive', hash };
        },
      };
    }
    if (claim.stage.tag === 'Approved') {
      return {
        key: `pay ${id}`,
        async act() {
          const { hash } = await society.pay(signerOf(who('mercy')), id);
          return { text: 'The money was sent', hash };
        },
      };
    }
    if (claim.stage.tag !== 'Reported') continue;
    // The second answer is yours. If you say no, somebody else looks at it too.
    const confirming = claim.approvals.length === 0 ? who('daniel') : claim.objections.includes(addressOf(who('you'))) ? who('esnath') : undefined;
    if (confirming) {
      return {
        key: `approve ${id} ${confirming.id}`,
        async act() {
          const { hash } = await society.approve(signerOf(confirming), id);
          return { text: `${confirming.name} confirmed it`, hash };
        },
      };
    }
  }
  return undefined;
}

/** Your own details in the practice fund. */
export const yourself = () => newPerson('You', '1988-01-01');


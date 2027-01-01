/** Typed access to one society contract. */
import {
  Address,
  Operation,
  Transaction,
  nativeToScVal,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { AssembledTransaction, Client, Spec } from '@stellar/stellar-sdk/contract';
import { hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import contract from './interface.json' with { type: 'json' };
import { codeHash } from './code.ts';
import { assetOf, balanceOf } from './dollars.ts';
import { send } from './invoke.ts';
import { lockNames } from './names.ts';
import type { Network } from './network.ts';
import { matches, sealOf, type PersonDetails } from './people.ts';
import { NotSentError, RoomyServer, UnknownOutcomeError, pause, submit } from './rpc.ts';
import type { Signer } from './signer.ts';

export interface Rules {
  name: string;
  /** Contract address of the asset stamps are bought in. */
  token: string;
  /** Price of one stamp, seven decimals. */
  stamp: bigint;
  /** Seconds. */
  waiting: bigint;
  window: bigint;
  /** How long money still counts for funerals after somebody asks for it back. */
  notice: bigint;
  approvals: number;
  objections: number;
}

export interface Totals {
  books: number;
  active: number;
  funerals: number;
  stamps: bigint;
  claims: number;
  unsent: bigint;
  /** Unix seconds. A death was confirmed, so money waits until then. See `collectable`. */
  held_until: bigint;
}

export interface Person {
  seal: Uint8Array;
  /** Unix seconds. */
  since: bigint;
  reports: number;
  buried: boolean;
}

/** The owner of a book has asked for money back. */
export interface Notice {
  /** Stamps that stay in the book. With none, the owner is leaving. */
  keep: number;
  /** Unix seconds, or zero if no notice was given. */
  ends: bigint;
}

export interface Book {
  owner: string;
  /** Funerals already paid when this unbroken run of stamps began. */
  from: number;
  until: number;
  /** Unix seconds: when the present stamps began to count. */
  resumed: bigint;
  emptied: bigint;
  /** Earlier stretches of cover, the latest last. */
  past: { from: bigint; to: bigint; since: bigint[] }[];
  notice: Notice;
  people: Person[];
  /** Encrypted, see names.ts. */
  names: Uint8Array;
}

export interface Report {
  book: string;
  person: number;
  died: bigint;
  director: string;
  director_fee: bigint;
  family: string;
  papers: Uint8Array;
}

/** A share of a payout. It stays on record after it is sent. */
export interface Due {
  amount: bigint;
  sent: boolean;
}

export interface Payout {
  funeral: number;
  members: number;
  director: Due;
  family: Due;
}

export type Stage =
  | { tag: 'Reported' }
  | { tag: 'Approved'; values: [bigint] }
  | { tag: 'Stopped' }
  | { tag: 'Paid'; values: [Payout] };

export interface Claim {
  report: Report;
  approvals: string[];
  objections: string[];
  stage: Stage;
}

export interface Sent<T> {
  hash: string;
  value: T;
}

type Method = (args?: object, options?: { timeoutInSeconds: number }) => Promise<AssembledTransaction<unknown>>;

const ATTEMPTS = 4;
/** How long a signed transaction stays valid. */
const TIME_LIMIT = 120;
/** In ledgers, about ten minutes. */
const AGREED_FOR = 100;
/** What a person already agreed to, for the next attempt at the same transaction. */
interface Agreement {
  signed?: xdr.SorobanAuthorizationEntry;
}
const ROSTER_PAGE = 100;
const ENTRIES_PER_REQUEST = 200;
const spec = new Spec(contract.society);

export class Society {
  private genuine?: Promise<void>;

  constructor(
    readonly network: Network,
    readonly id: string,
  ) {}

  /**
   * Refuses a contract that does not run the society code. A copy with one
   * changed function could take everything a member signs for. A society cannot
   * replace its own code, so one check is enough.
   */
  checkCode(): Promise<void> {
    this.genuine ??= codeHash(this.network, this.id).then(
      (code) => {
        if (code !== this.network.code) throw new Error('This link does not lead to a Kumudzi society.');
      },
      (error) => {
        // Ask again next time, because this may only be a bad connection.
        this.genuine = undefined;
        throw error;
      },
    );
    return this.genuine;
  }

  /** Creates a new society. Its rules can never be changed. */
  static async found(
    network: Network,
    founder: Signer,
    rules: Rules,
    officers: string[],
  ): Promise<Sent<Society>> {
    const { hash, value } = await send<string>(
      network,
      founder,
      Operation.createCustomContract({
        address: new Address(founder.payer ?? founder.address),
        wasmHash: hexToBytes(network.code),
        salt: randomBytes(32),
        constructorArgs: spec.funcArgsToScVals('__constructor', { rules, officers }),
      }),
    );
    return { hash, value: new Society(network, value) };
  }

  rules = () => this.read<Rules>('rules');
  officers = () => this.read<string[]>('officers');
  /** How many more officers have to admit this address before it can join. */
  admissionsNeeded = (member: string) => this.read<number>('admissions_needed', { member });
  totals = () => this.read<Totals>('totals');
  book = (book: string) => this.read<Book>('book', { book });
  claim = (claim: number) => this.read<Claim>('claim', { claim });

  /** The address of every book, in the order they were opened. */
  async roster(count: number): Promise<string[]> {
    const pages = Array.from({ length: Math.ceil(count / ROSTER_PAGE) }, (_, page) => page);
    return (await Promise.all(pages.map((page) => this.read<string[]>('roster', { page })))).flat();
  }

  /** Reads many books straight from the ledger. */
  async books(ids: string[]): Promise<Map<string, Book>> {
    const entries = await this.entries(ids.map((id) => ['Book', new Address(id).toScVal()]));
    return new Map(entries.map(([id, book]) => [id as string, book as Book]));
  }

  /** Every claim, by number. */
  async claims(count: number): Promise<Map<number, Claim>> {
    const ids = Array.from({ length: count }, (_, id) => id);
    const entries = await this.entries(ids.map((id) => ['Claim', nativeToScVal(id, { type: 'u32' })]));
    const found = entries.map(([id, raw]) => {
      // The ledger holds an enum as a list: its name, then its values.
      const claim = raw as Omit<Claim, 'stage'> & { stage: [string, ...unknown[]] };
      const [tag, ...values] = claim.stage;
      return [id as number, { ...claim, stage: { tag, values } as Stage }] as const;
    });
    return new Map(found.sort(([a], [b]) => a - b));
  }

  admit = (officer: Signer, members: string[]) =>
    this.write<void>(officer, 'admit', { officer: officer.address, members });
  /** With the names key of the society, its members can read who joined. */
  join = async (member: Signer, stamps: number, people: PersonDetails[], key?: string) =>
    this.spend(member, stamps, 'join', { member: member.address, stamps, people: people.map(sealOf), names: await locked(people, key) });
  buyStamps = (payer: Signer, book: string, stamps: number) =>
    this.spend(payer, stamps, 'buy_stamps', { payer: payer.address, book, stamps });
  giveNotice = (owner: Signer, book: string, keep: number) =>
    this.write<Book>(owner, 'give_notice', { owner: owner.address, book, keep });
  cancelNotice = (owner: Signer, book: string) =>
    this.write<Book>(owner, 'cancel_notice', { owner: owner.address, book });
  collect = (owner: Signer, book: string) =>
    this.write<Book>(owner, 'collect', { owner: owner.address, book });
  /** `all` is everybody in the book, with the new person at the end. */
  addPerson = async (owner: Signer, book: string, all: PersonDetails[], key?: string) => {
    // The names are written anew, so whoever is missing here would lose theirs.
    const now = (await this.books([book])).get(book);
    if (now?.names.length && !(key && now.people.every(({ seal }) => all.some((person) => matches(person, seal))))) {
      throw new Error('This device cannot read all names in the book.');
    }
    return this.write<Book>(owner, 'add_person', { owner: owner.address, book, seal: sealOf(all.at(-1)!), names: await locked(all, key) });
  };
  report = (reporter: Signer, report: Report) =>
    this.write<number>(reporter, 'report', { reporter: reporter.address, report });
  approve = (officer: Signer, claim: number) =>
    this.write<Claim>(officer, 'approve', { officer: officer.address, claim });
  object = (owner: Signer, book: string, claim: number) =>
    this.write<Claim>(owner, 'object', { owner: owner.address, book, claim });
  pay = (sender: Signer, claim: number) => this.write<Payout>(sender, 'pay', { claim });
  replaceOfficer = (officer: Signer, old: string, next: string) =>
    this.write<boolean>(officer, 'replace_officer', { officer: officer.address, old, new: next });

  private async read<T>(method: string, args?: object): Promise<T> {
    const tx = await this.call(method, args);
    return unwrap<T>(tx.result);
  }

  /**
   * The token numbers its errors from 1, like the society does. A payer without
   * enough money would be told about something else, so the balance is checked.
   */
  private async spend(payer: Signer, stamps: number, method: string, args: object): Promise<Sent<Book>> {
    try {
      return await this.write<Book>(payer, method, args);
    } catch (error) {
      if (error instanceof UnknownOutcomeError) throw error;
      const { token, stamp } = await this.rules();
      const held = await balanceOf(this.network, await assetOf(this.network, token), payer.address);
      if (held < stamp * BigInt(stamps)) throw new Error('This account does not have enough money for that.');
      throw error;
    }
  }

  private async write<T>(signer: Signer, method: string, args?: object): Promise<Sent<T>> {
    await this.checkCode();
    const agreement: Agreement = {};
    for (let attempt = 1; ; attempt++) {
      const tx = await this.call(method, args, signer);
      // Surfaces a contract error from the simulation before anything is signed.
      unwrap(tx.result);
      // Anybody may send a payment, so nobody has to agree to it.
      const asked = signer.authorize && tx.needsNonInvokerSigningBy().includes(signer.address);
      if (asked) await this.agree(tx, signer, agreement);
      await tx.sign({ force: true });
      const result = await submit(new RoomyServer(this.network.rpcUrl), tx.signed as Transaction);
      if (result.status === 'SUCCESS') {
        return { hash: result.txHash, value: unwrap<T>(spec.funcResToNative(method, result.returnValue!)) };
      }
      // Somebody else changed the society between simulation and execution. A
      // failed transaction has no effect, so it is safe to sign a new one.
      if (attempt === ATTEMPTS) {
        // What a passkey signed is public now, and somebody could still send it until it runs out.
        throw new (asked ? UnknownOutcomeError : NotSentError)(`${method} failed, transaction ${result.txHash}`);
      }
      await pause(1000 * attempt);
    }
  }

  /**
   * Lets somebody who does not send the transaction agree to it. Then it costs
   * more, because their account checks that. A second attempt uses the same
   * agreement, which the network accepts once. With a new one for each attempt,
   * anybody could send the old ones too, and the person would pay twice.
   */
  private async agree(tx: AssembledTransaction<unknown>, { address, authorize }: Signer, agreement: Agreement) {
    const { sequence } = await new RoomyServer(this.network.rpcUrl).getLatestLedger();
    await tx.signAuthEntries({
      address,
      expiration: sequence + AGREED_FOR,
      authorizeEntry: (async (entry: xdr.SorobanAuthorizationEntry, _: unknown, until: number) =>
        (agreement.signed ??= await authorize!(entry, until, this.network.passphrase))) as never,
    });
    await tx.simulate();
    unwrap(tx.result);
  }

  /** Storage entries as [key argument, value], 200 per request. */
  private async entries(keys: [string, xdr.ScVal][]): Promise<[unknown, unknown][]> {
    const server = new RoomyServer(this.network.rpcUrl);
    const found: [unknown, unknown][] = [];
    for (let i = 0; i < keys.length; i += ENTRIES_PER_REQUEST) {
      const page = keys.slice(i, i + ENTRIES_PER_REQUEST).map(([kind, argument]) =>
        xdr.LedgerKey.contractData(
          new xdr.LedgerKeyContractData({
            contract: new Address(this.id).toScAddress(),
            key: xdr.ScVal.scvVec([nativeToScVal(kind, { type: 'symbol' }), argument]),
            durability: xdr.ContractDataDurability.persistent,
          }),
        ),
      );
      const { entries } = await server.getLedgerEntries(...page);
      for (const { val } of entries) {
        const { key, val: value } = val.value as xdr.ContractDataEntry;
        found.push([(scValToNative(key) as unknown[])[1], scValToNative(value)]);
      }
    }
    return found;
  }

  private call(method: string, args?: object, signer?: Signer) {
    const { passphrase, rpcUrl } = this.network;
    const client = new Client(spec, {
      contractId: this.id,
      networkPassphrase: passphrase,
      rpcUrl,
      server: new RoomyServer(rpcUrl),
      ...(signer && {
        publicKey: signer.payer ?? signer.address,
        signTransaction: async (tx: string) => ({
          signedTxXdr: await signer.sign(tx, passphrase),
          signerAddress: signer.payer ?? signer.address,
        }),
      }),
    });
    return (client as unknown as Record<string, Method>)[method]!(args, signer && { timeoutInSeconds: TIME_LIMIT });
  }
}

/** Contract functions that can fail return a wrapper. Everything else returns the bare value. */
function unwrap<T>(result: unknown): T {
  const wrapped = result as { unwrap?: () => T };
  return typeof wrapped?.unwrap === 'function' ? wrapped.unwrap() : (result as T);
}

const locked = async (people: PersonDetails[], key?: string) => (key ? lockNames(key, people) : new Uint8Array());

/** When money that was asked back can be collected. The contract decides the same way. */
export const collectable = ({ ends }: Notice, { held_until }: Pick<Totals, 'held_until'>, { window }: Pick<Rules, 'window'>) => {
  const latest = ends + 2n * window;
  const held = held_until < latest ? held_until : latest;
  return held > ends ? held : ends;
};

/** How many members have to object to stop a claim. The contract counts the same way. */
export const objectionsNeeded = ({ objections }: Pick<Rules, 'objections'>, { active }: Pick<Totals, 'active'>) =>
  Math.max(objections, Math.ceil(active / 10));

/** The owner asked for everything back. The contract then takes no more money for this book. */
export const isLeaving = (book: Pick<Book, 'until' | 'notice'>, totals: Pick<Totals, 'funerals'>) =>
  stampsLeft(book, totals) > 0 && book.notice.ends > 0n && book.notice.keep === 0;

/** How many more funerals a book's stamps reach. */
export const stampsLeft = (book: Pick<Book, 'until'>, totals: Pick<Totals, 'funerals'>) =>
  Math.max(0, book.until - totals.funerals);

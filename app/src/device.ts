/**
 * What this phone or computer remembers: account keys, names, and the funds it
 * has opened. None of it is sent anywhere.
 */
import {
  UNIT,
  TESTNET,
  addressOf,
  balanceOf,
  findPasskeyAccount,
  fund,
  isPerson,
  keepPasskeyAccount,
  keySigner,
  matches,
  openAccount,
  openPasskeyAccount,
  passkeySigner,
  practiceDollar,
  type PendingPayment,
  type PersonDetails,
  type Practice,
  type Signer,
} from '@kumudzi/sdk';
import { Keypair } from '@stellar/stellar-sdk';
import { useSyncExternalStore } from 'react';
import { createPasskey, passkeyOf, savedPasskey, unlock, type SavedPasskey } from './passkey.ts';

/** Somebody this device can act as. */
export interface Account {
  name: string;
  signer: Signer;
}

/** A funeral home that can be paid. */
export interface Payee {
  name: string;
  address: string;
}

/** A fund that is still being put together. */
export interface Draft {
  name: string;
  gift: string;
  you: string;
  /** The people who confirm, besides you. */
  helpers: { name: string; address: string }[];
  /** Seconds before a new person is covered, to object to a request, and before money that was asked back returns. */
  waiting: number;
  window: number;
  notice: number;
}

interface StoredAccount {
  name: string;
  /** With a passkey, this key only sends transactions and pays for them. It cannot touch the member's money. */
  secret: string;
  passkey?: SavedPasskey;
  /** When its account was last kept on the ledger, in milliseconds. */
  kept?: number;
  /** Somebody that a person plays on their own phone, to test a fund. */
  standIn?: boolean;
}

interface Device {
  accounts: StoredAccount[];
  /** Names by address. */
  names: Record<string, string>;
  /** Everyone whose details this device was given. */
  people: PersonDetails[];
  practices: Record<string, Practice>;
  /** Names of the funds opened here, oldest first. */
  funds: Record<string, string>;
  /** What unlocks the names in a fund, by fund. */
  keys: Record<string, string>;
  /** The funeral home that sent its account for a fund, by fund. */
  payees: Record<string, Payee>;
  /** Payments from abroad that have not arrived yet, by share. */
  payments: Record<string, PendingPayment>;
  draft: Draft;
}

export const DAY = 86_400;
export const NO_DRAFT: Draft = { name: '', gift: '25', you: '', helpers: [], waiting: 90 * DAY, window: 2 * DAY, notice: 30 * DAY };
/** Funds of an earlier contract cannot be opened any more, so what was saved for them is left alone. */
const STORE = 'kumudzi-2';
const EMPTY: Device = { accounts: [], names: {}, people: [], practices: {}, funds: {}, keys: {}, payees: {}, payments: {}, draft: NO_DRAFT };

function load(): Device {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Device>;
    // One unreadable entry must not stop every fund from opening.
    return { ...EMPTY, ...saved, people: (saved.people ?? []).filter(isPerson), draft: { ...NO_DRAFT, ...saved.draft } };
  } catch {
    return EMPTY;
  }
}

function isStored(): boolean {
  try {
    return localStorage.getItem(STORE) !== null;
  } catch {
    return false;
  }
}

let device = load();
const listeners = new Set<() => void>();

/** Whether the last change was saved. */
let saved = true;

function change(next: (now: Device) => Partial<Device>) {
  // Another tab may have saved something that this one has not heard of yet.
  if (saved && isStored()) device = load();
  device = { ...device, ...next(device) };
  try {
    localStorage.setItem(STORE, JSON.stringify(device));
    saved = true;
  } catch {
    // Private browsing can refuse to store. The page then works until it is closed.
    saved = false;
  }
  for (const listener of listeners) listener();
}

// Invitations open in new tabs. Without this, an older tab would write over what a newer one saved.
addEventListener('storage', ({ key }) => {
  if (key !== STORE) return;
  device = load();
  for (const listener of listeners) listener();
});

export function useDevice(): Device {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => device,
  );
}

function toAccount({ name, secret, passkey }: Pick<StoredAccount, 'name' | 'secret' | 'passkey'>): Account {
  const key = Keypair.fromSecret(secret);
  return { name, signer: passkey ? passkeySigner(TESTNET, passkey.address, passkeyOf(passkey), key) : keySigner(key) };
}

/** Practice dollars every new account starts with. */
const POCKET = 500n * UNIT;

/** Lets an account that was made elsewhere, such as in a wallet, hold practice money. */
export async function prepare(account: Account): Promise<Account> {
  if ((await balanceOf(TESTNET, practiceDollar(TESTNET), account.signer.address)) === 0n) {
    await openAccount(TESTNET, account.signer, POCKET);
  }
  return account;
}

function remember(account: StoredAccount): Account {
  const made = toAccount(account);
  change(({ accounts }) => ({ accounts: [...accounts.filter((other) => toAccount(other).signer.address !== made.signer.address), account] }));
  setName(made.signer.address, account.name);
  return made;
}

/** Makes an account whose key stays in this browser, and gives it practice money. */
export async function createAccount(name: string, standIn = false): Promise<Account> {
  const account = { name: name.trim(), secret: Keypair.random().secret(), standIn };
  await openAccount(TESTNET, toAccount(account).signer, POCKET);
  return remember(account);
}

/** Makes an account that a passkey unlocks. */
export async function createPasskeyAccount(name: string): Promise<Account> {
  const { credential, publicKey } = await createPasskey(name.trim());
  const payer = Keypair.random();
  const address = await openPasskeyAccount(TESTNET, publicKey, payer, POCKET);
  return remember({ name: name.trim(), secret: payer.secret(), passkey: savedPasskey(address, credential, publicKey), kept: Date.now() });
}

/** The network archives accounts that nobody pays for, after months. So a phone that is in use pays now and then. */
export async function keepAccounts() {
  for (const { secret, passkey, kept = 0 } of device.accounts) {
    if (!passkey || Date.now() - kept < 30 * DAY * 1000) continue;
    const mark = (at: number) => change(({ accounts }) => ({ accounts: accounts.map((account) => (account.secret === secret ? { ...account, kept: at } : account)) }));
    mark(Date.now());
    // The next visit tries again.
    await keepPasskeyAccount(TESTNET, passkeyOf(passkey).publicKey, Keypair.fromSecret(secret)).catch(() => mark(kept));
  }
}

/** Finds the account of a passkey again, on a new phone or in a browser that was cleared. */
export async function findAccount(): Promise<Account> {
  const answer = await unlock(crypto.getRandomValues(new Uint8Array(32)));
  const found = await findPasskeyAccount(TESTNET, answer);
  if (!found) throw new Error('There is no account for this passkey.');
  const payer = Keypair.random();
  await fund(TESTNET, payer.publicKey());
  const name = device.names[found.address] ?? 'Member';
  return remember({ name, secret: payer.secret(), passkey: savedPasskey(found.address, answer.credential, found.publicKey) });
}

export function accountsFor(fund: string, { accounts, practices }: Device): Account[] {
  const you = practices[fund]?.actors.find(({ id }) => id === 'you');
  // The owner of the phone comes before the stand-ins.
  return you ? [toAccount(you)] : [...accounts].sort((a, b) => Number(!!a.standIn) - Number(!!b.standIn)).map(toAccount);
}

/** The account of the person who owns this phone, if they have made one. */
export function ownAccount({ accounts }: Device): Account | undefined {
  const own = accounts.find(({ standIn }) => !standIn);
  return own && toAccount(own);
}

export function rememberPractice(practice: Practice) {
  const names = Object.fromEntries(practice.actors.map((actor) => [addressOf(actor), actor.name]));
  change((now) => ({
    practices: { ...now.practices, [practice.society]: practice },
    names: { ...now.names, ...names },
  }));
  rememberPeople(practice.people);
}

export function rememberFund(id: string, name: string) {
  if (device.funds[id] !== name) change(({ funds }) => ({ funds: { ...funds, [id]: name } }));
}

export const rememberKey = (fund: string, key: string) => change(({ keys }) => ({ keys: { ...keys, [fund]: key } }));

export const rememberPayee = (fund: string, payee: Payee) =>
  change(({ payees, names }) => ({ payees: { ...payees, [fund]: payee }, names: { [payee.address]: payee.name, ...names } }));

/** Keeps a payment until it has arrived, so that closing the page does not lose the money on its way. */
export const keepPayment = (share: string, payment: PendingPayment) => change(({ payments }) => ({ payments: { ...payments, [share]: payment } }));

export const paymentArrived = (share: string) =>
  change(({ payments }) => ({ payments: Object.fromEntries(Object.entries(payments).filter(([other]) => other !== share)) }));

export const saveDraft = (next: Partial<Draft>) => change(({ draft }) => ({ draft: { ...draft, ...next } }));

/** Adds one of the people who confirm to the fund that is being put together. */
export const addHelper = (helper: { name: string; address: string }) =>
  change(({ draft, names }) => ({
    draft: { ...draft, helpers: [...draft.helpers.filter(({ address }) => address !== helper.address), helper] },
    names: { [helper.address]: helper.name, ...names },
  }));

const setName = (address: string, name: string) => change(({ names }) => ({ names: { ...names, [address]: name } }));

export function rememberPeople(people: PersonDetails[]) {
  change((now) => {
    const known = new Set(now.people.map((person) => JSON.stringify(person)));
    return { people: [...now.people, ...people.filter((person) => !known.has(JSON.stringify(person)))] };
  });
}

export const findPerson = (people: PersonDetails[], seal: Uint8Array) => people.find((person) => matches(person, seal));

/** Takes the names in an invitation. Names this device already has are kept, so a link cannot rename anybody. */
export const acceptNames = (given: Record<string, string>) => change(({ names }) => ({ names: { ...given, ...names } }));

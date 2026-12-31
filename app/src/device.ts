/**
 * What this phone or computer remembers: account keys, names, and the funds it
 * has opened. None of it is sent anywhere.
 */
import {
  UNIT,
  TESTNET,
  addressOf,
  balanceOf,
  isPerson,
  keySigner,
  matches,
  openAccount,
  practiceDollar,
  type PersonDetails,
  type Practice,
  type Signer,
} from '@kumudzi/sdk';
import { Keypair } from '@stellar/stellar-sdk';
import { useSyncExternalStore } from 'react';

/** Somebody this device can act as. */
export interface Account {
  name: string;
  signer: Signer;
}

/** A fund that is still being put together. */
export interface Draft {
  name: string;
  gift: string;
  you: string;
  /** The people who confirm, besides you. */
  helpers: { name: string; address: string }[];
  /** Seconds before a new person is covered, and to object to a request. */
  waiting: number;
  window: number;
}

interface Device {
  /** A stand-in is a helper that somebody plays on their own phone, to test a fund. */
  accounts: { name: string; secret: string; standIn?: boolean }[];
  /** Names by address. */
  names: Record<string, string>;
  /** Everyone whose details this device was given. */
  people: PersonDetails[];
  practices: Record<string, Practice>;
  /** Names of the funds opened here, oldest first. */
  funds: Record<string, string>;
  draft: Draft;
}

export const DAY = 86_400;
export const NO_DRAFT: Draft = { name: '', gift: '25', you: '', helpers: [], waiting: 90 * DAY, window: DAY };
const STORE = 'kumudzi-funds';
const EMPTY: Device = { accounts: [], names: {}, people: [], practices: {}, funds: {}, draft: NO_DRAFT };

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

const toAccount = ({ name, secret }: { name: string; secret: string }): Account => ({
  name,
  signer: keySigner(Keypair.fromSecret(secret)),
});

/** Practice dollars every new account starts with. */
const POCKET = 500n * UNIT;

/** Lets an account that was made elsewhere, such as in a wallet, hold practice money. */
export async function prepare(account: Account): Promise<Account> {
  if ((await balanceOf(TESTNET, practiceDollar(TESTNET), account.signer.address)) === 0n) {
    await openAccount(TESTNET, account.signer, POCKET);
  }
  return account;
}

/** Makes an account on this device and gives it practice money. */
export async function createAccount(name: string, standIn = false): Promise<Account> {
  const account = { name: name.trim(), secret: Keypair.random().secret(), standIn };
  await openAccount(TESTNET, toAccount(account).signer, POCKET);
  change(({ accounts }) => ({ accounts: [...accounts, account] }));
  setName(toAccount(account).signer.address, account.name);
  return toAccount(account);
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

export function acceptDetails(text: string) {
  try {
    const details: unknown = JSON.parse(text);
    if (isPerson(details)) rememberPeople([{ name: details.name, born: details.born, salt: details.salt }]);
  } catch {
    // Not a person's details. The fund still opens.
  }
}

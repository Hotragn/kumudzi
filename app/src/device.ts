/**
 * What this browser remembers: testnet keys, names behind seals, and nicknames.
 * None of it is sent anywhere.
 */
import {
  addressOf,
  isPerson,
  keySigner,
  matches,
  type Actor,
  type PersonDetails,
  type Practice,
  type Signer,
} from '@kumudzi/sdk';
import { Keypair } from '@stellar/stellar-sdk';
import { useSyncExternalStore } from 'react';

interface Device {
  keys: { name: string; secret: string }[];
  /** Nicknames by address. */
  names: Record<string, string>;
  /** Everyone whose details this device was given. */
  people: PersonDetails[];
  practices: Record<string, Practice>;
}

const STORE = 'kumudzi';
const EMPTY: Device = { keys: [], names: {}, people: [], practices: {} };
let device: Device = { ...EMPTY, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') };
// One unreadable entry must not stop every society page from opening.
device.people = device.people.filter(isPerson);
const listeners = new Set<() => void>();

function change(next: Partial<Device>) {
  device = { ...device, ...next };
  localStorage.setItem(STORE, JSON.stringify(device));
  for (const listener of listeners) listener();
}

export function useDevice(): Device {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => device,
  );
}

export function createKey(name: string): string {
  const key = Keypair.random();
  change({
    keys: [...device.keys, { name, secret: key.secret() }],
    names: { ...device.names, [key.publicKey()]: name },
  });
  return key.publicKey();
}

export function rememberPractice(practice: Practice) {
  const names = Object.fromEntries(practice.actors.map((actor) => [addressOf(actor), actor.name]));
  change({
    practices: { ...device.practices, [practice.society]: practice },
    names: { ...device.names, ...names },
    people: [...device.people, ...Object.values(practice.people).flat()],
  });
}

export const setName = (address: string, name: string) =>
  change({ names: { ...device.names, [address]: name } });

export function rememberPeople(people: PersonDetails[]) {
  const known = new Set(device.people.map((person) => JSON.stringify(person)));
  change({ people: [...device.people, ...people.filter((person) => !known.has(JSON.stringify(person)))] });
}

export const findPerson = (people: PersonDetails[], seal: Uint8Array) =>
  people.find((person) => matches(person, seal));

/** A society link that lets an officer read one person's name. */
export function detailsLink(society: string, person: PersonDetails): string {
  const packed = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(person))));
  const safe = packed.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `${location.origin}${location.pathname}#/s/${society}/${safe}`;
}

export function acceptDetails(packed: string) {
  try {
    const bytes = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const details: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (isPerson(details)) rememberPeople([{ name: details.name, born: details.born, salt: details.salt }]);
  } catch {
    // Not a details link. The society page still opens.
  }
}

/** Somebody this browser can act as. */
export interface Identity {
  name: string;
  signer: Signer;
  actor?: Actor;
}

export function identitiesFor(society: string, { keys, practices }: Device): Identity[] {
  const practice = practices[society];
  if (practice) {
    return practice.actors
      .filter(({ role }) => role !== 'director' && role !== 'family')
      .map((actor) => ({ name: actor.name, signer: keySigner(Keypair.fromSecret(actor.secret)), actor }));
  }
  return keys.map(({ name, secret }) => ({ name, signer: keySigner(Keypair.fromSecret(secret)) }));
}

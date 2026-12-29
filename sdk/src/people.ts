/**
 * Names stay off the ledger. A book stores one seal per person, and a seal is a
 * hash of a random salt, the name and the birth date. Whoever holds these
 * details can show that they match. Nobody can read a name from a seal.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export interface PersonDetails {
  name: string;
  /** YYYY-MM-DD */
  born: string;
  /** 16 random bytes, as hex. */
  salt: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SALT = /^[0-9a-f]{32}$/;

export function newPerson(name: string, born: string): PersonDetails {
  const clean = tidy(name);
  if (!clean) throw new Error('Enter a name');
  if (!DATE.test(born)) throw new Error('Enter the birth date as YYYY-MM-DD');
  return { name: clean, born, salt: bytesToHex(randomBytes(16)) };
}

export function sealOf({ name, born, salt }: PersonDetails): Uint8Array {
  // The salt and the date have fixed lengths, so no two people pack the same way.
  return sha256(concatBytes(hexToBytes(salt), utf8ToBytes(born), utf8ToBytes(tidy(name))));
}

/** Whether these are usable details, for anything that comes from a link. */
export function isPerson(value: unknown): value is PersonDetails {
  const { name, born, salt } = (value ?? {}) as Record<string, unknown>;
  const isText = [name, born, salt].every((field) => typeof field === 'string');
  return isText && !!tidy(name as string) && DATE.test(born as string) && SALT.test(salt as string);
}

export function matches(person: PersonDetails, seal: Uint8Array): boolean {
  return bytesToHex(sealOf(person)) === bytesToHex(seal);
}

/** The fingerprint of a death certificate or burial order. The file itself is not uploaded. */
export const paperHash = (file: Uint8Array): Uint8Array => sha256(file);

function tidy(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}

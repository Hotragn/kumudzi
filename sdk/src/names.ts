/**
 * The names of a fund, on the ledger and still private. Each family encrypts
 * its own names with the fund's key before it joins. The key travels in the
 * invitation and is never sent to anybody else. So everyone who was invited
 * can read who is in the fund, also on a new phone, and nobody else can.
 */
import { bytesToHex, concatBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { isPerson, matches, type PersonDetails } from './people.ts';
import type { Book } from './society.ts';

const KEY_BYTES = 32;
/** AES-GCM needs a new one for each message. */
const NONCE_BYTES = 12;

export const newNamesKey = (): string => bytesToHex(randomBytes(KEY_BYTES));
export const isNamesKey = (text: unknown): text is string => typeof text === 'string' && /^[0-9a-f]{64}$/.test(text);

const cipher = (key: string) =>
  crypto.subtle.importKey('raw', Uint8Array.from(key.match(/../g)!, (byte) => parseInt(byte, 16)), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function lockNames(key: string, people: PersonDetails[]): Promise<Uint8Array> {
  const nonce = randomBytes(NONCE_BYTES);
  // As lists, because every byte on the ledger costs rent.
  const text = utf8ToBytes(JSON.stringify(people.map(({ name, born, salt }) => [name, born, salt])));
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, await cipher(key), text as BufferSource);
  return concatBytes(nonce, new Uint8Array(locked));
}

/**
 * The people in a book, as far as this key can read them. A member could write
 * anything here, so only details that match a seal in the same book count.
 */
export async function readNames(key: string, { names, people }: Pick<Book, 'names' | 'people'>): Promise<PersonDetails[]> {
  try {
    const iv = names.slice(0, NONCE_BYTES) as BufferSource;
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await cipher(key), names.slice(NONCE_BYTES) as BufferSource);
    const listed = (JSON.parse(new TextDecoder().decode(text)) as unknown[][]).map(([name, born, salt]) => ({ name, born, salt }));
    return listed.filter(isPerson).filter((person) => people.some(({ seal }) => matches(person, seal)));
  } catch {
    // Another key, or a book without names.
    return [];
  }
}

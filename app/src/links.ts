import { isPerson, type PersonDetails } from '@kumudzi/sdk';

/** Links that carry names, and the key to more of them, from one person to another. They sit after the "#", which browsers do not send to servers. */

export const ADDRESS = /^[GC][A-Z2-7]{55}$/;

/** A link to a page of this app. Parts may hold any text. */
export const linkTo = (...parts: string[]) =>
  `${location.origin}${location.pathname}#/${parts.map(encodeURIComponent).join('/')}`;

/**
 * A link to a fund for the people in it. The key unlocks the names on the
 * ledger. `names` are those of people who have not joined yet.
 */
export const inviteLink = (fund: string, key: string | undefined, names: Record<string, string>) =>
  linkTo('f', fund, 'with', key ?? '-', JSON.stringify(names));

/**
 * A link for a relative abroad. It names one person the share covers, with the
 * details that open their seal, so that nobody can put another name in it.
 */
export const abroadLink = (fund: string, share: string, { name, born, salt }: PersonDetails) =>
  linkTo('f', fund, 'for', share, JSON.stringify({ name, born, salt }));

export function readPerson(text = ''): PersonDetails | undefined {
  try {
    const person: unknown = JSON.parse(text);
    return isPerson(person) ? person : undefined;
  } catch {
    return undefined;
  }
}

/** Words the app uses itself. As a name in a link they would make it say something false. */
const TAKEN = /^(you|somebody|member \d+)$/i;

/** The name in a link, if it can be shown. */
export function cleanName(name: unknown): string | undefined {
  const text = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  return text && !TAKEN.test(text) ? text : undefined;
}

/** The names in an invitation, by address. Whatever is not a name is left out. */
export function readNames(text: string): Record<string, string> {
  try {
    return Object.fromEntries(
      Object.entries(JSON.parse(text) as object).flatMap(([address, given]) => {
        const name = cleanName(given);
        return ADDRESS.test(address) && name ? [[address, name]] : [];
      }),
    );
  } catch {
    // Not a list of names. The fund still opens.
    return {};
  }
}

/** Links that carry names from one person to another. They sit after the "#", which browsers do not send to servers. */
import type { PersonDetails } from '@kumudzi/sdk';

export const ADDRESS = /^[GC][A-Z2-7]{55}$/;

/** A link to a page of this app. Parts may hold any text. */
export const linkTo = (...parts: string[]) =>
  `${location.origin}${location.pathname}#/${parts.map(encodeURIComponent).join('/')}`;

/** A link that lets someone who confirms read a person's name, and the names of the families. */
export const detailsLink = (fund: string, { name, born, salt }: PersonDetails, names: Record<string, string>) =>
  linkTo('f', fund, 'about', JSON.stringify({ name, born, salt }), JSON.stringify(names));

/** A link to a fund that tells the reader who is in it. Names travel only inside the link. */
export const inviteLink = (fund: string, names: Record<string, string>) => linkTo('f', fund, 'with', JSON.stringify(names));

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

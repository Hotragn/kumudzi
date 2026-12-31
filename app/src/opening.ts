/** Opens one practice fund at a time. It carries on if the visitor looks at another page. */
import { TESTNET, openPractice } from '@kumudzi/sdk';
import { useSyncExternalStore } from 'react';
import { rememberPractice } from './device.ts';
import { messageOf } from './words.ts';

interface Opening {
  running: boolean;
  /** Neighbours who have paid in, in the order they did. */
  joined: string[];
  /** The finished fund. */
  fund?: string;
  error?: string;
  /** The visitor has been taken to it. Asking for a practice fund again opens a new one. */
  seen?: boolean;
}

const IDLE: Opening = { running: false, joined: [] };
let opening = IDLE;
let attempts = 0;
const listeners = new Set<() => void>();

function set(next: Partial<Opening>) {
  opening = { ...opening, ...next };
  for (const listener of listeners) listener();
}

export async function startPractice() {
  if (opening.running) return;
  opening = IDLE;
  set({ running: true });
  try {
    const attempt = ++attempts;
    const practice = await openPractice(TESTNET, ({ joined }) => {
      // Neighbours of an opening that failed can still arrive later.
      if (joined && attempt === attempts) set({ joined: [...opening.joined, joined] });
    });
    rememberPractice(practice);
    set({ running: false, fund: practice.society });
  } catch (cause) {
    set({ running: false, error: messageOf(cause) });
  }
}

export const markSeen = () => set({ seen: true });
/** For a page that has not been drawn yet, so nobody has to be told. */
export function forgetSeen() {
  if (opening.seen) opening = IDLE;
}

export const useOpening = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => opening,
  );

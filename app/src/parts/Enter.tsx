/** Getting an account: with the phone's own lock where there is one, and with a key in the browser where there is not. */
import { useEffect, useState, type ReactNode } from 'react';
import { createAccount, createPasskeyAccount, findAccount, type Account } from '../device.ts';
import { canUsePasskeys } from '../passkey.ts';
import { Action } from './ui.tsx';

interface Enter {
  /** Makes an account for this person. Call it straight from a press, or a phone may not ask for the passkey. */
  make(name: string): Promise<Account>;
  /** What the person should know, and the other ways in. Belongs under the button. */
  note: ReactNode;
}

/** `onFound` is called with an account that this person already had. */
export function useEnter(onFound: (me: Account) => unknown): Enter {
  const [able, setAble] = useState(false);
  const [failed, setFailed] = useState(false);
  const [plain, setPlain] = useState(false);
  useEffect(() => void canUsePasskeys.then(setAble), []);

  if (!able || plain) {
    return {
      make: (name) => createAccount(name),
      note: <p className="note">Your account is kept in this browser, with $500 of play money in it. If you clear the browser or lose the device, the account is gone.</p>,
    };
  }
  return {
    async make(name) {
      try {
        return await createPasskeyAccount(name);
      } catch (cause) {
        setFailed(true);
        throw cause;
      }
    },
    note: (
      <>
        <p className="note">
          Your phone or computer asks for your fingerprint, your face or its screen lock. That is your key, so there is no password. You start with $500 of play money.
        </p>
        {failed && (
          <button type="button" className="plain" onClick={() => setPlain(true)}>
            Keep the key in this browser instead
          </button>
        )}
        <Action kind="plain" act={async () => onFound(await findAccount())} doing="Looking for your account">
          I already have an account
        </Action>
      </>
    ),
  };
}

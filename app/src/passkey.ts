/** Passkeys: the phone's own fingerprint, face or screen lock, in place of a password. */
import type { Assertion, Passkey } from '@kumudzi/sdk';

/** A passkey as this device remembers it. The secret half never leaves the phone's own store. */
export interface SavedPasskey {
  /** The smart account it unlocks. */
  address: string;
  /** Both in base64url. */
  credential: string;
  publicKey: string;
}

const encode = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const decode = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));

/** Whether this device can keep a passkey by itself. Asking a computer without a sensor would only confuse. */
export const canUsePasskeys: Promise<boolean> = (async () => {
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
})();

/** The key of a new P-256 credential ends with its 65 byte point. */
const POINT = 65;

/** Makes a passkey. The phone shows `name` when it asks for it later. */
export async function createPasskey(name: string): Promise<{ credential: string; publicKey: Uint8Array }> {
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Kumudzi' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      // It has to be kept in a list on the phone, or a new phone could not offer it.
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    },
  })) as PublicKeyCredential;
  const key = new Uint8Array((made.response as AuthenticatorAttestationResponse).getPublicKey()!);
  return { credential: encode(new Uint8Array(made.rawId)), publicKey: key.slice(-POINT) };
}

/** Asks for a passkey. Without a credential, the phone offers every one it has for this site. */
export async function unlock(challenge: Uint8Array, credential?: string): Promise<Assertion & { credential: string }> {
  const answer = (await navigator.credentials.get({
    publicKey: {
      challenge: challenge as BufferSource,
      userVerification: 'required',
      allowCredentials: credential ? [{ type: 'public-key', id: decode(credential) }] : [],
    },
  })) as PublicKeyCredential;
  const { authenticatorData, clientDataJSON, signature } = answer.response as AuthenticatorAssertionResponse;
  return {
    credential: encode(new Uint8Array(answer.rawId)),
    authenticatorData: new Uint8Array(authenticatorData),
    clientData: new Uint8Array(clientDataJSON),
    signature: new Uint8Array(signature),
  };
}

export const savedPasskey = (address: string, credential: string, publicKey: Uint8Array): SavedPasskey => ({ address, credential, publicKey: encode(publicKey) });

export const passkeyOf = ({ credential, publicKey }: SavedPasskey): Passkey => ({
  publicKey: decode(publicKey),
  unlock: (challenge) => unlock(challenge, credential),
});

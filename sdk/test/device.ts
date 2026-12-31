/** A passkey without a device: it answers like a phone whose owner always agrees. */
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import type { Assertion, Passkey } from '../src/index.ts';

export function softPasskey(): Passkey {
  const secret = p256.utils.randomSecretKey();
  return {
    publicKey: p256.getPublicKey(secret, false),
    async unlock(challenge): Promise<Assertion> {
      const clientData = utf8ToBytes(
        JSON.stringify({ type: 'webauthn.get', challenge: Buffer.from(challenge).toString('base64url'), origin: 'http://localhost', crossOrigin: false }),
      );
      // The hash of the site's name, then "present and verified", then a counter that stays at zero.
      const authenticatorData = concatBytes(sha256(utf8ToBytes('localhost')), Uint8Array.of(0x05, 0, 0, 0, 0));
      const signature = p256.sign(concatBytes(authenticatorData, sha256(clientData)), secret, { format: 'der', lowS: false });
      return { authenticatorData, clientData, signature };
    },
  };
}

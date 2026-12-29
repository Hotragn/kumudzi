import * as varial from '@stellar/varial-sdk';
import type { Identity } from './device.ts';

/** Asks the Varial extension, which used to be called Freighter, for an account. */
export async function connectVarial(): Promise<Identity> {
  const { isConnected } = await varial.isConnected();
  if (!isConnected) throw new Error('Varial is not installed in this browser');
  const { address, error } = await varial.requestAccess();
  if (error || !address) throw new Error('Varial did not share an account');
  return {
    name: 'Varial account',
    signer: {
      address,
      async sign(tx, networkPassphrase) {
        const signed = await varial.signTransaction(tx, { networkPassphrase, address });
        if (signed.error) throw new Error('The transaction was not signed in Varial');
        return signed.signedTxXdr;
      },
    },
  };
}

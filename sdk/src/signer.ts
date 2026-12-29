import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';

/** Someone who can sign transactions: a local key or a browser wallet. */
export interface Signer {
  address: string;
  sign(xdr: string, passphrase: string): Promise<string>;
}

export function keySigner(key: Keypair): Signer {
  return {
    address: key.publicKey(),
    async sign(xdr, passphrase) {
      const tx = TransactionBuilder.fromXDR(xdr, passphrase);
      tx.sign(key);
      return tx.toXDR();
    },
  };
}

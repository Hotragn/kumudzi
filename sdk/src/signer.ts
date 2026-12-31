import { Keypair, TransactionBuilder, type xdr } from '@stellar/stellar-sdk';

/** Someone who can sign transactions: a local key, a browser wallet or a passkey. */
export interface Signer {
  address: string;
  /** Signs a whole transaction, as the account that sends it. */
  sign(xdr: string, passphrase: string): Promise<string>;
  /** Set if another account sends the transactions and pays the network fees. */
  payer?: string;
  /** Then `address` only agrees to what a transaction does. Holds until the ledger with this number. */
  authorize?(entry: xdr.SorobanAuthorizationEntry, until: number, passphrase: string): Promise<xdr.SorobanAuthorizationEntry>;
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

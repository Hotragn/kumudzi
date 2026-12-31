import testnet from '../../deployments/testnet.json' with { type: 'json' };

export interface Network {
  name: string;
  passphrase: string;
  rpcUrl: string;
  friendbot: string;
  /** Hash of the society contract's Wasm, already uploaded to this network. */
  code: string;
  /** The contract that opens accounts for passkeys, and the one that checks their signatures. */
  accounts: string;
  verifier: string;
  /** Issuer of the practice dollars and pounds. */
  issuer: string;
}

export const TESTNET: Network = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  code: testnet.code,
  accounts: testnet.accounts,
  verifier: testnet.verifier,
  issuer: testnet.issuer,
};

export const explorer = (kind: 'tx' | 'contract' | 'account', id: string) =>
  `https://stellar.expert/explorer/testnet/${kind}/${id}`;

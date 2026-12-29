import testnet from '../../deployments/testnet.json' with { type: 'json' };

export interface Network {
  name: string;
  passphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  friendbot: string;
  /** Hash of the society contract's Wasm, already uploaded to this network. */
  code: string;
}

export const TESTNET: Network = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  code: testnet.code,
};

export const explorer = (kind: 'tx' | 'contract' | 'account', id: string) =>
  `https://stellar.expert/explorer/testnet/${kind}/${id}`;

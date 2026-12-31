/** Test accounts and the practice money they hold. */
import {
  Account,
  Asset,
  BASE_FEE,
  Contract,
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
  scValToNative,
} from '@stellar/stellar-sdk';
import { Api } from '@stellar/stellar-sdk/rpc';
import { UNIT, formatAmount } from './amount.ts';
import type { Network } from './network.ts';
import { RoomyServer, pause, submitOrFail } from './rpc.ts';
import type { Signer } from './signer.ts';

const plain = (value: bigint) => formatAmount(value, 7).replaceAll(',', '');

/** In milliseconds. The faucet answers when the account is on the ledger, which takes a few seconds. */
const FAUCET_LIMIT = 20_000;

/** Asks the testnet faucet for lumens. */
export async function fund(network: Network, address: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const reply = await fetch(`${network.friendbot}?addr=${address}`, { signal: AbortSignal.timeout(FAUCET_LIMIT) }).catch(() => null);
    // 400 means the account already exists.
    if (reply?.ok || reply?.status === 400) return;
    if (attempt === 5) throw new Error('The test network is not answering. Try again in a minute.');
    await pause(attempt * 1000);
  }
}

/** The money practice funds use. Its issuer has no key any more, see cli/mint.ts. */
export const practiceDollar = ({ issuer }: Network) => new Asset('USDpractice', issuer);
export const practicePound = ({ issuer }: Network) => new Asset('GBPpractice', issuer);

export interface Opening {
  key: Keypair;
  /** What the account should hold in dollars. */
  dollars: bigint;
  /** Pays for those dollars in pounds, up to this many. */
  pounds?: bigint;
}

/**
 * Opens accounts that hold practice dollars, all in one transaction. The bank
 * pays with test lumens. An account with pounds changes them into dollars on
 * the Stellar order book by itself.
 */
export async function openAccounts(network: Network, bank: Keypair, openings: Opening[]): Promise<string> {
  const server = new RoomyServer(network.rpcUrl);
  const [lumens, dollar, pound] = [Asset.native(), practiceDollar(network), practicePound(network)];
  const builder = await startTransaction(network, bank.publicKey());
  for (const { key, dollars, pounds } of openings) {
    const destination = key.publicKey();
    builder
      .addOperation(Operation.createAccount({ destination, startingBalance: '20' }))
      .addOperation(Operation.changeTrust({ asset: dollar, source: destination }));
    if (dollars === 0n) continue;
    if (pounds) {
      builder
        .addOperation(Operation.changeTrust({ asset: pound, source: destination }))
        .addOperation(change(lumens, SPEND, destination, pound, pounds))
        .addOperation(change(pound, pounds, destination, dollar, dollars, destination));
    } else {
      builder.addOperation(change(lumens, SPEND, destination, dollar, dollars));
    }
  }
  const tx = builder.build();
  tx.sign(bank, ...openings.map(({ key }) => key));
  return (await submitOrFail(server, tx)).txHash;
}

/** Lets an account of the visitor's own hold and spend `dollars`. The faucet gives it lumens first. An account that is already open stays as it is. */
export async function openAccount(network: Network, signer: Signer, dollars: bigint): Promise<string> {
  await fund(network, signer.address);
  const server = new RoomyServer(network.rpcUrl);
  const dollar = practiceDollar(network);
  const tx = (await startTransaction(network, signer.address))
    .addOperation(Operation.changeTrust({ asset: dollar }))
    .addOperation(change(Asset.native(), SPEND, signer.address, dollar, dollars))
    .build();
  const signed = await signer.sign(tx.toXDR(), network.passphrase);
  return (await submitOrFail(server, TransactionBuilder.fromXDR(signed, network.passphrase) as Transaction)).txHash;
}

/** The most lumens one opening may cost. A practice dollar costs 0.01. */
const SPEND = 100n * UNIT;

function change(from: Asset, most: bigint, destination: string, to: Asset, amount: bigint, source?: string) {
  return Operation.pathPaymentStrictReceive({
    sendAsset: from,
    sendMax: plain(most),
    destination,
    destAsset: to,
    destAmount: plain(amount),
    path: [],
    source,
  });
}

/** What an account or contract holds of an asset, which may be nothing. */
export async function balanceOf(network: Network, asset: Asset, address: string): Promise<bigint> {
  const server = new RoomyServer(network.rpcUrl);
  if (asset.isNative() && address.startsWith('G')) {
    return (await server.getAccountEntry(address)).balance;
  }
  try {
    const { balanceEntry } = await server.getAssetBalance(address, asset, network.passphrase);
    return BigInt(balanceEntry?.amount ?? 0);
  } catch (error) {
    // An account without a trustline cannot hold the asset, so it holds none.
    if (/^Error: Trustline for .* not found/.test(String(error))) return 0n;
    throw error;
  }
}

/** Whether this account exists and is ready to be paid in this asset. */
export async function canReceive(network: Network, asset: Asset, address: string): Promise<boolean> {
  try {
    if (asset.isNative()) await new RoomyServer(network.rpcUrl).getAccountEntry(address);
    else await new RoomyServer(network.rpcUrl).getAssetBalance(address, asset, network.passphrase);
    return true;
  } catch (error) {
    if (/not found/i.test(String(error))) return false;
    throw error;
  }
}

/** The classic asset behind a Stellar asset contract. */
export async function assetOf(network: Network, token: string): Promise<Asset> {
  const server = new RoomyServer(network.rpcUrl);
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
    fee: BASE_FEE,
    networkPassphrase: network.passphrase,
  })
    .addOperation(new Contract(token).call('name'))
    .setTimeout(30)
    .build();
  const reply = await server.simulateTransaction(tx);
  if (!Api.isSimulationSuccess(reply)) throw new Error(`${token} is not a token`);
  const [code, issuer] = (scValToNative(reply.result!.retval) as string).split(':');
  const asset = issuer ? new Asset(code!, issuer) : Asset.native();
  // Any contract can answer to "name". Only the asset's own contract has this address.
  if (asset.contractId(network.passphrase) !== token) throw new Error(`${token} is not a Stellar asset`);
  return asset;
}

/** A classic transaction with a fee that wins in a busy ledger. */
export async function startTransaction(network: Network, source: string) {
  return new TransactionBuilder(await new RoomyServer(network.rpcUrl).getAccount(source), {
    fee: String(Number(BASE_FEE) * 100),
    networkPassphrase: network.passphrase,
  }).setTimeout(120);
}

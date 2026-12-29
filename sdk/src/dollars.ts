/** Test accounts, a practice currency, and paying in whatever currency you hold. */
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
import { formatAmount, parseAmount } from './amount.ts';
import type { Network } from './network.ts';
import { RoomyServer, pause, submitOrFail } from './rpc.ts';
import type { Signer } from './signer.ts';

const plain = (value: bigint) => formatAmount(value, 7).replaceAll(',', '');

/** Asks the testnet faucet for lumens. */
export async function fund(network: Network, address: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const reply = await fetch(`${network.friendbot}?addr=${address}`).catch(() => null);
    // 400 means the account already exists.
    if (reply?.ok || reply?.status === 400) return;
    if (attempt === 5) throw new Error('The testnet faucet is not answering. Try again in a minute.');
    await pause(attempt * 1000);
  }
}

export interface PracticeMoney {
  dollar: Asset;
  pound: Asset;
  /** The dollar's contract address. */
  token: string;
  hash: string;
}

export interface Holder {
  key: Keypair;
  dollars: bigint;
  pounds?: bigint;
}

/**
 * Creates accounts that hold practice dollars and pounds, and an offer on the
 * Stellar order book to change pounds into dollars.
 */
export async function openPracticeBank(
  network: Network,
  bank: Keypair,
  holders: Holder[],
): Promise<PracticeMoney> {
  const server = new RoomyServer(network.rpcUrl);
  const dollar = new Asset('USDpractice', bank.publicKey());
  const pound = new Asset('GBPpractice', bank.publicKey());
  const builder = await transaction(network, server, bank.publicKey());
  for (const { key, dollars, pounds } of holders) {
    const destination = key.publicKey();
    builder
      .addOperation(Operation.createAccount({ destination, startingBalance: '20' }))
      .addOperation(Operation.changeTrust({ asset: dollar, source: destination }));
    if (dollars > 0n) {
      builder.addOperation(Operation.payment({ asset: dollar, destination, amount: plain(dollars) }));
    }
    if (pounds) {
      builder
        .addOperation(Operation.changeTrust({ asset: pound, source: destination }))
        .addOperation(Operation.payment({ asset: pound, destination, amount: plain(pounds) }));
    }
  }
  builder.addOperation(
    Operation.manageSellOffer({ selling: dollar, buying: pound, amount: '10000', price: '0.75' }),
  );
  const tx = builder.build();
  tx.sign(bank, ...holders.map(({ key }) => key));
  const { txHash } = await submitOrFail(server, tx);

  const contract = (await transaction(network, server, bank.publicKey()))
    .addOperation(Operation.createStellarAssetContract({ asset: dollar }))
    .build();
  const ready = await server.prepareTransaction(contract);
  ready.sign(bank);
  await submitOrFail(server, ready);
  return { dollar, pound, token: dollar.contractId(network.passphrase), hash: txHash };
}

export interface Quote {
  /** What the sender gives up. */
  cost: bigint;
  path: Asset[];
}

interface PathRecord {
  source_amount: string;
  path: { asset_type: string; asset_code?: string; asset_issuer?: string }[];
}

/** The cheapest way to receive `amount` of one asset by paying in another, or null. */
export async function quote(network: Network, from: Asset, to: Asset, amount: bigint): Promise<Quote | null> {
  const query = new URLSearchParams({
    source_assets: from.isNative() ? 'native' : `${from.getCode()}:${from.getIssuer()}`,
    destination_amount: plain(amount),
    destination_asset_type: to.getAssetType(),
  });
  if (!to.isNative()) {
    query.set('destination_asset_code', to.getCode());
    query.set('destination_asset_issuer', to.getIssuer()!);
  }
  const reply = await fetch(`${network.horizonUrl}/paths/strict-receive?${query}`);
  if (!reply.ok) throw new Error('Could not get an exchange rate');
  const { _embedded } = (await reply.json()) as { _embedded: { records: PathRecord[] } };
  const quotes = _embedded.records.map(({ source_amount, path }) => ({
    cost: parseAmount(source_amount),
    path: path.map((hop) =>
      hop.asset_type === 'native' ? Asset.native() : new Asset(hop.asset_code!, hop.asset_issuer!),
    ),
  }));
  return quotes.sort((a, b) => (a.cost < b.cost ? -1 : 1))[0] ?? null;
}

/** Buys exactly `amount` of `to` on the Stellar exchange, paying up to 1% over the quote. */
export async function exchange(
  network: Network,
  signer: Signer,
  from: Asset,
  to: Asset,
  amount: bigint,
  { cost, path }: Quote,
): Promise<string> {
  const server = new RoomyServer(network.rpcUrl);
  const tx = (await transaction(network, server, signer.address))
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: from,
        sendMax: plain((cost * 101n) / 100n),
        destination: signer.address,
        destAsset: to,
        destAmount: plain(amount),
        path,
      }),
    )
    .build();
  const signed = await signer.sign(tx.toXDR(), network.passphrase);
  const result = await submitOrFail(server, TransactionBuilder.fromXDR(signed, network.passphrase) as Transaction);
  return result.txHash;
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

async function transaction(network: Network, server: RoomyServer, source: string) {
  return new TransactionBuilder(await server.getAccount(source), {
    fee: String(Number(BASE_FEE) * 100),
    networkPassphrase: network.passphrase,
  }).setTimeout(120);
}

/** Adds a trustline, which an account needs before it can hold an issued asset. */
export async function allowAsset(network: Network, signer: Signer, asset: Asset): Promise<string> {
  const server = new RoomyServer(network.rpcUrl);
  const tx = (await transaction(network, server, signer.address))
    .addOperation(Operation.changeTrust({ asset }))
    .build();
  const signed = await signer.sign(tx.toXDR(), network.passphrase);
  const result = await submitOrFail(server, TransactionBuilder.fromXDR(signed, network.passphrase) as Transaction);
  return result.txHash;
}

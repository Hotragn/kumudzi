/**
 * npm run mint: makes the practice money every fund on testnet uses. It needs to
 * run once, and again after a testnet reset.
 *
 * One account issues the dollars and pounds and leaves standing offers for them
 * on the Stellar order book. Then it gives up its only key, so nobody can change
 * the money or the offers afterwards, including us.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Asset, Keypair, Operation, SorobanDataBuilder, xdr, Address } from '@stellar/stellar-sdk';
import { TESTNET, explorer, fund, startTransaction, submitOrFail, RoomyServer } from '../index.ts';

/** The network's limit is close to a year. This is about half of that. */
const KEEP_LEDGERS = 3_000_000;

const issuer = Keypair.random();
const dollar = new Asset('USDpractice', issuer.publicKey());
const pound = new Asset('GBPpractice', issuer.publicKey());
const server = new RoomyServer(TESTNET.rpcUrl);
const lumens = Asset.native();

await fund(TESTNET, issuer.publicKey());
const deploy = await server.prepareTransaction(
  (await startTransaction(TESTNET, issuer.publicKey()))
    .addOperation(Operation.createStellarAssetContract({ asset: dollar }))
    .build(),
);
deploy.sign(issuer);
await submitOrFail(server, deploy);

const token = dollar.contractId(TESTNET.passphrase);
const instance = xdr.LedgerKey.contractData(
  new xdr.LedgerKeyContractData({
    contract: new Address(token).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.persistent,
  }),
);
const keep = await server.prepareTransaction(
  (await startTransaction(TESTNET, issuer.publicKey()))
    .addOperation(Operation.extendFootprintTtl({ extendTo: KEEP_LEDGERS }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly([instance]).build())
    .build(),
);
keep.sign(issuer);
await submitOrFail(server, keep);

const amount = '100000000';
const offers = (await startTransaction(TESTNET, issuer.publicKey()))
  .addOperation(Operation.manageSellOffer({ selling: dollar, buying: lumens, amount, price: '0.01' }))
  .addOperation(Operation.manageSellOffer({ selling: pound, buying: lumens, amount, price: '0.0133' }))
  .addOperation(Operation.manageSellOffer({ selling: dollar, buying: pound, amount, price: '0.75' }))
  .addOperation(Operation.setOptions({ masterWeight: 0 }))
  .build();
offers.sign(issuer);
const { txHash } = await submitOrFail(server, offers);

const file = new URL('../../../deployments/testnet.json', import.meta.url);
const recorded = JSON.parse(readFileSync(file, 'utf8')) as object;
writeFileSync(file, `${JSON.stringify({ ...recorded, issuer: issuer.publicKey() }, null, 2)}\n`);
console.log(`Practice money is ready: ${explorer('account', issuer.publicKey())}`);
console.log(`The offers, and the end of the issuer's key: ${explorer('tx', txHash)}`);

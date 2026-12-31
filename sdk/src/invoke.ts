/** One call to any contract, for the few things that are not a society. */
import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  Transaction,
  TransactionBuilder,
  scValToNative,
  type xdr,
} from '@stellar/stellar-sdk';
import { Api } from '@stellar/stellar-sdk/rpc';
import type { Network } from './network.ts';
import { RoomyServer, submitOrFail } from './rpc.ts';
import type { Signer } from './signer.ts';

/** Sends one contract operation, for which only the sender has to sign. */
export async function send<T>(network: Network, sender: Signer, operation: xdr.Operation): Promise<{ hash: string; value: T }> {
  const server = new RoomyServer(network.rpcUrl);
  const source = sender.payer ?? sender.address;
  const tx = new TransactionBuilder(await server.getAccount(source), { fee: BASE_FEE, networkPassphrase: network.passphrase })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const ready = await server.prepareTransaction(tx);
  const signed = await sender.sign(ready.toXDR(), network.passphrase);
  const result = await submitOrFail(server, TransactionBuilder.fromXDR(signed, network.passphrase) as Transaction);
  return { hash: result.txHash, value: scValToNative(result.returnValue!) as T };
}

export const invoke = <T>(network: Network, sender: Signer, contract: string, method: string, args: xdr.ScVal[] = []) =>
  send<T>(network, sender, new Contract(contract).call(method, ...args));

/** Asks a contract something without sending anything. */
export async function look<T>(network: Network, contract: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee: BASE_FEE, networkPassphrase: network.passphrase })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(30)
    .build();
  const reply = await new RoomyServer(network.rpcUrl).simulateTransaction(tx);
  if (!Api.isSimulationSuccess(reply)) throw new Error(`${contract} did not answer to ${method}`);
  return scValToNative(reply.result!.retval) as T;
}

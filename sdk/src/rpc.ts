import { FeeBumpTransaction, SorobanDataBuilder, Transaction } from '@stellar/stellar-sdk';
import { Api, Server } from '@stellar/stellar-sdk/rpc';

import type { Network } from './network.ts';
/** Room for 50 more addresses of 44 bytes in a page of the roster. */
const EXTRA_WRITE_BYTES = 2_200;
const EXTRA_INSTRUCTIONS = 1.2;
/** In stroops. The network refunds what is not used. */
const EXTRA_FEE = 200_000n;

/**
 * An RPC client that declares slightly more resources than a simulation used.
 *
 * Every new member adds one address to the roster. Someone who joins just after
 * another member would otherwise declare 44 bytes too few and fail.
 */
export class RoomyServer extends Server {
  override async simulateTransaction(
    ...args: Parameters<Server['simulateTransaction']>
  ): Promise<Api.SimulateTransactionResponse> {
    const reply = await super.simulateTransaction(...args);
    if (!Api.isSimulationSuccess(reply)) return reply;
    const { resources, resourceFee } = reply.transactionData.build();
    const fee = BigInt(resourceFee) + EXTRA_FEE;
    return {
      ...reply,
      minResourceFee: fee.toString(),
      transactionData: new SorobanDataBuilder(reply.transactionData.build())
        .setResources(
          Math.ceil(resources.instructions * EXTRA_INSTRUCTIONS),
          resources.diskReadBytes,
          resources.writeBytes + EXTRA_WRITE_BYTES,
        )
        .setResourceFee(fee),
    };
  }
}

/** Sends a signed transaction and waits until it is in a ledger. */
export async function submit(server: Server, tx: Transaction | FeeBumpTransaction) {
  let sent = await server.sendTransaction(tx);
  for (let attempt = 1; sent.status === 'TRY_AGAIN_LATER' && attempt < 5; attempt++) {
    await pause(attempt * 1000);
    sent = await server.sendTransaction(tx);
  }
  if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
    throw new Error(`The network refused transaction ${sent.hash} (${sent.status})`);
  }
  const result = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (result.status !== 'SUCCESS') throw new Error(`Transaction ${sent.hash} ended as ${result.status}`);
  return result;
}

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The network's own clock, which decides when waiting periods end. */
export async function ledgerTime(network: Network): Promise<bigint> {
  const { closeTime } = await new Server(network.rpcUrl).getLatestLedger();
  return BigInt(closeTime);
}

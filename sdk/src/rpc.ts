import { bytesToHex } from '@noble/hashes/utils.js';
import { SorobanDataBuilder, Transaction } from '@stellar/stellar-sdk';
import { Api, Server } from '@stellar/stellar-sdk/rpc';
import type { Network } from './network.ts';

/** Room for 50 more addresses of 44 bytes in a page of the roster. */
const EXTRA_WRITE_BYTES = 2_200;
const EXTRA_INSTRUCTIONS = 1.2;
/** In stroops. The network refunds what is not used. */
const EXTRA_FEE = 200_000n;

const SERVER_BUSY = -32004;
/** In milliseconds. Without it, a laptop that wakes up waits forever on a dead connection. */
const REPLY_LIMIT = 10_000;

const isPassing = (error: unknown) =>
  (error as { code?: number } | null)?.code === SERVER_BUSY ||
  // What a reply that was cut off half way turns into.
  error instanceof TypeError ||
  /timeout|timed out|fetch failed|network error/i.test(String(error));

/** Asks again after a passing problem. Only for questions that change nothing. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (error) {
      if (!isPassing(error) || attempt === 6) throw error;
      await pause(1000 * attempt);
    }
  }
}

/**
 * An RPC client that declares slightly more resources than a simulation used.
 *
 * Every new member adds one address to the roster. Someone who joins just after
 * another member would otherwise declare 44 bytes too few and fail.
 */
export class RoomyServer extends Server {
  constructor(url: string) {
    super(url, { timeout: REPLY_LIMIT });
  }

  override getLedgerEntries(...keys: Parameters<Server['getLedgerEntries']>) {
    return patiently(() => super.getLedgerEntries(...keys));
  }

  override async simulateTransaction(
    ...args: Parameters<Server['simulateTransaction']>
  ): Promise<Api.SimulateTransactionResponse> {
    const reply = await patiently(() => super.simulateTransaction(...args));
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

/** The transaction had no effect. It is safe to sign a new one. */
export class NotSentError extends Error {}

/** Nobody could say whether the transaction went through. */
export class UnknownOutcomeError extends Error {}

const refusal = (reason = 'no reason given') =>
  reason === 'txInsufficientBalance'
    ? 'This account does not have enough lumens for the network fee'
    : `The network refused the transaction (${reason})`;

type Rpc = Pick<Server, 'sendTransaction' | 'getTransaction'>;

const MISSES_ALLOWED = 20;

/**
 * Sends a signed transaction and follows it until its outcome is certain.
 *
 * A lost reply must never lead to a second payment. The same signed transaction
 * can only run once, so it is sent again until the network answers, and it is
 * given up only after its time limit has passed on the ledger.
 */
export async function submit(server: Rpc, tx: Transaction, wait = 1500) {
  const hash = bytesToHex(tx.hash());
  const expires = Number(tx.timeBounds?.maxTime ?? Infinity);
  let accepted = false;
  let replyLost = false;
  for (let misses = 0; misses < MISSES_ALLOWED; ) {
    try {
      if (!accepted) {
        const { status, errorResult } = await server.sendTransaction(tx);
        accepted = status === 'PENDING' || status === 'DUPLICATE';
        // After a lost reply, an error may only mean that it already ran.
        if (status === 'ERROR' && !replyLost) {
          throw new NotSentError(refusal(errorResult?.result.type));
        }
      }
      const result = await server.getTransaction(hash);
      if (result.status !== 'NOT_FOUND') return result;
      if (result.latestLedgerCloseTime > expires) {
        throw new NotSentError(`Transaction ${hash} ran out of time and had no effect`);
      }
      misses = 0;
    } catch (error) {
      if (error instanceof NotSentError) throw error;
      replyLost ||= !accepted;
      misses++;
    }
    await pause(wait);
  }
  throw new UnknownOutcomeError(`Transaction ${hash} may still go through`);
}

/** The same, for callers that have nothing to do when a transaction fails. */
export async function submitOrFail(server: Rpc, tx: Transaction) {
  const result = await submit(server, tx);
  if (result.status !== 'SUCCESS') throw new NotSentError(`Transaction ${result.txHash} failed`);
  return result;
}

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The network's own clock, which decides when waiting periods end. */
export async function ledgerTime(network: Network): Promise<bigint> {
  const { closeTime } = await new RoomyServer(network.rpcUrl).getLatestLedger();
  return BigInt(closeTime);
}

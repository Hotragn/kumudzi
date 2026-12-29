import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Account, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { NotSentError, UnknownOutcomeError, submit } from '../src/rpc.ts';

type Server = Parameters<typeof submit>[0];

function signedTransaction() {
  const key = Keypair.random();
  const tx = new TransactionBuilder(new Account(key.publicKey(), '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: '5' }))
    .setTimeout(60)
    .build();
  tx.sign(key);
  return tx;
}

/** Plays back one answer per call. An Error stands for a lost connection. */
function network(sends: unknown[], reads: unknown[]) {
  const sent: string[] = [];
  const next = (answers: unknown[]) => {
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const server = {
    sendTransaction: async (tx: ReturnType<typeof signedTransaction>) => {
      sent.push(tx.toXDR());
      return next(sends);
    },
    getTransaction: async () => next(reads),
  } as unknown as Server;
  return { server, sent };
}

const lost = new Error('connection lost');
const waiting = { status: 'NOT_FOUND', latestLedgerCloseTime: 0 };
const success = { status: 'SUCCESS', txHash: 'abc' };

test('a lost reply sends the same signed transaction again, never a new one', async () => {
  const { server, sent } = network([lost, { status: 'DUPLICATE' }], [waiting, success]);
  assert.equal((await submit(server, signedTransaction(), 0)).status, 'SUCCESS');
  assert.equal(new Set(sent).size, 1);
});

test('an error after a lost reply may mean that it already ran', async () => {
  const { server } = network([lost, { status: 'ERROR' }], [waiting, success]);
  assert.equal((await submit(server, signedTransaction(), 0)).status, 'SUCCESS');
});

test('a refusal on the first try is final', async () => {
  const { server } = network([{ status: 'ERROR' }], [waiting]);
  await assert.rejects(submit(server, signedTransaction(), 0), NotSentError);
});

test('it gives up safely once the time limit has passed on the ledger', async () => {
  const late = { status: 'NOT_FOUND', latestLedgerCloseTime: Date.now() / 1000 + 3600 };
  const { server } = network([{ status: 'PENDING' }], [waiting, late]);
  await assert.rejects(submit(server, signedTransaction(), 0), NotSentError);
});

test('it says so when nobody can tell what happened', async () => {
  const { server } = network([{ status: 'PENDING' }], [lost]);
  await assert.rejects(submit(server, signedTransaction(), 0), UnknownOutcomeError);
});

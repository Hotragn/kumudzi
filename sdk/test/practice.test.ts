import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { NEIGHBOURS, TESTNET, addressOf, neighboursMove, practiceActor, type Book, type Claim, type Stage } from '../src/index.ts';

const ids = ['you', ...NEIGHBOURS.map(({ id }) => id), 'home'];
const practice = {
  society: 'CCJTU4PE4UVAEIPLLRMCWMBWR3QABXHBFKJS5BIPYW5KREZYVEQTSN5E',
  actors: ids.map((id) => ({ id, name: id, secret: Keypair.random().secret() })),
  people: [],
};
const at = (id: string) => addressOf(practiceActor(practice.actors, id));
const books = (...who: string[]) => new Map(who.map((id) => [at(id), {} as Book]));
const claim = (book: string, tag: Stage['tag'], approvals: string[] = [], objections: string[] = []) =>
  ({
    report: { book: at(book) },
    approvals: approvals.map(at),
    objections: objections.map(at),
    stage: { tag, values: [0n] },
  }) as unknown as Claim;
const next = (inFund: string[], ...claims: Claim[]) =>
  neighboursMove(TESTNET, practice, { books: books(...inFund), claims: new Map(claims.entries()) })?.key;

test('the neighbours wait until you have joined', () => {
  assert.equal(next(['ruth', 'daniel']), undefined);
  assert.equal(next(['ruth', 'daniel', 'you']), 'report');
});

test('one neighbour confirms, and the second answer is left to you', () => {
  assert.equal(next(['you'], claim('ruth', 'Reported')), 'approve 0 daniel');
  assert.equal(next(['you'], claim('ruth', 'Reported', ['daniel'])), undefined);
});

test('if you object, another neighbour looks at it as well', () => {
  assert.equal(next(['you'], claim('ruth', 'Reported', ['daniel'], ['you'])), 'approve 0 esnath');
});

test('a death that was reported twice is only handled once', () => {
  const scene = {
    books: new Map([
      [at('you'), {} as Book],
      [at('ruth'), { people: [{ buried: true }] } as Book],
    ]),
    claims: new Map([[1, { ...claim('ruth', 'Reported'), report: { book: at('ruth'), person: 0 } } as Claim]]),
  };
  assert.equal(neighboursMove(TESTNET, practice, scene), undefined);
});

test('the money is sent once it is confirmed, and only once', () => {
  assert.equal(next(['you'], claim('ruth', 'Approved', ['daniel', 'you'])), 'pay 0');
  assert.equal(next(['you'], claim('ruth', 'Paid', ['daniel', 'you'])), undefined);
});

test('two neighbours object to your false report, one after the other', () => {
  const paid = claim('ruth', 'Paid');
  assert.equal(next(['you'], paid, claim('you', 'Reported')), 'object 1 esnath');
  assert.equal(next(['you'], paid, claim('you', 'Reported', [], ['esnath'])), 'object 1 daniel');
  assert.equal(next(['you'], paid, claim('you', 'Stopped', [], ['esnath', 'daniel'])), undefined);
});

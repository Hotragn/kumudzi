import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inPounds, isLeaving, newPayment } from '../src/index.ts';

const book = (until: number, keep: number, ends: bigint) => ({ until, notice: { keep, ends } });

test('a family that asked for everything back takes no more money', () => {
  const totals = { funerals: 3 };
  assert.equal(isLeaving(book(5, 0, 9n), totals), true);
  assert.equal(isLeaving(book(5, 0, 0n), totals), false, 'no notice was given');
  assert.equal(isLeaving(book(5, 1, 9n), totals), false, 'one gift stays');
  assert.equal(isLeaving(book(3, 0, 9n), totals), false, 'the money ran out, and new money starts again');
});

test('every payment from abroad has an account of its own', () => {
  const [one, two] = [newPayment(4), newPayment(4)];
  assert.notEqual(one.secret, two.secret);
  assert.equal(one.changed, undefined);
  assert.equal(inPounds(100n), 75n);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatAmount, parseAmount } from '../src/amount.ts';

test('amounts survive a round trip', () => {
  assert.equal(parseAmount('1,250.5'), 12_505_000_000n);
  assert.equal(formatAmount(12_505_000_000n), '1,250.50');
  assert.equal(formatAmount(1n), '0.0000001');
  assert.equal(formatAmount(-UNIT_AND_A_HALF), '-1.50');
});
const UNIT_AND_A_HALF = 15_000_000n;

test('anything ambiguous is refused', () => {
  for (const text of ['', '-1', '1e5', '1.12345678', 'abc', '.5']) {
    assert.throws(() => parseAmount(text));
  }
});

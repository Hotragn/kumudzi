import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NotSentError, UnknownOutcomeError } from '@kumudzi/sdk';
import { list, messageOf, possessive, span } from '../src/words.ts';

test("the contract's messages become words for families", () => {
  assert.equal(messageOf(new Error('Only the owner of the book can do this')), 'Only the person whose money it is can take it out.');
  // The words of the contract never reach a visitor.
  for (const text of ['The society cannot pay itself. Name others.', 'No book has a stamp left, so there is nothing to pay', 'This book is leaving, so it takes no new stamps. The owner can cancel the notice.', 'The notice is over. Collect that money first.', 'Only members who are covered and have finished the waiting period can object.']) {
    assert.doesNotMatch(messageOf(new Error(text)), /society|book|stamp|officer|claim/i, text);
  }
});

test('a passkey that was refused is not called a network problem', () => {
  assert.match(messageOf(new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError')), /did not confirm that it was you/);
});

test('a lost connection, a refusal and an unknown outcome read differently', () => {
  assert.match(messageOf(new TypeError('Failed to fetch')), /could not reach the network/);
  assert.match(messageOf(new Error('Account not found: GABC')), /could not reach the network/);
  assert.match(messageOf(new Error('canceled')), /could not reach the network/);
  assert.match(messageOf(new NotSentError('The network refused the transaction (txTooLate)')), /nothing was sent/);
  assert.match(messageOf(new NotSentError('The network refused the transaction (txBadSeq)')), /Look at the fund/);
  assert.match(messageOf(new UnknownOutcomeError('x')), /may still go through/);
});

test('lists, owners and times', () => {
  assert.equal(list(['Ruth', 'Daniel', 'Mercy']), 'Ruth, Daniel and Mercy');
  assert.equal(possessive('You'), 'your');
  assert.equal(span(86_400), '1 day');
  assert.equal(span(60), '1 minute');
  assert.equal(span(59.2), '60 seconds');
  assert.equal(span(1), '1 second');
  assert.equal(span(90 * 86_400), '90 days');
});

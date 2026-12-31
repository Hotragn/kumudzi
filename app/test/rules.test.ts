import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Book, Claim, Person, Stage } from '@kumudzi/sdk';
import { coveredFrom, isInvolved, stateOf } from '../src/rules.ts';

const DAY = 86_400n;
const person = (since: bigint, buried = false) => ({ since, buried }) as Person;
const report = { book: 'ruth', person: 0, director: 'home', family: 'ruth' } as Claim['report'];
const claim = (stage: Stage) => ({ report, stage }) as Claim;
const books = (buried = false, owner = 'ruth') => new Map([['ruth', { owner, people: [person(0n, buried)] } as Book]]);
const at = (stage: Stage, now: number, buried = false) => stateOf(claim(stage), { rules: { window: DAY }, books: books(buried), now });

test('a family is covered when its first living person has waited long enough', () => {
  const rules = { waiting: 90n * DAY };
  assert.equal(coveredFrom({ people: [person(10n * DAY), person(5n * DAY)] }, rules), 95 * 86_400);
  assert.equal(coveredFrom({ people: [person(10n * DAY), person(5n * DAY, true)] }, rules), 100 * 86_400);
  assert.equal(coveredFrom({ people: [person(0n, true)] }, rules), undefined);
});

test('a confirmed request can be paid only after the time to object', () => {
  const approved: Stage = { tag: 'Approved', values: [1000n] };
  assert.equal(at({ tag: 'Reported' }, 0), 'asking');
  assert.equal(at(approved, 1000), 'waiting');
  assert.equal(at(approved, 1000 + 86_400), 'ready');
  assert.equal(at({ tag: 'Stopped' }, 0), 'refused');
});

test('a second request for the same death is settled', () => {
  assert.equal(at({ tag: 'Reported' }, 0, true), 'settled');
});

test('whoever is paid, or now holds the share, cannot confirm', () => {
  for (const address of ['ruth', 'home', 'heir']) {
    assert.equal(isInvolved(address, claim({ tag: 'Reported' }), books(false, 'heir')), true, address);
  }
  assert.equal(isInvolved('daniel', claim({ tag: 'Reported' }), books()), false);
});

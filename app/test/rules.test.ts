import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Book, Claim, Person, Stage } from '@kumudzi/sdk';
import { askedOf, calendar, coveredFrom, dayOfDeath, isInvolved, isSamePerson, secondsOfDeath, stateOf } from '../src/rules.ts';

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

test('money asked back is what the notice does not keep, as long as it is still there', () => {
  const fund = { totals: { held_until: 0n }, rules: { window: 60n } };
  const asked = (keep: number, ends: bigint, left: number) => askedOf({ notice: { keep, ends } }, left, fund);
  assert.equal(asked(0, 0n, 4), undefined);
  assert.deepEqual(asked(0, 900n, 4), { back: 4, ends: 900, ready: 900, leaving: true });
  assert.deepEqual(asked(1, 900n, 4), { back: 3, ends: 900, ready: 900, leaving: false });
  // A death that is confirmed holds it for two windows after the notice at most.
  const held = (held_until: bigint) => askedOf({ notice: { keep: 0, ends: 900n } }, 4, { ...fund, totals: { held_until } })?.ready;
  assert.deepEqual([held(850n), held(960n), held(5000n)], [900, 960, 1020]);
  // Funerals used up what was asked for.
  assert.equal(asked(2, 900n, 2), undefined);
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

test('a day of death is the same day in every country', () => {
  const now = BigInt(Date.UTC(2027, 0, 10, 15) / 1000);
  const earlier = secondsOfDeath('2027-01-01', '2027-01-10', now);
  for (const zone of ['America/Los_Angeles', 'UTC', 'Africa/Blantyre', 'Pacific/Auckland']) {
    process.env.TZ = zone;
    assert.equal(dayOfDeath(earlier), '2027-01-01', zone);
  }
  // Today is this moment, and no day is ever in the future.
  assert.equal(secondsOfDeath('2027-01-10', '2027-01-10', now), now);
  assert.equal(secondsOfDeath('2027-01-10', '2027-01-11', now - 36_000n), now - 36_000n);
  process.env.TZ = 'America/New_York';
  assert.equal(calendar(new Date('2027-01-01T02:00:00Z')), '2026-12-31');
});

test('the same person is known again, however the name was typed', () => {
  const person = (name: string, born: string) => ({ name, born, salt: '' });
  assert.ok(isSamePerson(person('Ivy  Banda ', '1945-07-07'), person('ivy banda', '1945-07-07')));
  assert.ok(!isSamePerson(person('Ivy Banda', '1945-07-07'), person('Ivy Banda', '1975-07-07')));
});

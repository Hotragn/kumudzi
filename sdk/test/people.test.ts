import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPerson, matches, newPerson, sealOf } from '../src/people.ts';

test('a seal matches the same details and nothing else', () => {
  const agnes = newPerson('Agnes Banda', '1948-09-30');
  const seal = sealOf(agnes);
  assert.equal(seal.length, 32);
  assert.ok(matches({ ...agnes, name: '  Agnes   Banda ' }, seal));
  assert.ok(!matches({ ...agnes, name: 'Agnes Phiri' }, seal));
  assert.ok(!matches({ ...agnes, born: '1948-09-29' }, seal));
  assert.ok(!matches({ ...agnes, salt: '00'.repeat(16) }, seal));
});

test('the same person gets a different seal every time', () => {
  const first = sealOf(newPerson('Agnes Banda', '1948-09-30'));
  const second = sealOf(newPerson('Agnes Banda', '1948-09-30'));
  assert.notDeepEqual(first, second);
});

test('refuses details that cannot be checked later', () => {
  assert.throws(() => newPerson('  ', '1948-09-30'), /name/);
  assert.throws(() => newPerson('Agnes Banda', '30/09/1948'), /birth date/);
});

test('only plain text passes as details from a link', () => {
  const agnes = newPerson('Agnes Banda', '1948-09-30');
  assert.ok(isPerson(agnes));
  // A list with one date reads like that date once it is turned into text.
  assert.ok(!isPerson({ ...agnes, born: [agnes.born] }));
  assert.ok(!isPerson({ ...agnes, salt: [agnes.salt] }));
  assert.ok(!isPerson({ ...agnes, name: 7 }));
  assert.ok(!isPerson(null));
});

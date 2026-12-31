import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanName, readNames } from '../src/links.ts';

const MERCY = `G${'A'.repeat(55)}`;

test('names travel in a link', () => {
  assert.deepEqual(readNames(JSON.stringify({ [MERCY]: ' Mercy Chirwa ' })), { [MERCY]: 'Mercy Chirwa' });
});

test('a link cannot use the words of the app as a name', () => {
  for (const name of ['You', ' you ', 'Somebody', 'Member 3', '', 7]) assert.equal(cleanName(name), undefined, String(name));
  assert.deepEqual(readNames(JSON.stringify({ [MERCY]: 'You', 'not an address': 'Mercy' })), {});
});

test('a damaged link is not an error', () => {
  for (const text of ['', '{', 'null', '[1]']) assert.deepEqual(readNames(text), {}, text);
  assert.equal(cleanName('x'.repeat(100))?.length, 60);
});

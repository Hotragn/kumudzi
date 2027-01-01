import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abroadLink, cleanName, inviteLink, readNames, readPerson } from '../src/links.ts';

const MERCY = `G${'A'.repeat(55)}`;

test('an invitation carries the key and the names behind the #, where no server sees them', () => {
  Object.assign(globalThis, { location: { origin: 'https://kumudzi.example', pathname: '/' } });
  const link = new URL(inviteLink('CFUND', 'ab'.repeat(32), { [MERCY]: 'Mercy Chirwa' }));
  assert.equal(link.pathname + link.search, '/');
  const [fund, , key, names] = link.hash.replace('#/f/', '').split('/').map(decodeURIComponent);
  assert.deepEqual([fund, key, readNames(names!)], ['CFUND', 'ab'.repeat(32), { [MERCY]: 'Mercy Chirwa' }]);
  assert.match(inviteLink('CFUND', undefined, {}), /\/with\/-\//);
});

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

test('the link for a relative carries the details that open a seal, and nothing else counts', () => {
  const person = { name: 'Mercy Chirwa', born: '1975-11-21', salt: 'ab'.repeat(16) };
  const last = new URL(abroadLink('CFUND', MERCY, person)).hash.split('/').at(-1)!;
  assert.deepEqual(readPerson(decodeURIComponent(last)), person);
  for (const text of [undefined, '', 'Mercy Chirwa', '{"name":"Mercy Chirwa"}']) assert.equal(readPerson(text), undefined, text);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lockNames, newNamesKey, newPerson, readNames, sealOf, type Person } from '../src/index.ts';

const people = [newPerson('Ruth Kamanga', '1971-03-14'), newPerson('Grace Kamanga', '1949-05-02')];
const sealed = people.map((person) => ({ seal: sealOf(person) }) as Person);

test('members with the key of a fund can read its names', async () => {
  const key = newNamesKey();
  assert.deepEqual(await readNames(key, { names: await lockNames(key, people), people: sealed }), people);
});

test('nobody else can, and the ledger shows nothing', async () => {
  const names = await lockNames(newNamesKey(), people);
  assert.deepEqual(await readNames(newNamesKey(), { names, people: sealed }), []);
  assert.ok(!Buffer.from(names).toString('latin1').includes('Ruth'));
});

test('a name that does not belong to the book is left out', async () => {
  const key = newNamesKey();
  const names = await lockNames(key, [people[0]!, newPerson('Daniel Moyo', '1986-08-25')]);
  assert.deepEqual(await readNames(key, { names, people: sealed }), [people[0]]);
});

test('a book without names is no problem', async () => {
  assert.deepEqual(await readNames(newNamesKey(), { names: new Uint8Array(), people: sealed }), []);
});

test('twelve people with long names fit', async () => {
  const twelve = Array.from({ length: 12 }, () => newPerson('Nyasha Tendai Chikwanha-Mutasa of Highfield', '1971-03-14'));
  assert.ok((await lockNames(newNamesKey(), twelve)).length < 3000);
});

/** npm run demo: one funeral on Stellar testnet, from founding to payment. */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Asset } from '@stellar/stellar-sdk';
import {
  PRACTICE,
  Society,
  TESTNET,
  UNIT,
  YOUR_MOTHER,
  addressOf,
  balanceOf,
  exchange,
  explorer,
  formatAmount,
  ledgerTime,
  openPractice,
  paperHash,
  pause,
  quote,
  sealOf,
  signerOf,
  yourMother,
  yourself,
  type Note,
} from '../index.ts';

const { values } = parseArgs({ options: { record: { type: 'string' } } });
const started = Date.now();
const transactions: Note[] = [];
const say = (note: Note) => {
  console.log(`  ${note.text}`);
  if (note.hash) {
    transactions.push(note);
    console.log(`    ${explorer('tx', note.hash)}`);
  }
};

console.log('Kumudzi on Stellar testnet. This takes about two minutes.\n\nOpen a practice society');
const practice = await openPractice(TESTNET, say);
const society = new Society(TESTNET, practice.society);
const actor = (id: string) => practice.actors.find((person) => person.id === id)!;
const grace = signerOf(actor('grace'));

console.log('\nGrace joins');
const people = [yourself(), yourMother()];
const joined = await society.join(grace, 2, people.map(sealOf));
say({ text: 'Grace covers herself and her mother, with 2 stamps', hash: joined.hash });

const chikondi = signerOf(actor('chikondi'));
const pound = new Asset(practice.pound.code, practice.pound.issuer);
const dollar = new Asset(practice.dollar.code, practice.dollar.issuer);
const price = PRACTICE.stamp * 3n;
const rate = await quote(TESTNET, pound, dollar, price);
if (!rate) throw new Error('Nobody is changing pounds for dollars');
say({
  text: `Her daughter in London changes ${formatAmount(rate.cost)} pounds into ${formatAmount(price)} dollars`,
  hash: await exchange(TESTNET, chikondi, pound, dollar, price, rate),
});
const gift = await society.buyStamps(chikondi, grace.address, 3);
say({ text: 'and buys 3 stamps for Grace', hash: gift.hash });

console.log(`\n${YOUR_MOTHER.name} dies`);
await pause(Number(PRACTICE.waiting) * 1000);
const reported = await society.report(grace, {
  book: grace.address,
  person: 1,
  died: await ledgerTime(TESTNET),
  director: addressOf(actor('director')),
  director_fee: 15n * UNIT,
  family: addressOf(actor('family')),
  papers: paperHash(new TextEncoder().encode('practice death certificate')),
});
const claim = reported.value;
say({ text: 'Grace reports the death and names the funeral director', hash: reported.hash });
for (const id of ['joseph', 'mercy']) {
  const { hash } = await society.approve(signerOf(actor(id)), claim);
  say({ text: `${actor(id).name} checks the papers and approves`, hash });
}
console.log(`  Members have ${PRACTICE.window} seconds to object`);
await pause(Number(PRACTICE.window) * 1000 + 6000);
const paid = await society.pay(signerOf(actor('isaac')), claim);
say({ text: `${paid.value.members} members gave one stamp each`, hash: paid.hash });

console.log('\nResult');
for (const id of ['director', 'family']) {
  const amount = await balanceOf(TESTNET, dollar, addressOf(actor(id)));
  console.log(`  ${actor(id).name.padEnd(28)} received ${formatAmount(amount)}`);
}
const { until } = await society.book(grace.address);
const { funerals } = await society.totals();
console.log(`  Grace still has ${until - funerals} stamps, worth ${formatAmount(PRACTICE.stamp * BigInt(until - funerals))}`);
console.log(`\nSociety: ${explorer('contract', society.id)}`);
console.log(`Recount it yourself: npm run verify -- ${society.id}`);
console.log(`Done in ${Math.round((Date.now() - started) / 1000)} seconds.`);

if (values.record) {
  writeFileSync(values.record, `${JSON.stringify({ society: society.id, transactions }, null, 2)}\n`);
}

/** npm run demo: the same trial as the web app, from the command line. */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  PRACTICE,
  Society,
  TESTNET,
  addressOf,
  balanceOf,
  explorer,
  formatAmount,
  ledgerTime,
  neighboursMove,
  openPractice,
  paperHash,
  practiceActor,
  practiceDollar,
  signerOf,
  stampsLeft,
  yourself,
  type Note,
} from '../index.ts';

const { values } = parseArgs({ options: { record: { type: 'string' } } });
const started = Date.now();
const seconds = () => Math.round((Date.now() - started) / 1000);
const transactions: Note[] = [];
const say = ({ text, hash }: Note) => {
  console.log(`  ${text}${hash ? `\n    ${explorer('tx', hash)}` : ''}`);
  if (hash) transactions.push({ text, hash });
};

console.log('Kumudzi on Stellar testnet. This takes about a minute.\n\nEight families start a fund');
const practice = await openPractice(TESTNET, say);
const society = new Society(TESTNET, practice.society);
const actor = (id: string) => practiceActor(practice.actors, id);
const you = signerOf(actor('you'));
const opened = seconds();

/** Lets the neighbours act until the next move is yours. */
async function neighbours() {
  for (;;) {
    const totals = await society.totals();
    const [books, claims] = await Promise.all([
      society.roster(totals.books).then((roster) => society.books(roster)),
      society.claims(totals.claims),
    ]);
    const move = neighboursMove(TESTNET, practice, { books, claims });
    if (!move) return claims;
    say(await move.act());
  }
}

/** Checks that the contract turns something down, and says why it did. */
async function refused(attempt: string, action: () => Promise<unknown>) {
  const reason = await action().then(
    () => undefined,
    (error: Error) => error.message.split('\n')[0],
  );
  if (!reason) throw new Error(`The contract allowed this: ${attempt}`);
  console.log(`  ${attempt}\n    Refused: ${reason}`);
}

console.log('\nYou join them');
const joined = await society.join(you, PRACTICE.stamps, [yourself()]);
say({ text: `You put in money for ${PRACTICE.stamps} funerals`, hash: joined.hash });

console.log("\nRuth's mother dies");
await neighbours();
say({ text: 'You looked at the certificate and confirmed it', hash: (await society.approve(you, 0)).hash });
await neighbours();
for (const id of ['home', 'ruth']) {
  const amount = await balanceOf(TESTNET, practiceDollar(TESTNET), addressOf(actor(id)));
  console.log(`  ${actor(id).name.padEnd(22)} received $${formatAmount(amount)}`);
}

console.log('\nYou try to take the money');
const daniel = addressOf(actor('daniel'));
await refused("You ask for Daniel's money", () => society.giveNotice(you, daniel, 0));
const fake = await society.report(you, {
  book: daniel,
  person: 0,
  died: await ledgerTime(TESTNET),
  director: you.address,
  director_fee: 0n,
  family: you.address,
  papers: paperHash(new Uint8Array()),
});
say({ text: 'You report that Daniel has died, and ask for the money to come to you', hash: fake.hash });
await refused('You confirm it yourself', () => society.approve(you, fake.value));
const claims = await neighbours();
if (claims.get(fake.value)?.stage.tag !== 'Stopped') throw new Error('The false report was not stopped');
console.log('  That closes the false report at once');

const [book, totals] = await Promise.all([society.book(you.address), society.totals()]);
const left = PRACTICE.stamp * BigInt(stampsLeft(book, totals));
const asked = await society.giveNotice(you, you.address, 0);
say({ text: `You ask for your own $${formatAmount(left)} back`, hash: asked.hash });
await refused('You want it before the next funeral', () => society.collect(you, you.address));
console.log('  It comes back in a minute here, and after about 30 days in a real fund. Until then it still counts.\n');
console.log(`The fund: ${explorer('contract', society.id)}`);
console.log(`Check its money yourself: npm run verify -- ${society.id}`);
console.log(`Opened in ${opened} seconds, done in ${seconds()}.`);

if (values.record) {
  writeFileSync(values.record, `${JSON.stringify({ society: society.id, transactions }, null, 2)}\n`);
}

/**
 * npm run thousand [members]: one funeral in a society of 1,000 members.
 *
 * Creates the accounts, lets every one of them join with its own signed
 * transaction, then pays one funeral and reports what the network charged.
 * Stamps cost one testnet lumen here, so no other asset is needed.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Asset, BASE_FEE, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  RoomyServer,
  Society,
  TESTNET,
  UNIT,
  balanceOf,
  explorer,
  formatAmount,
  fund,
  keySigner,
  ledgerTime,
  newPerson,
  paperHash,
  pause,
  sealOf,
  submitOrFail,
} from '../index.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { record: { type: 'string' } },
});
const size = Number(positionals[0] ?? 1000);
const started = Date.now();
const seconds = () => Math.round((Date.now() - started) / 1000);
const server = new RoomyServer(TESTNET.rpcUrl);

const bank = Keypair.random();
await fund(TESTNET, bank.publicKey());
const members = Array.from({ length: size }, () => Keypair.random());
const [director, family] = [Keypair.random(), Keypair.random()];
const accounts = [...members, director, family];
/** Officers pay about 0.04 lumens of ledger rent for each person they admit. */
const lumensFor = (key: Keypair) => (members.slice(0, 3).includes(key) ? '100' : '5');
for (let i = 0; i < accounts.length; i += 100) {
  const builder = new TransactionBuilder(await server.getAccount(bank.publicKey()), {
    fee: String(Number(BASE_FEE) * 100),
    networkPassphrase: TESTNET.passphrase,
  }).setTimeout(120);
  for (const key of accounts.slice(i, i + 100)) {
    builder.addOperation(Operation.createAccount({ destination: key.publicKey(), startingBalance: lumensFor(key) }));
  }
  const tx = builder.build();
  tx.sign(bank);
  await submitOrFail(server, tx);
}
console.log(`${size} member accounts created after ${seconds()} s`);

const officers = members.slice(0, 3);
const { value: society, hash: founded } = await Society.found(
  TESTNET,
  keySigner(bank),
  {
    name: `Society of ${size}`,
    token: Asset.native().contractId(TESTNET.passphrase),
    stamp: UNIT,
    waiting: 0n,
    window: 0n,
    approvals: 2,
    objections: 3,
  },
  officers.map((key) => key.publicKey()),
);
console.log(`Founded ${explorer('contract', society.id)}`);

for (let i = 0; i < members.length; i += 100) {
  const batch = members.slice(i, i + 100).map((key) => key.publicKey());
  await Promise.all(officers.slice(0, 2).map((officer) => society.admit(keySigner(officer), batch)));
}
console.log(`Officers admitted everyone after ${seconds()} s`);

const queue = [...members];
let joined = 0;
async function joinNext(): Promise<void> {
  for (let key = queue.pop(); key; key = queue.pop()) {
    for (let attempt = 1; ; attempt++) {
      try {
        await society.join(keySigner(key), 2, [sealOf(newPerson(`Member ${key.publicKey()}`, '1980-01-01'))]);
        break;
      } catch (error) {
        // The answer may have been lost after the transaction went through.
        if (/already has a book/.test(String(error))) break;
        if (attempt === 6) throw error;
        await pause(2000 * attempt);
      }
    }
    joined++;
    if (joined % 100 === 0) console.log(`${joined} joined after ${seconds()} s`);
  }
}
await Promise.all(Array.from({ length: 40 }, joinNext));

const [first, second] = officers.map(keySigner) as [ReturnType<typeof keySigner>, ReturnType<typeof keySigner>];
const deceased = members[size - 1]!.publicKey();
const { value: claim } = await society.report(first, {
  book: deceased,
  person: 0,
  died: await ledgerTime(TESTNET),
  director: director.publicKey(),
  director_fee: (UNIT * BigInt(size) * 3n) / 5n,
  family: family.publicKey(),
  papers: paperHash(new TextEncoder().encode('practice death certificate')),
});
await society.approve(first, claim);
await society.approve(second, claim);
const { value: payout, hash } = await society.pay(second, claim);

const result = await server.getTransaction(hash);
if (result.status !== 'SUCCESS') throw new Error('The payment is missing');
const fee = formatAmount(BigInt(result.resultXdr.feeCharged));
const [toDirector, toFamily] = await Promise.all(
  [director, family].map((key) => balanceOf(TESTNET, Asset.native(), key.publicKey())),
);
console.log(`\n${payout.members} members gave one stamp each, in one transaction`);
console.log(`  ${explorer('tx', hash)}`);
console.log(`  funeral director ${formatAmount(toDirector!)} XLM, family ${formatAmount(toFamily!)} XLM (5 XLM each to begin with)`);
console.log(`  network fee ${fee} XLM`);
console.log(`Recount all ${size} books: npm run verify -- ${society.id}`);
console.log(`Done in ${seconds()} seconds.`);

if (values.record) {
  const record = { society: society.id, members: payout.members, fee, founded, funeral: hash };
  writeFileSync(values.record, `${JSON.stringify(record, null, 2)}\n`);
}

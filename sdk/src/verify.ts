/**
 * Recounts a society from the ledger, book by book. It uses nothing that an
 * officer says and sends no transactions.
 */
import { bytesToHex } from '@noble/hashes/utils.js';
import { xdr } from '@stellar/stellar-sdk';
import { Server } from '@stellar/stellar-sdk/rpc';
import { formatAmount } from './amount.ts';
import { assetOf, balanceOf } from './dollars.ts';
import type { Network } from './network.ts';
import { Society, stampsLeft, type Payout } from './society.ts';

export interface Check {
  claim: string;
  ok: boolean;
  detail: string;
}

/** `code` is the expected Wasm hash, in hex. */
export async function verifySociety(network: Network, id: string, code: string): Promise<Check[]> {
  const society = new Society(network, id);
  const [running, rules, totals] = await Promise.all([codeHash(network, id), society.rules(), society.totals()]);
  const [roster, claims, asset] = await Promise.all([
    society.roster(totals.books),
    society.claims(totals.claims),
    assetOf(network, rules.token),
  ]);
  const [books, held] = await Promise.all([society.books(roster), balanceOf(network, asset, id)]);
  const left = [...books.values()].map((book) => stampsLeft(book, totals));
  const stamps = left.reduce((sum, count) => sum + count, 0);
  const active = left.filter((count) => count > 0).length;

  const payouts: Payout[] = [];
  let approved = true;
  let buried = true;
  for (const { stage, approvals, objections, report } of claims) {
    if (stage.tag !== 'Paid') continue;
    payouts.push(stage.values[0]);
    approved &&= new Set(approvals).size >= rules.approvals && objections.length < rules.objections;
    buried &&= books.get(report.book)?.people[report.person]?.buried === true;
  }
  const inFull = payouts.every(
    ({ members, director, family }) => director.amount + family.amount === rules.stamp * BigInt(members),
  );
  const waiting = payouts
    .flatMap(({ director, family }) => [director, family])
    .reduce((sum, due) => sum + (due.sent ? 0n : due.amount), 0n);
  const owed = rules.stamp * BigInt(stamps);

  return [
    { claim: 'The society runs the code in this repository', ok: running === code, detail: running },
    {
      claim: 'Every book on the roster can be read',
      ok: books.size === totals.books,
      detail: `${books.size} of ${totals.books}`,
    },
    {
      claim: 'The stamps in the books match the society total',
      ok: BigInt(stamps) === totals.stamps && active === totals.active,
      detail: `${stamps} stamps in ${active} live books`,
    },
    {
      claim: 'The society holds the money for every unused stamp',
      ok: held === owed + waiting && waiting === totals.unsent,
      detail: `holds ${formatAmount(held)}, owes ${formatAmount(owed + waiting)}`,
    },
    {
      claim: 'Every funeral is on record once',
      ok: payouts.length === totals.funerals && buried,
      detail: `${totals.funerals} paid`,
    },
    {
      claim: 'Every funeral had enough approvals and was not stopped',
      ok: approved,
      detail: `${rules.approvals} approvals needed`,
    },
    {
      claim: 'Every funeral paid out one stamp per live book',
      ok: inFull,
      detail: payouts.map(({ members }) => `${members} x ${formatAmount(rules.stamp)}`).join(', ') || 'none yet',
    },
  ];
}

/** The hash of the Wasm a contract runs. */
export async function codeHash(network: Network, contract: string): Promise<string> {
  const entry = await new Server(network.rpcUrl).getContractData(
    contract,
    xdr.ScVal.scvLedgerKeyContractInstance(),
  );
  if (entry.val.type !== 'contractData' || entry.val.value.val.type !== 'scvContractInstance') {
    throw new Error(`${contract} is not a contract`);
  }
  const { executable } = entry.val.value.val.value;
  return executable.type === 'contractExecutableWasm'
    ? bytesToHex(executable.value.toBytes?.() ?? executable.value)
    : executable.type;
}

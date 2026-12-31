/**
 * Recounts a society from the ledger, book by book. It uses nothing that an
 * officer says and sends no transactions.
 */
import type { Asset } from '@stellar/stellar-sdk';
import { formatAmount } from './amount.ts';
import { codeHash } from './code.ts';
import { assetOf, balanceOf } from './dollars.ts';
import type { Network } from './network.ts';
import { Society, stampsLeft, type Payout } from './society.ts';

export interface Check {
  claim: string;
  ok: boolean;
  detail: string;
}

export interface Recount {
  checks: Check[];
  held: bigint;
  /** Every unused gift, and every payment that has not arrived yet. */
  owed: bigint;
  asset: Asset;
}

/** `code` is the expected Wasm hash, in hex. */
export async function verifySociety(network: Network, id: string, code: string): Promise<Recount> {
  const society = new Society(network, id);
  for (;;) {
    const before = await society.totals();
    const recount = await addUp(network, society, code);
    // If money moved in the meantime, the figures come from two different moments.
    if (Object.values(before).join() === Object.values(await society.totals()).join()) return recount;
  }
}

async function addUp(network: Network, society: Society, code: string): Promise<Recount> {
  const { id } = society;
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
  for (const { stage, approvals, objections, report } of claims.values()) {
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
  const owed = rules.stamp * BigInt(stamps) + waiting;

  const checks = [
    {
      claim: "Every family's share can be read",
      ok: books.size === totals.books,
      detail: `${books.size} of ${totals.books} families`,
    },
    {
      claim: 'The shares add up to the total the fund reports',
      ok: BigInt(stamps) === totals.stamps && active === totals.active,
      detail: `${active} families still have money in the fund`,
    },
    {
      claim: 'The fund really holds that money',
      // Anyone can send money to a contract, so it may hold more than it owes.
      ok: held >= owed && waiting === totals.unsent,
      detail: `holds ${formatAmount(held)}, owes ${formatAmount(owed)}`,
    },
    {
      claim: 'Every funeral was paid once',
      ok: payouts.length === totals.funerals && buried,
      detail: `${totals.funerals} paid`,
    },
    {
      claim: 'Every payment was confirmed by enough people',
      ok: approved,
      detail: `${rules.approvals} people have to confirm`,
    },
    {
      claim: 'Every payment was one equal gift per family',
      ok: inFull,
      detail: payouts.map(({ members }) => `${members} x ${formatAmount(rules.stamp)}`).join(', ') || 'none yet',
    },
    { claim: 'The fund runs the published Kumudzi code', ok: running === code, detail: running },
  ];
  return { checks, held, owed, asset };
}

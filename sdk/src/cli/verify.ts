/** npm run verify [society ...]: recounts societies from the ledger. Sends nothing. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TESTNET, explorer, verifySociety } from '../index.ts';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const recorded = ['demo', 'passkeys', 'thousand'].map(
  (name) => (JSON.parse(read(`deployments/${name}.json`).toString()) as { society: string }).society,
);
const code = createHash('sha256').update(read('wasm/kumudzi.wasm')).digest('hex');

const given = process.argv.slice(2);
let failed = 0;
for (const society of given.length ? given : recorded) {
  console.log(`\n${explorer('contract', society)}`);
  for (const { claim, ok, detail } of (await verifySociety(TESTNET, society, code)).checks) {
    console.log(`${ok ? 'pass' : 'FAIL'}  ${claim} (${detail})`);
    if (!ok) failed++;
  }
}
console.log(failed ? `\n${failed} checks failed` : '\nEverything adds up');
process.exitCode = failed ? 1 : 0;

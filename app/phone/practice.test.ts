/** One visitor on one phone, from the front page to the last word of the practice fund. Runs on Stellar testnet. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { openSite } from './phone.ts';

let site: Awaited<ReturnType<typeof openSite>>;
before(async () => void (site = await openSite()));
after(() => site?.close());

describe('the practice fund', { concurrency: true }, () => {
  for (const width of [390, 320]) {
    test(`a visitor helps Ruth and cannot take the money, ${width} pixels wide`, async () => {
      const visitor = await site.phone(`practice-${width}`, { width });
      await visitor.open();
      await visitor.sees('Cover each other’s funerals.');
      await visitor.press('Try a practice fund');
      await visitor.press(/^Put in \$100/);
      await visitor.sees('You’re in.');
      await visitor.press('Continue');
      await visitor.press('Look at the certificate');
      await visitor.sees('Can you confirm this?');
      await visitor.press('Yes, I confirm it');
      await visitor.sees(/has the money/);
      await visitor.sees('$200');
      await visitor.press('Done');

      await visitor.press('Try to take it');
      await visitor.press('Take it');
      await visitor.sees('Only the person whose money it is can take it out.');
      await visitor.press('Say that he died');
      await visitor.sees('You cannot confirm a request that pays you');
      await visitor.sees('I am alive.');
      await visitor.press('Take it and go');
      await visitor.sees('You could not take it');
      await visitor.press('Back to the fund');
      await visitor.sees('That is how Kumudzi works.');

      // Their own money does come back.
      await visitor.press('Collect $75');
      await visitor.sees('$0');
      await visitor.press('Check the money yourself');
      await visitor.press('Add it up');
      await visitor.sees('It adds up');
      assert.deepEqual(visitor.errors, []);
    });
  }
});

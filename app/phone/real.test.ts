/**
 * Four people start a fund of their own, each on their own phone with a
 * passkey. One loses the phone, and another asks for money back at the wrong
 * moment. A funeral home is paid, and a cousin abroad pays in. Runs on Stellar testnet and takes about five minutes, because the
 * fund really waits.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openSite, type Phone } from './phone.ts';

let site: Awaited<ReturnType<typeof openSite>>;
before(async () => void (site = await openSite()));
after(() => site?.close());

test('a family is paid after a death, whoever leaves or loses a phone', async () => {
  const passkeys = true;
  const [thoko, mayamiko, chikondi, zione] = await Promise.all(['thoko', 'mayamiko', 'chikondi', 'zione'].map((name) => site.phone(name, { passkeys }))) as [Phone, Phone, Phone, Phone];

  // Thoko starts the fund and asks two people to confirm deaths with her.
  await thoko.open(`${thoko.url}#/new`);
  await thoko.write('What is it called?', 'Chilomoni Church');
  await thoko.choose('$10');
  await thoko.press('Continue');
  await thoko.write('Your name', 'Thoko Banda');
  for (const [phone, name] of [[mayamiko, 'Mayamiko Phiri'], [chikondi, 'Chikondi Zulu']] as const) {
    await phone.open(await thoko.shares('Send the link'));
    await phone.sees('Thoko asks for your help');
    await phone.write('Your name', name);
    await phone.press('Continue');
    await thoko.open(await phone.shares(/^Say yes/));
    await thoko.sees(name);
  }
  await thoko.press('Continue');
  await thoko.sees('Agree on this first.');
  await thoko.choose('Change the waiting times');
  await thoko.choose('At once');
  await thoko.choose('1 minute');
  await thoko.sees('It comes back 2 minutes after you ask');
  await thoko.press('Start the fund');

  // She pays in, and covers her mother.
  await thoko.press('Put your money in');
  await thoko.write('Born', '1985-04-12');
  await thoko.press('Cover someone else in your family');
  await thoko.write('Family member', 'Agnes Banda');
  await thoko.write('Born', '1950-09-30', 1);
  await thoko.press(/^Put in \$40/);
  await thoko.sees('Now bring the others in');
  const invitation = await thoko.shares('Invite a family');

  // The two who confirm may join at once. Their phones read Thoko's name from the ledger.
  await Promise.all(
    ([[mayamiko, '1979-01-20'], [chikondi, '1991-07-07']] as const).map(async ([phone, born]) => {
      await phone.open(invitation);
      await phone.sees('Thoko');
      await phone.press('Put your money in');
      await phone.write('Born', born);
      await phone.press(/^Put in \$40/);
      await phone.sees(/^Your money$/);
    }),
  );

  // Zione has to be let in by two of them.
  await zione.open(invitation);
  await zione.press('Join this fund');
  await zione.write('Your name', 'Zione Mbewe');
  await zione.press('Continue');
  const request = await zione.shares('Send the link');
  for (const phone of [mayamiko, chikondi]) {
    await phone.open(request);
    await phone.press('Let Zione in');
    await phone.sees('You let Zione in');
  }
  await zione.press('Close');
  await zione.press('Put your money in');
  await zione.write('Born', '1988-11-02');
  await zione.press(/^Put in \$40/);
  await zione.sees(/^Your money$/);

  // Thoko's mother dies. The funeral home says where it can be paid.
  const home = await site.phone('funeral-home', { passkeys });
  await thoko.open(invitation);
  await thoko.press('Someone in my family has died');
  await thoko.choose('Pay a funeral home directly');
  await home.open(await thoko.shares('Ask the funeral home'));
  await home.sees('Chilomoni Church can pay you directly');
  await home.write('Name of your funeral home', 'Lakeview Funeral Home');
  await home.press('Continue');
  await thoko.open(await home.shares('Send the family your account'));
  await thoko.sees('sent you its account');
  await thoko.write('What they are owed', '25');
  await thoko.page.getByLabel('Who has died').selectOption({ label: 'Agnes Banda' });
  await thoko.page.getByLabel(/^Photo or file/).setInputFiles({ name: 'certificate.txt', mimeType: 'text/plain', buffer: Buffer.from('An example certificate') });
  await thoko.press('Tell the fund');
  await thoko.sees('The fund has your request');
  // Zione hears it, and asks for all of her money back.
  await zione.press('Take out');
  await zione.press('Ask for $40 back');
  await zione.sees('$40 is coming back to you');
  await zione.press('Done');

  // The others confirm it. They can read whose death it is, though nobody sent them the name.
  for (const phone of [mayamiko, chikondi]) {
    await phone.open(invitation);
    await phone.press('Look at the request');
    await phone.sees('Agnes Banda, born 30 September 1950');
    await phone.press('Yes, I confirm it');
    await phone.page.getByRole('dialog').waitFor({ state: 'detached' });
  }

  // Thoko's phone is gone. Her passkey comes back with her account, and opens the same place in the fund.
  const second = await site.phone('thoko-new-phone', { passkeys });
  await second.takePasskeysFrom(thoko);
  await second.open(invitation);
  await second.press('Join this fund');
  await second.press('I already have an account');
  await second.sees(/^Your money$/);

  // After the time to object, all four gave, Zione too.
  await second.press('Send the money');
  await second.press('Send the money');
  await second.sees('Your family has the money');
  await second.sees('$10 from each of 4 families');
  await second.sees('$25');
  await second.press('Done');

  // What Zione did not use comes back once nobody can be cheated by it.
  await zione.sees('Thoko’s family has the money');
  await zione.press('Done');
  await zione.press('Collect $30');
  await zione.sees('$0');

  // Thoko's cousin lives in London. They pay in pounds from a link, and have no account.
  const cousin = await site.phone('cousin');
  await cousin.open(await second.shares('Ask a relative abroad to pay'));
  await cousin.sees('Keep Thoko’s family covered');
  await cousin.press('Send £30');
  await cousin.sees('Thoko’s family is covered for 7 funerals');
  await second.sees('$70');

  // Everything above can be looked up on the ledger.
  console.log(`The fund: https://stellar.expert/explorer/testnet/contract/${new URL(invitation).hash.split('/')[2]}`);
  for (const phone of [thoko, second, mayamiko, chikondi, zione, home, cousin]) assert.deepEqual(phone.errors, [], phone.name);
});

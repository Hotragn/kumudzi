# Kumudzi

**Cover each other's funerals.** Start a fund with your family, church or neighbours. Everyone puts in a little. When someone dies, their family is paid, and no one person holds the money.

![A fund of eight families on a phone, a request with a death certificate, and the payment to the funeral home and the family](docs/cover.png)

**Try it:** https://kumudzi.multicom-target.workers.dev/ and press **Try a practice fund**. It takes about two minutes on a phone or a laptop, with play money and no sign-up.

You are one of eight families on a street. You put in $100. A neighbour's mother dies, you look at the certificate and answer, and $200 goes to the funeral home and the family. Then you can try three ways to take the rest for yourself: a neighbour's share, a lie about a neighbour's death, and your own money before the next funeral. The neighbours act from accounts of their own, and every payment and answer is a real transaction on Stellar's test network. The contract itself refuses the thefts. Most of them fail before they are sent, so they leave no transaction.

## Screenshots

**The practice fund on a laptop, when Ruth asks for help**

![The practice fund on a laptop, when Ruth asks for help](docs/fund.png)

**The payment to the funeral home and the family**

![The payment to the funeral home and the family](docs/paid.png)

**What happens when you try to take the money**

![What happens when you try to take the money](docs/refused.png)

**What a relative abroad sees when they open a family's link**

![What a relative abroad sees when they open a family's link](docs/abroad.png)

## Who it is for

Groups that already do this by hand. They are often called burial societies.

In Dunoon, Cape Town, about 1,000 people from Malawi each give R50 when one of them dies, and the family gets a lump sum for a local burial or to send the body home. Who has paid is tracked in a PDF that goes round on WhatsApp. In one year the association stayed away from about 15 funerals because the member was behind on payments ([GroundUp, 2020](https://groundup.org.za/article/funeral-collectives-help-malawians-repatriate-dead)).

In many groups one person ends up holding the money. In Saint Vincent, the president of a burial society with more than 1,700 members went to prison after he pleaded guilty to stealing more than EC$82,000 ([iWitness News, 2017](https://www.iwnsvg.com/2017/08/09/retirees-account-shows-impact-of-burial-society-heads-crime-video/)).

Kumudzi keeps the custom, one equal gift from each family for each funeral, and removes the person who holds the cash. Families pay in before anybody dies, so nobody has to go round collecting afterwards. That is a change: Dunoon collects after each death. In return the fund shows who is running low while there is still time, and anybody can pay in for them, also a relative abroad who is not in the fund.

The name is from a Chichewa phrase in the GroundUp article, "Ayenera akagone kumudzi": he has to go and rest at home.

## Run it yourself

You need Node.js 22.12 or newer. There are no environment variables, keys or wallets to set up, and you do not need Rust.

```bash
git clone https://github.com/Hotragn/kumudzi kumudzi && cd kumudzi
npm install && npm start
```

Open http://localhost:5173. If you prefer the terminal, `npm run demo` plays the same story in about a minute and prints a link to every transaction.

## Check it yourself

| Question | Where to look |
|---|---|
| Does it run? | The [live page](https://kumudzi.multicom-target.workers.dev/), about two minutes, no wallet. Or `npm install && npm start` |
| Does the contract really refuse a theft? | Press the three thefts at the end of the practice fund, or run `npm run demo` |
| Is the money there? | `npm run verify` adds up every share from the ledger. It needs no account |
| Does it work at the size of a real group? | [One payment from 1,000 members](https://stellar.expert/explorer/testnet/tx/809ceab5cc05228a6b4ce222072fddaaf4eb1e9cd101799dc2e558e0e233fcc2) |
| Do passkeys sign on the ledger? | [A fund of four passkey accounts](https://stellar.expert/explorer/testnet/contract/CAPLFZHLIUSB66HM5FBO332AIXYHDDIUSCOAK4FBGYNIIZ6NU4KBONI6), made by our phone test ([all steps](deployments/passkeys.json)). In it somebody asks for their money back after a death is reported, and [still gives to the funeral](https://stellar.expert/explorer/testnet/tx/b5f9a2f6319ddeab8950d45db23299ed7e7ae4f45941054651c37726bd6b79b1) |
| Is it tested? | `cargo test` (66 tests) and `npm test` (43). We also broke the contract on purpose in 241 small ways. The tests noticed 240, and [the last one changes nothing](#tests) |
| What is missing? | [What is live and what is not](#what-is-live-and-what-is-not) |

**Real:** the contract, every account, signature and payment, on testnet. **Played:** the neighbours in the practice fund, by the page. **Not built:** cash in and out.

## One real result

I ran a funeral in a fund of **1,000 members** on testnet, the size of Dunoon. The members were test accounts created by a script, and each gift was 1 testnet lumen. Each one joined with a transaction signed by its own key. One transaction then took one gift from every member and paid both recipients.

| | |
|---|---|
| Members who gave | 1,000 |
| Network fee for the payment | 0.2233539 XLM |
| Fee for the same payment with [20 members](https://stellar.expert/explorer/testnet/tx/51972e67bc8303ad66c0db190ad0c398adbb1b2bed2a8da4c3ba1544d0e985d3) | 0.2233539 XLM |
| Payment | [`809ceab5cc05...`](https://stellar.expert/explorer/testnet/tx/809ceab5cc05228a6b4ce222072fddaaf4eb1e9cd101799dc2e558e0e233fcc2) |
| Fund | [`CAUML72W7F2INMWT6M4UPIIAEOAOBPHFOUQQI2YRFZPRV2NBTNNEFJD7`](https://stellar.expert/explorer/testnet/contract/CAUML72W7F2INMWT6M4UPIIAEOAOBPHFOUQQI2YRFZPRV2NBTNNEFJD7) |

[Open this fund in the app](https://kumudzi.multicom-target.workers.dev/#/f/CAUML72W7F2INMWT6M4UPIIAEOAOBPHFOUQQI2YRFZPRV2NBTNNEFJD7). `npm run verify` reads all 1,000 shares from the ledger and checks that the money matches. `npm run thousand` repeats the whole test. The recorded run took six and a half minutes.

I made both payments within a few minutes of each other, because the network changes its rates.

## What is new here

Savings circles, group wallets and escrows on Stellar move money when a date comes or when people vote. A funeral fund has a harder question to settle: is it true that somebody died, and who may say so? So most of this contract is about that. Two people confirm, members have time to object, whoever holds the share can say "I am alive", and money that leaves after bad news still gives. It is also cover that lasts from one funeral to the next, not a collection for one of them.

## How it works

1. **A fund has fixed rules.** Starting one creates its own contract. What each family gives, the waiting time for new people and the number of people who have to confirm can never change, not even by whoever started it. The people who confirm can replace one of themselves, if enough of them agree.
2. **Families put money in.** It is enough for a certain number of funerals. What is not used stays theirs. They can ask for it back on any day and nobody has to agree, but it returns only after a notice period, about 30 days in a real fund. Until then it still gives. Nobody can rush to take money out when they hear that somebody has died. A new family is covered after a waiting time.
3. **A death is reported.** The request names the person and the family's account. The family can also name a funeral home and what it is owed. The home answers a link with its account, so nobody types an account code.
4. **Two people confirm it.** The group chooses who can confirm when it starts, three people or more, and the contract lets a group ask for more than two. The contract does not let anybody confirm a request from their own share or one that pays their account. It compares accounts, so it cannot know who is a cousin of whom, or whether one person holds two of them. Before a family puts money in, the app shows who confirms. New families are let in the same way.
5. **Members can object.** After the confirmations there is time for families with money in the fund, once their waiting time is over, to say that something is wrong. Enough objections close the request: two, or one member in ten in a larger fund. Whoever holds the share it is about can close it alone. So nobody with a share of their own can be declared dead while they are there to say no. The app does not send notifications. It has a button to tell the group. A request that is confirmed before somebody's notice ends holds their money until there was time to pay. The family can ask again, and then everybody sees it and can object again. The practice fund skips this wait and says so.
6. **The money goes out.** Anybody can send the payment, and it can only go to the accounts in the request. The funeral home is paid first and the family receives the rest.

The fund never promises more than it holds, because a payment is one gift from each family that still has money in. If the person who died held the family's share, what is left of it passes to the family.

**A funeral costs the same for ten members as for a thousand.** The contract does not visit each member. Each share stores the number of the last funeral its money reaches, and the fund counts how many shares end at each number. Paying funeral 7 adds one to a counter and takes away the shares that ended at 7. The code is in [`books.rs`](contract/src/books.rs) and [`claims.rs`](contract/src/claims.rs).

The contract and the SDK use the words of a paper burial society: a *society* is a fund, a *book* is a family's share, a *stamp* is one gift, an *officer* is a person who confirms, and a *claim* is a request.

## How Stellar is used

| Feature | Why a funeral fund needs it | Where |
|---|---|---|
| Soroban contract, one per fund | The contract takes the place of the treasurer, and each group's money is separate | [`contract/src`](contract/src/lib.rs) |
| Contract authorization | Only the owner of a share can take its money out, whoever sends the transaction | [`lib.rs`](contract/src/lib.rs) |
| Smart accounts with passkeys | Families do not have a wallet or a seed phrase. A fingerprint, a face or a screen lock signs. The account is OpenZeppelin's smart account contract, checked on the ledger with secp256r1 | [`accounts/`](accounts/src/lib.rs), [`passkey.ts`](sdk/src/passkey.ts) |
| Stellar Asset Contract | A fund can use any Stellar asset. The app uses a practice dollar, and the 1,000 member test used lumens | [`books.rs`](contract/src/books.rs) |
| `try_transfer` for each payment | If one account cannot receive its part, the other is still paid and the first can be tried again | [`claims.rs`](contract/src/claims.rs) |
| Path payments on the Stellar exchange | A relative abroad opens a link from any family in a fund and pays in pounds, without an account. The page checks the name in the link against the seal on the ledger. One transaction changes the pounds into dollars, and a second one pays them into that family's share. The rate is our own standing offer, £0.75 for $1 | [`relative.ts`](sdk/src/relative.ts) |
| Contract events | The list of what happened in a fund comes from the network, with a link to each transaction | [`activity.ts`](sdk/src/activity.ts) |
| Ledger entries read over RPC | Anybody can add up every share from a browser, without a server of ours. The app also refuses a fund whose code is not the published contract | [`verify.ts`](sdk/src/verify.ts) |
| Low fees | A gift of a few dollars has to be worth sending | [table above](#one-real-result) |

Three of these arrived on Stellar in 2026: OpenZeppelin's smart account contracts (v0.8.0), the sign-in for smart accounts from Protocol 27 in which a signature names the account it is for (`sorobanCredentialsAddressV2`), and the current SDKs for Protocol 30.

There is no backend. The page talks to Stellar and to nothing else.

## People's names stay private

These groups are often formed by migrants, and a public list of who they are and who has died could put people at risk. So the ledger never holds a readable name of a person. The fund's name, the amounts, the dates and the account addresses are public, and the app says so when you name a fund. For each person it stores two things:

- **A seal**: a SHA-256 hash of a random salt, the name and the birth date. It cannot be changed later, so nobody can swap in another person after a death.
- **The same details, encrypted** with a key that belongs to the fund (AES-256-GCM). The key is made on the founder's device and travels inside the invitation, after the `#`, which browsers do not send to servers. Everybody who was invited can read who is in the fund, also on a new phone, and nobody else can.

The app only believes a name if it matches the seal. Whoever gets hold of an invitation can read the names, and the key cannot be changed later. The link for a relative abroad has no key. It holds the name, birth date and salt of one person, so that the page can check them. See [`people.ts`](sdk/src/people.ts) and [`names.ts`](sdk/src/names.ts).

## A lost phone is not a lost share

On a phone or computer with a fingerprint reader, face unlock or screen lock, the app makes a passkey and opens a smart account that only this passkey can use. There is no server of ours in this. The account's address is calculated from the passkey's public key, and [a small contract](accounts/src/lib.rs) puts OpenZeppelin's account code there.

On a new phone, "I already have an account" asks for one signature. The public key can be calculated from a signature, the address from the public key, and the ledger says whether that account exists. This works if the phone's owner keeps passkeys in their Google or Apple account, or another password manager.

## What is live and what is not

Live on testnet, and used by the commands above:

- The contract, the web app, the practice fund, starting a fund, inviting people by link, passkey accounts, paying in from abroad, reporting, paying a funeral home, confirming, objecting, paying, asking for money back, replacing somebody who confirms, and checking the money.
- The practice dollars and pounds are ours. The account that issued them gave up its only key, so nobody can change them now, including us ([transaction](https://stellar.expert/explorer/testnet/tx/b2b102ba869ec1106663f04fb1fdb47b93192437ac7cd8ff30c415ceea7f0a67)). `npm run mint` makes new ones after a testnet reset.

Not done, or not proven:

- **Testnet only.** The contracts have tests but have had no outside audit. OpenZeppelin's contracts for the passkey accounts had [an audit](https://www.openzeppelin.com/news/stellar-contracts-rc-v0.7.0-audit), but of an earlier version than the one used here. Do not use it with real money.
- **The neighbours in the practice fund are played by the page.** Each has a real account with its own key, but no person is behind it.
- **Two dishonest people who confirm, or one person with two of those accounts, can approve a lie about somebody who cannot answer.** They can also vote out the others. Each request pays for one funeral at most, a person can be paid for only once, the family it is about can stop it alone, and other members can object while there is time.
- **A death that is reported late, or paid late, can still find somebody gone.** The notice period protects a funeral if it is reported and confirmed before the notice of a leaving family ends. The money then waits for twice the time to object, which is four days in a real fund. If nobody has sent the payment by then, the family can leave and the payment is smaller.
- **A family may keep only one gift in the fund and refill it after each funeral.** If it asked for the rest back long ago, it can take that out at any moment. It is covered like the others, but if two deaths come close together, the second payment is smaller.
- **Small groups can be blocked.** In a fund of up to 20 families, two members who object can stop any request. The family can ask again, but nobody can overrule the two.
- **A confirmed request does not expire.** If nobody sends the payment for months, families that joined in between give to it too.
- **No cash in or out.** A real group needs a local partner to turn cash into digital money. We tried Stellar's public test anchor for this. Signing in and asking for a deposit worked, but the anchor could not send the money, because its own account was out of lumens (`txINSUFFICIENT_BALANCE`). So the app has no button for it.
- **Nobody from a real burial society has used it yet.** The need comes from published reports, not from my own interviews.
- **Varial wallet (formerly Freighter).** The app has a button for it, but I have only tested the accounts it creates in the browser. The choice has to be made again after a reload.
- **The same person covered by two families.** The ledger holds seals, not names, so the contract cannot tell. The app warns the people who confirm if it can read the same name and birth date twice.
- **Passkeys belong to one web address.** If the app moves to another domain, its passkeys do not come along. I tested them with the virtual authenticator of Chromium, not on every phone.
- **Devices without passkeys keep a key in the browser.** It is stored unencrypted and is gone if the browser is cleared.
- **Quiet shares.** The network archives a share that nobody has touched for about 175 days. The money stays in the contract, and the next transaction that uses the share should restore it. I have not tested that, and until then the app cannot show it.
- **Joining has a cost.** In the recorded practice fund, joining cost each family 0.38 to 0.56 test lumens, mostly rent for keeping the share on the ledger. The app does not cover these fees for members. On testnet they come from the free faucet, also for a phone that finds its account again. On the main network a member or the group would have to pay them.
- **Local law.** Many countries regulate funeral cover. A real group must check its own rules first.

## Deployment

| | |
|---|---|
| Contract code | `b2628a3b0ab9b8b39d05a41e18a41c44d72879081f7ce1700ecc77aa12d95819` |
| Opens passkey accounts | [`CA7TRMH44SO7UNU42EHELS4OJSKESMUO2MXGMNRUOOWFKYWDY3DC7KVK`](https://stellar.expert/explorer/testnet/contract/CA7TRMH44SO7UNU42EHELS4OJSKESMUO2MXGMNRUOOWFKYWDY3DC7KVK) |
| Practice fund | [`CAMSG22WBSUPQ6CDE5BQDG2S3OECSTDUCW4PWJLV5SAM2NAKV7HS26WY`](https://stellar.expert/explorer/testnet/contract/CAMSG22WBSUPQ6CDE5BQDG2S3OECSTDUCW4PWJLV5SAM2NAKV7HS26WY) |
| Its funeral payment | [`d6921c6f7758...`](https://stellar.expert/explorer/testnet/tx/d6921c6f775838bca61d16de1db5d8be368b7aa0d61ee3e82d41a01f4eb46c0f) |
| Isaac's 75 pounds become 100 dollars | [`5082c1839d69...`](https://stellar.expert/explorer/testnet/tx/5082c1839d690e8316e87f28068686d1585af9e8ff121002be818465c2752e5a) |

Every transaction of the practice fund is listed in [`deployments/demo.json`](deployments/demo.json).

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the web app |
| `npm run demo` | The practice story in the terminal, including the three refused thefts |
| `npm run verify` | Adds up the three funds on this page from the ledger. Add an address to check another |
| `npm run thousand` | A funeral in a fund of 1,000 members. Add a number for another size |
| `npm test` | Type checks, and the tests of the SDK and the app |
| `npm run test:phone` | Plays the app in a phone-sized browser on testnet: the practice fund, and a real fund with four phones, passkeys, a lost phone, a funeral home, a cousin abroad and somebody who tries to leave. Takes about five minutes. Run `npx playwright install chromium` first |
| `cargo test` | Contract tests, including random histories that must always add up. Needs Rust from [rustup](https://rustup.rs), which installs the right version by itself |

To rebuild the contract you need Rust (through rustup) and the Stellar CLI 30.0.1: `scripts/build-contract.sh`. To upload your own copy, create a key with `stellar keys generate me --network testnet --fund` and run `scripts/upload.sh me`.

## Tests

We used [cargo-mutants](https://mutants.rs) to find out whether the contract tests notice mistakes. It makes one small change to the code at a time, such as `<` in place of `<=`, and runs all tests. Of 282 changes, 41 do not compile. The tests caught 231 of the other 241. We wrote tests for nine of the ten they missed. The tenth (`paid_at > ends` in `collect`) only matters when both times are equal, and then the app and the contract get the same date either way. The contract itself did not need a change.

Random histories in [`money.rs`](contract/src/test/money.rs) check after every step that the contract holds what it owes. CI runs the contract and web tests on every push.

## Layout

```
contract/   the fund's contract and its tests (Rust)
accounts/   opens passkey accounts at an address anybody can calculate (Rust)
sdk/        client, practice fund, verifier and command line tools (TypeScript)
app/        the web app (React), and its phone tests in app/phone
wasm/       the compiled contract that is on testnet
```

Licensed under [Apache 2.0](LICENSE).

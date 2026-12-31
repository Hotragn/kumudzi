# Kumudzi

**Cover each other's funerals.** Start a fund with your family, church or neighbours. Everyone puts in a little. When someone dies, their family is paid, and no one person holds the money.

![A fund of eight families on a phone, a request with a death certificate, and the payment to the funeral home and the family](docs/cover.png)

**Try it:** https://hotragn.github.io/kumudzi/ and press **Try a practice fund**. It takes about two minutes on a phone or a laptop, with play money and no sign-up.

You are one of eight families on a street. You put in $100. A neighbour's mother dies, you look at the certificate and answer, and $200 goes to the funeral home and the family. Then you can try to take the rest for yourself. The neighbours act from accounts of their own, and every step is a real transaction on Stellar's test network.

## Who it is for

Groups that already do this by hand. They are often called burial societies.

In Dunoon, Cape Town, about 1,000 people from Malawi each give R50 when one of them dies, and the family gets a lump sum for a local burial or to send the body home. Who has paid is tracked in a PDF that goes round on WhatsApp. In one year the association stayed away from about 15 funerals because the member was behind on payments ([GroundUp, 2020](https://groundup.org.za/article/funeral-collectives-help-malawians-repatriate-dead)).

In many groups one person ends up holding the money. In Saint Vincent, the president of a burial society with more than 1,700 members went to prison after he pleaded guilty to stealing more than EC$82,000 ([iWitness News, 2017](https://www.iwnsvg.com/2017/08/09/retirees-account-shows-impact-of-burial-society-heads-crime-video/)).

Kumudzi keeps the custom, one equal gift from each family for each funeral, and removes the person who holds the cash. Families pay in before anybody dies, so nobody has to go round collecting afterwards.

The name is from a Chichewa phrase in the GroundUp article, "Ayenera akagone kumudzi": he has to go and rest at home.

## Run it yourself

You need Node.js 22.12 or newer. There are no environment variables, keys or wallets to set up, and you do not need Rust.

```bash
npm install && npm start
```

Open http://localhost:5173. If you prefer the terminal, `npm run demo` plays the same story in about a minute and prints a link to every transaction.

## One real result

I ran a funeral in a fund of **1,000 members** on testnet, the size of Dunoon. The members were test accounts created by a script, and each gift was 1 testnet lumen. Each one joined with a transaction signed by its own key. One transaction then took one gift from every member and paid both recipients.

| | |
|---|---|
| Members who gave | 1,000 |
| Network fee for the payment | 0.1612717 XLM |
| Fee for the same payment with [20 members](https://stellar.expert/explorer/testnet/tx/dbad2bb9a468828de13410850a8a8b39645a9c4528bff62c4ec39a8401c84bae) | 0.1612717 XLM |
| Payment | [`3dcac2efa17c...`](https://stellar.expert/explorer/testnet/tx/3dcac2efa17c8ee00ab11ee0e4d9e56b8bdcf6b98309b29678aa5855f09aa563) |
| Fund | [`CCJTU4PE4UVAEIPLLRMCWMBWR3QABXHBFKJS5BIPYW5KREZYVEQTSN5E`](https://stellar.expert/explorer/testnet/contract/CCJTU4PE4UVAEIPLLRMCWMBWR3QABXHBFKJS5BIPYW5KREZYVEQTSN5E) |

[Open this fund in the app](https://hotragn.github.io/kumudzi/#/f/CCJTU4PE4UVAEIPLLRMCWMBWR3QABXHBFKJS5BIPYW5KREZYVEQTSN5E). `npm run verify` reads all 1,000 shares from the ledger and checks that the money matches. `npm run thousand` repeats the whole test in about ten minutes. The recorded run took longer, because my computer was suspended for 80 minutes while members were joining.

I made both payments within two minutes of each other, because the network changes its rates. [An earlier payment with 20 members](https://stellar.expert/explorer/testnet/tx/2c84a3097de731f273e677493b94a3dda7f2d1854b281e0bd4edb1ed3dceda44) cost 0.1359589 XLM.

## How it works

1. **A fund has fixed rules.** Starting one creates its own contract. What each family gives, the waiting time for new people and the number of people who have to confirm can never change, not even by whoever started it. The people who confirm can replace one of themselves, if enough of them agree.
2. **Families put money in.** It is enough for a certain number of funerals. What is not used stays theirs, and they can take it out on any day without asking. In a real fund, a new family is covered after a waiting time.
3. **A death is reported.** The request names the person, the funeral home, what it is owed, and the family's account.
4. **Two people confirm it.** The group chooses who can confirm when it starts, three people or more, and the contract lets a group ask for more than two. Nobody can confirm a request that pays them or their own family. New families are let in the same way.
5. **Anybody can object.** After the confirmations there is time for members to say that something is wrong. Enough objections close the request. The family can ask again, and then everybody sees it and can object again. The practice fund skips this wait and says so.
6. **The money goes out.** Anybody can send the payment, and it can only go to the accounts in the request. The funeral home is paid first and the family receives the rest.

The fund never promises more than it holds, because a payment is one gift from each family that still has money in. If the person who died held the family's share, what is left of it passes to the family.

**A funeral costs the same for ten members as for a thousand.** The contract does not visit each member. Each share stores the number of the last funeral its money reaches, and the fund counts how many shares end at each number. Paying funeral 7 adds one to a counter and takes away the shares that ended at 7. The code is in [`books.rs`](contract/src/books.rs) and [`claims.rs`](contract/src/claims.rs).

The contract and the SDK use the words of a paper burial society: a *society* is a fund, a *book* is a family's share, a *stamp* is one gift, an *officer* is a person who confirms, and a *claim* is a request.

## How Stellar is used

| Feature | Why a funeral fund needs it | Where |
|---|---|---|
| Soroban contract, one per fund | The contract takes the place of the treasurer, and each group's money is separate | [`contract/src`](contract/src/lib.rs) |
| Contract authorization | Only the owner of a share can take its money out, whoever sends the transaction | [`lib.rs`](contract/src/lib.rs) |
| Stellar Asset Contract | A fund can use any Stellar asset. The app uses a practice dollar, and the 1,000 member test used lumens | [`books.rs`](contract/src/books.rs) |
| `try_transfer` for each payment | If one account cannot receive its part, the other is still paid and the first can be tried again | [`claims.rs`](contract/src/claims.rs) |
| Path payments on the Stellar exchange | Isaac works in London. One transaction changes his 75 pounds into 100 dollars, which he then pays into the fund | [`dollars.ts`](sdk/src/dollars.ts) |
| Contract events | The list of what happened in a fund comes from the network, with a link to each transaction | [`activity.ts`](sdk/src/activity.ts) |
| Ledger entries read over RPC | Anybody can add up every share from a browser, without a server of ours. The app also refuses a fund whose code is not the published contract | [`verify.ts`](sdk/src/verify.ts) |
| Low fees | A gift of a few dollars has to be worth sending | [table above](#one-real-result) |

There is no backend. The page talks to Stellar and to nothing else.

## Names stay private

These groups are often formed by migrants, and a public list of who they are and who has died could put people at risk. The ledger stores a seal for each person: a SHA-256 hash of a random salt, the name and the birth date. Names stay in the browser, and move from person to person only inside links the members send each other. They sit after the `#` in the link, which browsers do not send to servers. When a death is reported, the browser of the person who confirms checks that the name matches the seal. See [`people.ts`](sdk/src/people.ts).

## What is live and what is not

Live on testnet, and used by the commands above:

- The contract, the web app, the practice fund, starting a fund, inviting people by link, reporting, confirming, objecting, paying, taking money out, and checking the money.
- The practice dollars and pounds are ours. The account that issued them gave up its only key, so nobody can change them now, including us ([transaction](https://stellar.expert/explorer/testnet/tx/b2b102ba869ec1106663f04fb1fdb47b93192437ac7cd8ff30c415ceea7f0a67)). `npm run mint` makes new ones after a testnet reset.

Not done, or not proven:

- **Testnet only.** The contract has tests but has had no outside audit. Do not use it with real money.
- **The neighbours in the practice fund are played by the page.** Each has a real account with its own key, but no person is behind it.
- **Members can leave before a payment.** Money can be taken out on any day, also after a death is reported or confirmed, so the payment can shrink until it is sent. If many members leave at once, the family may receive nothing after the funeral home is paid. A family that takes everything out starts the waiting time again.
- **Two dishonest people who confirm can approve a lie.** They can also vote out the others. Each request pays for one funeral at most, a person can be paid for only once, and members can stop a request while there is time to object.
- **No cash in or out.** A real group needs a local partner to turn cash into digital money. This version does not connect to one.
- **Nobody from a real burial society has used it yet.** The need comes from published reports, not from my own interviews.
- **Varial wallet (formerly Freighter).** The app has a button for it, but I have only tested the accounts it creates in the browser. The choice has to be made again after a reload.
- **Money that ran out more than once.** The contract remembers only one earlier stretch of cover. After a second refill it can count a gap as covered, or refuse a death from the first stretch. People still have to confirm the request.
- **The same person covered by two families.** The ledger holds seals, not names, so the contract cannot tell. The people who confirm have to notice.
- **Keys and names in the browser.** Test keys are stored unencrypted in one browser, and there is no way to export them. If the browser is cleared, the keys and the names are gone.
- **Quiet shares.** The network archives a share that nobody has touched for about 175 days. The money stays in the contract, and the next transaction that uses the share should restore it. I have not tested that, and until then the app cannot show it.
- **Joining has a cost.** In the recorded practice fund, joining cost each family 0.25 to 0.39 test lumens, mostly rent for keeping the share on the ledger. The app does not cover these fees for members.
- **Local law.** Many countries regulate funeral cover. A real group must check its own rules first.

## Deployment

| | |
|---|---|
| Contract code | `d877055066b177eda99c5186ff0471f3b1b634f7b75a78500f4e603bc30b4643` |
| Practice fund | [`CDYGVIPVERQXNBJ47QM55QJ2PDH6Y4MMXDUZRGDXU5AXX4JBMZ5OK3DU`](https://stellar.expert/explorer/testnet/contract/CDYGVIPVERQXNBJ47QM55QJ2PDH6Y4MMXDUZRGDXU5AXX4JBMZ5OK3DU) |
| Its funeral payment | [`0d2a495eabf5...`](https://stellar.expert/explorer/testnet/tx/0d2a495eabf53ebf4e496c5f01a6370a9544b38baa52f6ab441e2c36aa633874) |

Every transaction of the practice fund is listed in [`deployments/demo.json`](deployments/demo.json).

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the web app |
| `npm run demo` | The practice story in the terminal, including the two refused thefts |
| `npm run verify` | Adds up the two funds above from the ledger. Add an address to check another |
| `npm run thousand` | A funeral in a fund of 1,000 members. Add a number for another size |
| `npm test` | Type checks, and the tests of the SDK and the app |
| `cargo test` | Contract tests, including random histories that must always add up. Needs Rust from [rustup](https://rustup.rs), which installs the right version by itself |

To rebuild the contract you need Rust (through rustup) and the Stellar CLI 30.0.1: `scripts/build-contract.sh`. To upload your own copy, create a key with `stellar keys generate me --network testnet --fund` and run `scripts/upload.sh me`.

## Layout

```
contract/   the fund's contract and its tests (Rust)
sdk/        client, practice fund, verifier and command line tools (TypeScript)
app/        the web app (React)
wasm/       the compiled contract that is on testnet
```

Licensed under [Apache 2.0](LICENSE).

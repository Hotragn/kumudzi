# Kumudzi

**A burial society where nobody holds the money.** Members prepay a few funerals in stamps. When a death is confirmed, one stamp is used in every member's book, and the money goes straight to the funeral director and the family. The society is a Stellar smart contract, so no officer can withdraw the money.

![Grace's passbook after a funeral: one stamp is postmarked, four are unused, and the payment to the funeral director and the family is shown as received](docs/society.png)

## Who it is for

The Dunoon Funeral Association in Cape Town was formed by Malawians and has about 1,000 members. When one of them dies, everybody gives R50 and the family gets a lump sum for a local burial or to send the body home. Who has paid is tracked in a PDF that goes round on WhatsApp. In one year the association stayed away from about 15 funerals because the member was behind on payments ([GroundUp, 2020](https://groundup.org.za/article/funeral-collectives-help-malawians-repatriate-dead)).

In many societies one person ends up holding the money. In Saint Vincent, the president of a burial society with more than 1,700 members went to prison after he pleaded guilty to stealing more than EC$82,000 ([iWitness News, 2017](https://www.iwnsvg.com/2017/08/09/retirees-account-shows-impact-of-burial-society-heads-crime-video/)).

Kumudzi keeps the custom of one gift from each member for each funeral, and removes the person who holds the cash. There are two differences from Dunoon. Members pay in advance, so nobody has to be chased after a death. The payout is not a fixed sum: it depends on how many books have a stamp. An empty book is still not covered, but the member can see that at any time instead of finding out at a funeral.

The name is from a Chichewa phrase in the GroundUp article, "Ayenera akagone kumudzi": he has to go and rest at home.

## How to run

You need Node.js 22.12 or newer. There are no environment variables, no keys and no wallet to set up, and you do not need Rust.

```bash
npm install && npm start
```

Open http://localhost:5173 and press **Try a practice society**. The page creates real testnet accounts with practice money and walks you through one funeral. The page needs about half a minute to open it, and the story takes about three minutes.

If you prefer the terminal, `npm run demo` runs the same story and prints a link to every transaction.

## One real result

I ran a funeral in a society of **1,000 members** on testnet, the size of Dunoon. The members were test accounts created by a script, with stamps at 1 testnet lumen. Each one joined with a transaction signed by its own key. One transaction then took one stamp from every book and paid both recipients.

| | |
|---|---|
| Members who gave a stamp | 1,000 |
| Network fee for the payment | 0.1612717 XLM |
| Fee for the same payment with [20 members](https://stellar.expert/explorer/testnet/tx/dbad2bb9a468828de13410850a8a8b39645a9c4528bff62c4ec39a8401c84bae) | 0.1612717 XLM |
| Payment | [`3dcac2efa17c...`](https://stellar.expert/explorer/testnet/tx/3dcac2efa17c8ee00ab11ee0e4d9e56b8bdcf6b98309b29678aa5855f09aa563) |
| Society | [`CCJTU4PE4UVAEIPLLRMCWMBWR3QABXHBFKJS5BIPYW5KREZYVEQTSN5E`](https://stellar.expert/explorer/testnet/contract/CCJTU4PE4UVAEIPLLRMCWMBWR3QABXHBFKJS5BIPYW5KREZYVEQTSN5E) |

`npm run verify` reads all 1,000 books from the ledger and checks that the money matches. `npm run thousand` repeats the whole test in about ten minutes. The recorded run took longer, because my computer was suspended for 80 minutes while members were joining.

I made both payments within two minutes of each other, because the network changes its rates. [An earlier payment with 20 members](https://stellar.expert/explorer/testnet/tx/2c84a3097de731f273e677493b94a3dda7f2d1854b281e0bd4edb1ed3dceda44) cost 0.1359589 XLM.

## How it works

1. **Three or more officers and fixed rules.** Founding a society creates its own contract. The price of a stamp, the waiting period and the number of approvals can never change. No officer can admit a member or approve a claim alone: both need the same number of officers.
2. **Members buy stamps.** One stamp is one member's gift to one funeral. Unused stamps are still the member's money and can be cashed in on any day.
3. **A death is reported.** The report names the person, the funeral director, the director's fee and the family's account.
4. **Officers check the papers.** In the practice society two must approve, and the contract lets a society ask for more. An officer cannot approve a claim that pays them or comes from their own book.
5. **Members can stop it.** During the objection window, enough objections end the claim, even after the officers approved it. When the window closes, objections close with it.
6. **Anyone sends the payment.** The contract pays the director first and the family receives the rest.

The society never promises more than it holds, because the payout is one stamp for each book that has one. If the member who died was the holder of the book, the unused stamps pass to the family.

**A funeral costs the same for ten members as for a thousand.** The contract does not visit the books. Each book stores the number of the last funeral its stamps reach, and the society counts how many books end at each number. Paying funeral 7 adds one to a counter and takes away the books that ended at 7. The code is in [`books.rs`](contract/src/books.rs) and [`claims.rs`](contract/src/claims.rs).

## How Stellar is used

| Feature | Why a burial society needs it | Where |
|---|---|---|
| Soroban contract, one per society | The contract takes the place of the treasurer, and each society's money is separate | [`contract/src`](contract/src/lib.rs) |
| Stellar Asset Contract | Stamps can be priced in any Stellar asset. The app offers testnet USDC and lumens | [`books.rs`](contract/src/books.rs) |
| `try_transfer` for each share | If one account cannot receive its share, the other is still paid and the first can be retried | [`claims.rs`](contract/src/claims.rs) |
| Path payments on the Stellar exchange | A daughter in London pays in pounds and the society receives dollars | [`dollars.ts`](sdk/src/dollars.ts) |
| Contract authorization | Only the owner of a book can cash in its stamps, whoever sends the transaction | [`lib.rs`](contract/src/lib.rs) |
| Low fees | A gift of about three dollars has to be worth sending | [table above](#one-real-result) |
| Ledger entries read over RPC | Anyone can recount every book from a browser, without a server of ours. The app also refuses a society whose code is not the published contract | [`verify.ts`](sdk/src/verify.ts) |

There is no backend. The page talks to Stellar and to nothing else.

## Names stay private

Burial societies are often formed by migrants, and a public list of who they are and who has died could put people at risk. The ledger stores a seal for each person: a SHA-256 hash of a random salt, the name and the birth date. The names stay in the member's browser. When a death is reported, the family sends the officers a private link, and the officer's browser checks that the name matches the seal. The details sit after the `#` in the link, which browsers do not send to servers. See [`people.ts`](sdk/src/people.ts).

## What is live and what is not

Live on testnet, and used by the commands above:

- The contract, the web app, the practice society, founding a society, joining by link, objections, cashing in, and the recount.
- Payment in a second currency. The pounds, the dollars and the exchange offer in the practice society are ours, issued for the practice.

Not done, or not proven:

- **Testnet only.** The contract has tests but has had no outside audit. Do not use it with real money.
- **Members can leave before a payment.** Stamps can be cashed in on any day, also after a death is reported or approved, so the payout can shrink until it is sent. If many members leave at once, the family may receive nothing after the director is paid. A member who empties a book starts the waiting period again.
- **No cash in or out.** A real society needs a local partner to turn cash into stamps. This version does not connect to one.
- **Nobody from a real society has used it yet.** The need comes from published reports, not from my own interviews.
- **Varial wallet (formerly Freighter).** The app supports it, but I have only tested the accounts it creates in the browser.
- **Officers are trusted to tell the truth about a death.** Two dishonest officers can approve false claims, and they can also vote out other officers. Each claim pays one funeral at most, a person in a book can be paid for only once, and members can stop a claim during the window.
- **Books that ran out more than once.** The contract remembers only one earlier stretch of cover. After a second refill it can count a gap as covered, or refuse a death from the first stretch. The officers and members still have to let a claim through.
- **The same person in two books.** The ledger holds seals, not names, so the contract cannot tell that two members cover the same relative. The officers have to notice.
- **Keys and names in the browser.** Test keys are stored unencrypted in one browser, and there is no way to export them. If the browser is cleared, the keys and the names behind the seals are gone.
- **Quiet books.** The network archives a book that nobody has touched for about 175 days. The money stays in the contract, and the next transaction that uses the book should restore it. I have not tested that, and until then the app cannot show the book.
- **Joining has a cost.** In the practice society each member paid 0.20 to 0.32 lumens to open a book, mostly rent for keeping it on the ledger. The first officer to admit a group paid about 0.04 to 0.08 lumens for each person. The app does not cover these fees for members.
- **Local law.** Many countries regulate funeral cover. A real society must check its own rules first.

## Deployment

| | |
|---|---|
| Contract code | `d877055066b177eda99c5186ff0471f3b1b634f7b75a78500f4e603bc30b4643` |
| Practice society | [`CDD45DXBWOSB7EXYKIWGA7NNN2YWY5ADK2OFXQRFIGNPQNLJXYKCACOC`](https://stellar.expert/explorer/testnet/contract/CDD45DXBWOSB7EXYKIWGA7NNN2YWY5ADK2OFXQRFIGNPQNLJXYKCACOC) |
| Its funeral payment | [`a1d0611dfa94...`](https://stellar.expert/explorer/testnet/tx/a1d0611dfa9459688413b3bf6baee542887c7a64049872a7e5bcd4ecd0fac153) |

Every transaction of the practice society is listed in [`deployments/demo.json`](deployments/demo.json).

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the web app |
| `npm run demo` | One funeral from founding to payment, in the terminal |
| `npm run verify` | Recounts the two societies above. Add an address to recount another |
| `npm run thousand` | A funeral in a society of 1,000 members. Add a number for another size |
| `npm test` | Type checks and SDK tests |
| `cargo test` | Contract tests, including random histories that must always add up. Needs Rust from [rustup](https://rustup.rs), which installs the right version by itself |

To rebuild the contract you need Rust (through rustup) and the Stellar CLI 30.0.1: `scripts/build-contract.sh`. To upload your own copy, create a key with `stellar keys generate me --network testnet --fund` and run `scripts/upload.sh me`.

## Layout

```
contract/   the society contract and its tests (Rust)
sdk/        client, practice society, verifier and command line tools (TypeScript)
app/        the web app (React)
wasm/       the compiled contract that is on testnet
```

Licensed under [Apache 2.0](LICENSE).

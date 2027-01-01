/** Somebody who is not in the fund pays for a family that is, in the money of the country they live in. */
import { Asset, Keypair, Operation } from '@stellar/stellar-sdk';
import { SPEND, assetOf, balanceOf, change, fund, practiceDollar, practicePound, startTransaction } from './dollars.ts';
import { RoomyServer, submitOrFail } from './rpc.ts';
import { keySigner } from './signer.ts';
import type { Society } from './society.ts';

/** What the standing offer on the Stellar order book asks for an amount in dollars. See cli/mint.ts. */
export const inPounds = (dollars: bigint) => (dollars * 3n) / 4n;

/**
 * One payment from abroad. It uses an account that exists only for this, so the
 * relative needs none. With real money, a bank or a card would fill that account.
 */
export class PaymentFromAbroad {
  private readonly key = Keypair.random();
  /** The transaction that changed the pounds. */
  exchange?: string;
  private changed = false;
  /** The transaction that paid into the fund. */
  private paid?: string;

  constructor(
    private readonly society: Society,
    private readonly book: string,
    private readonly stamps: number,
  ) {}

  /** Returns the payment into the fund. After a failure it can be called again, and never pays twice. */
  async send(): Promise<string | undefined> {
    if (this.paid) return this.paid;
    const { network } = this.society;
    const payer = this.key.publicKey();
    const dollar = practiceDollar(network);
    const { stamp, token } = await this.society.rules();
    if (!(await assetOf(network, token)).equals(dollar)) throw new Error('This fund does not keep its money in practice dollars.');
    const amount = stamp * BigInt(this.stamps);
    await fund(network, payer);
    if ((await balanceOf(network, dollar, payer)) < amount) {
      // The dollars were here and are gone, so an earlier call has paid after all.
      if (this.changed) return undefined;
      this.exchange = await this.changePounds(amount);
    }
    this.changed = true;
    this.paid = (await this.society.buyStamps(keySigner(this.key), this.book, this.stamps)).hash;
    return this.paid;
  }

  /** The exchange turns pounds into dollars in one step, or nothing happens at all. */
  private async changePounds(dollars: bigint): Promise<string> {
    const { network } = this.society;
    const payer = this.key.publicKey();
    const [pound, dollar] = [practicePound(network), practiceDollar(network)];
    const pounds = inPounds(dollars);
    const tx = (await startTransaction(network, payer))
      .addOperation(Operation.changeTrust({ asset: pound }))
      .addOperation(Operation.changeTrust({ asset: dollar }))
      .addOperation(change(Asset.native(), SPEND, payer, pound, pounds))
      .addOperation(change(pound, pounds, payer, dollar, dollars))
      .build();
    tx.sign(this.key);
    return (await submitOrFail(new RoomyServer(network.rpcUrl), tx)).txHash;
  }
}

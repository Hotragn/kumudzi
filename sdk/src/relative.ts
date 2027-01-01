/** Somebody who is not in the fund pays for a family that is, in the money of the country they live in. */
import { Asset, Keypair, Operation } from '@stellar/stellar-sdk';
import { SPEND, assetOf, balanceOf, change, fund, practiceDollar, practicePound, startTransaction } from './dollars.ts';
import { RoomyServer, submitOrFail } from './rpc.ts';
import { keySigner } from './signer.ts';
import { isLeaving, type Society } from './society.ts';

/** What the standing offer on the Stellar order book asks for an amount in dollars. See cli/mint.ts. */
export const inPounds = (dollars: bigint) => (dollars * 3n) / 4n;

/** What has to be kept to finish a payment later, for example after the page was closed. */
export interface PendingPayment {
  /** The key of the account that holds the money on its way. */
  secret: string;
  stamps: number;
  /** Whether the pounds have become dollars. */
  changed?: boolean;
  /** The transaction that changed them. */
  exchange?: string;
}

export const newPayment = (stamps: number): PendingPayment => ({ secret: Keypair.random().secret(), stamps });

/**
 * One payment from abroad. It uses an account that exists only for this, so the
 * relative needs none. With real money, a bank or a card would fill that account.
 */
export class PaymentFromAbroad {
  private readonly key: Keypair;
  /** The transaction that paid into the fund. */
  private paid?: string;

  constructor(
    private readonly society: Society,
    private readonly book: string,
    private pending: PendingPayment,
    /** Called with every step, so that a payment can go on where it stopped. */
    private readonly keep: (pending: PendingPayment) => void = () => {},
  ) {
    this.key = Keypair.fromSecret(pending.secret);
  }

  /** The transaction that changed the pounds. */
  get exchange() {
    return this.pending.exchange;
  }

  /** Returns the payment into the fund. After a failure it can be called again, and never pays twice. */
  async send(): Promise<string | undefined> {
    if (this.paid) return this.paid;
    const { network } = this.society;
    const { stamps } = this.pending;
    const payer = this.key.publicKey();
    const dollar = practiceDollar(network);
    const { stamp, token } = await this.society.rules();
    if (!(await assetOf(network, token)).equals(dollar)) throw new Error('This fund does not keep its money in practice dollars.');
    const amount = stamp * BigInt(stamps);
    await fund(network, payer);
    if ((await balanceOf(network, dollar, payer)) < amount) {
      // The dollars were here and are gone, so an earlier call has paid after all.
      if (this.pending.changed) return undefined;
      // First, because the fund would refuse the dollars and they would be left in this account.
      if (await this.isLeaving()) throw new Error('This family is leaving the fund, so it takes no more money. Nothing was sent.');
      this.save({ exchange: await this.changePounds(amount) });
    }
    this.save({ changed: true });
    this.paid = (await this.society.buyStamps(keySigner(this.key), this.book, stamps)).hash;
    return this.paid;
  }

  private save(step: Partial<PendingPayment>) {
    this.pending = { ...this.pending, ...step };
    this.keep(this.pending);
  }

  private async isLeaving(): Promise<boolean> {
    const [books, totals] = await Promise.all([this.society.books([this.book]), this.society.totals()]);
    const book = books.get(this.book);
    return !!book && isLeaving(book, totals);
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

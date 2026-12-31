/** What happened in a fund, as the network recorded it. */
import { scValToNative } from '@stellar/stellar-sdk';
import type { Network } from './network.ts';
import { RoomyServer } from './rpc.ts';

export type Happening =
  | { type: 'joined'; book: string; stamps: number; people: number }
  | { type: 'bought'; book: string; payer: string; stamps: number }
  | { type: 'notice_given'; book: string; keep: number; ends: bigint }
  | { type: 'notice_cancelled'; book: string }
  | { type: 'collected'; book: string; stamps: number }
  | { type: 'reported'; book: string; claim: number; reporter: string }
  | { type: 'approved'; claim: number; officer: string }
  | { type: 'objected'; claim: number; book: string }
  | { type: 'paid'; claim: number; funeral: number; members: number; amount: bigint }
  | { type: 'officer_replaced'; old: string; new: string };

export type Entry = Happening & { id: string; at: Date; hash: string };

/** Names of the topics that follow the event's own name. */
const TOPICS: Record<string, string> = {
  joined: 'book',
  bought: 'book',
  notice_given: 'book',
  notice_cancelled: 'book',
  collected: 'book',
  reported: 'book',
  approved: 'claim',
  objected: 'claim',
  paid: 'claim',
};

/**
 * Reads a fund's history, oldest first. Testnet keeps about a week. Pass the
 * cursor of the last answer to read only what is new.
 */
export async function readActivity(network: Network, society: string, after?: string) {
  const server = new RoomyServer(network.rpcUrl);
  const filters = [{ type: 'contract' as const, contractIds: [society] }];
  const entries: Entry[] = [];
  let cursor = after;
  let startLedger = 0;
  if (!cursor) startLedger = (await server.getHealth()).oldestLedger + 100;
  for (;;) {
    const page = await server.getEvents(cursor ? { cursor, filters, limit: 1000 } : { startLedger, filters, limit: 1000 });
    for (const event of page.events) {
      const [name, topic] = event.topic.map((value) => scValToNative(value) as unknown);
      const key = TOPICS[name as string];
      entries.push({
        ...(scValToNative(event.value) as object),
        ...(key && { [key]: topic }),
        type: name,
        id: event.id,
        at: new Date(event.ledgerClosedAt),
        hash: event.txHash,
      } as Entry);
    }
    // A page that stops short of the newest ledger has more to come.
    const reached = Number(BigInt(page.cursor.split('-')[0]!) >> 32n);
    const more = page.cursor !== cursor && reached + 1 < page.latestLedger;
    cursor = page.cursor;
    if (!more) return { entries, cursor };
  }
}

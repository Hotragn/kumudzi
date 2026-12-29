import { bytesToHex } from '@noble/hashes/utils.js';
import { xdr } from '@stellar/stellar-sdk';
import type { Network } from './network.ts';
import { RoomyServer } from './rpc.ts';

/** The hash of the Wasm a contract runs. */
export async function codeHash(network: Network, contract: string): Promise<string> {
  const entry = await new RoomyServer(network.rpcUrl).getContractData(
    contract,
    xdr.ScVal.scvLedgerKeyContractInstance(),
  );
  if (entry.val.type !== 'contractData' || entry.val.value.val.type !== 'scvContractInstance') {
    throw new Error(`${contract} is not a contract`);
  }
  const { executable } = entry.val.value.val.value;
  return executable.type === 'contractExecutableWasm'
    ? bytesToHex(executable.value.toBytes?.() ?? executable.value)
    : executable.type;
}

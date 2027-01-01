/**
 * Accounts that a passkey unlocks. The account is OpenZeppelin's smart account,
 * so a fingerprint or a face takes the place of a secret key in the browser.
 *
 * It never sends a transaction itself. Another account, which can be thrown
 * away, sends them and pays the network fees. The passkey signs what they do.
 */
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes } from '@noble/hashes/utils.js';
import { Address, Contract, Keypair, buildAuthorizationEntryPreimage, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { fund, openAccount, practiceDollar } from './dollars.ts';
import { invoke, look } from './invoke.ts';
import type { Network } from './network.ts';
import { RoomyServer } from './rpc.ts';
import { keySigner, type Signer } from './signer.ts';

/** What a device answers when somebody unlocks a passkey. */
export interface Assertion {
  authenticatorData: Uint8Array;
  clientData: Uint8Array;
  /** As the device gives it, in DER. */
  signature: Uint8Array;
}

export interface Passkey {
  /** The uncompressed P-256 key, 65 bytes. */
  publicKey: Uint8Array;
  /** Asks the person to unlock it. */
  unlock(challenge: Uint8Array): Promise<Assertion>;
}

/** The rule that OpenZeppelin's contract creates with an account: its signer may do anything. */
const DEFAULT_RULE = 0;

const entry = (key: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val });
const bytes = (value: Uint8Array) => xdr.ScVal.scvBytes(value);

/** Signs for the account of a passkey. `payer` sends the transactions. */
export function passkeySigner(network: Network, address: string, passkey: Passkey, payer: Keypair): Signer {
  return {
    address,
    payer: payer.publicKey(),
    sign: keySigner(payer).sign,
    async authorize(request, until, passphrase) {
      const credentials = request.credentials;
      if (credentials.type !== 'sorobanCredentialsAddress' && credentials.type !== 'sorobanCredentialsAddressV2') {
        throw new Error(`A passkey cannot sign for ${credentials.type}`);
      }
      const { nonce, address: account } = credentials.type === 'sorobanCredentialsAddress' ? credentials.address : credentials.addressV2;
      const payload = sha256(buildAuthorizationEntryPreimage(request, until, passphrase).toXdr());
      // One rule for the call itself and one for every call inside it.
      const rules = xdr.ScVal.scvVec(Array.from({ length: calls(request.rootInvocation) }, () => xdr.ScVal.scvU32(DEFAULT_RULE)));
      const digest = sha256(
        xdr.ScVal.scvMap([
          entry('account', new Address(address).toScVal()),
          entry('context_rule_ids', rules),
          entry('signature_payload', bytes(payload)),
        ]).toXdr(),
      );
      const { authenticatorData, clientData, signature } = await passkey.unlock(digest);
      const proof = xdr.ScVal.scvMap([
        entry('authenticator_data', bytes(authenticatorData)),
        entry('client_data', bytes(clientData)),
        entry('signature', bytes(compact(signature).toBytes())),
      ]).toXdr();
      const signer = xdr.ScVal.scvVec([
        xdr.ScVal.scvSymbol('External'),
        new Address(network.verifier).toScVal(),
        bytes(passkey.publicKey),
      ]);
      const signed = new xdr.SorobanAddressCredentials({
        address: account,
        nonce,
        signatureExpirationLedger: until,
        signature: xdr.ScVal.scvMap([
          entry('context_rule_ids', rules),
          entry('signers', xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: signer, val: bytes(proof) })])),
        ]),
      });
      return new xdr.SorobanAuthorizationEntry({
        credentials:
          credentials.type === 'sorobanCredentialsAddress'
            ? xdr.SorobanCredentials.sorobanCredentialsAddress(signed)
            : xdr.SorobanCredentials.sorobanCredentialsAddressV2(signed),
        rootInvocation: request.rootInvocation,
      });
    },
  };
}

const calls = ({ subInvocations }: xdr.SorobanAuthorizedInvocation): number =>
  1 + subInvocations.reduce((sum, inner) => sum + calls(inner), 0);

/** The network takes only the smaller of the two valid values of `s`. */
function compact(der: Uint8Array) {
  const signature = p256.Signature.fromBytes(der, 'der');
  return signature.hasHighS() ? new p256.Signature(signature.r, p256.Point.Fn.neg(signature.s)) : signature;
}

/**
 * Opens the account of a passkey and puts practice dollars in it. `payer` pays
 * for the account. The dollars come from a second account, because one account
 * can only send one transaction at a time.
 */
export async function openPasskeyAccount(network: Network, publicKey: Uint8Array, payer: Keypair, dollars: bigint): Promise<string> {
  const bank = keySigner(Keypair.random());
  const address = await look<string>(network, network.accounts, 'address', [bytes(publicKey)]);
  await Promise.all([
    fund(network, payer.publicKey()).then(() => invoke(network, keySigner(payer), network.accounts, 'open', [bytes(publicKey)])),
    openAccount(network, bank, dollars).then(() =>
      invoke(network, bank, practiceDollar(network).contractId(network.passphrase), 'transfer', [
        new Address(bank.address).toScVal(),
        new Address(address).toScVal(),
        nativeToScVal(dollars, { type: 'i128' }),
      ]),
    ),
  ]);
  return address;
}

/** Keeps an account on the ledger for about 170 more days. The network archives what nobody pays for. */
export const keepPasskeyAccount = (network: Network, publicKey: Uint8Array, payer: Keypair) =>
  invoke(network, keySigner(payer), network.accounts, 'open', [bytes(publicKey)]);

/**
 * Finds the account of a passkey on a phone that has never seen it. A signature
 * fits two public keys, and at most one of them has an account on the ledger.
 */
export async function findPasskeyAccount(
  network: Network,
  { authenticatorData, clientData, signature }: Assertion,
): Promise<{ address: string; publicKey: Uint8Array } | undefined> {
  const message = concatBytes(authenticatorData, sha256(clientData));
  const parsed = p256.Signature.fromBytes(signature, 'der');
  for (const side of [0, 1]) {
    const publicKey = parsed.addRecoveryBit(side).recoverPublicKey(sha256(message)).toBytes(false);
    const address = await look<string>(network, network.accounts, 'address', [bytes(publicKey)]);
    if (await exists(network, address)) return { address, publicKey };
  }
  return undefined;
}

async function exists(network: Network, contract: string): Promise<boolean> {
  const { entries } = await new RoomyServer(network.rpcUrl).getLedgerEntries(new Contract(contract).getFootprint());
  return entries.length > 0;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes } from '@noble/hashes/utils.js';
import { Address, Keypair, StrKey, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { TESTNET, passkeySigner } from '../src/index.ts';
import { softPasskey } from './device.ts';

const ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7));
const FUND = StrKey.encodeContract(Buffer.alloc(32, 9));

const call = (name: string, inner: xdr.SorobanAuthorizedInvocation[] = []) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(FUND).toScAddress(), functionName: name, args: [nativeToScVal(4, { type: 'u32' })] }),
    ),
    subInvocations: inner,
  });

const request = (rootInvocation: xdr.SorobanAuthorizedInvocation) =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({ address: new Address(ACCOUNT).toScAddress(), nonce: 5n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    ),
    rootInvocation,
  });

/** What the signer answered, and the question it put to the phone. */
async function answer(what: xdr.SorobanAuthorizedInvocation) {
  const passkey = softPasskey();
  let asked: Uint8Array = new Uint8Array();
  const payer = Keypair.random();
  const signer = passkeySigner(TESTNET, ACCOUNT, { ...passkey, unlock: (challenge) => ((asked = challenge), passkey.unlock(challenge)) }, payer);
  const signed = await signer.authorize!(request(what), 900, TESTNET.passphrase);
  assert.ok(signed.credentials.type === 'sorobanCredentialsAddress');
  const { signature, signatureExpirationLedger } = signed.credentials.address;
  assert.ok(signature.type === 'scvMap');
  const rules = signature.map!.find(({ key }) => scValToNative(key) === 'context_rule_ids')!.val;
  const signers = signature.map!.find(({ key }) => scValToNative(key) === 'signers')!.val;
  assert.ok(signers.type === 'scvMap');
  const proof = scValToNative(xdr.ScVal.fromXdr(scValToNative(signers.map![0]!.val) as Uint8Array)) as Record<string, Uint8Array>;
  return { passkey, asked, payer, signer, proof, rules: scValToNative(rules) as number[], until: signatureExpirationLedger };
}

test('the phone signs the exact calls, once for each of them', async () => {
  const { passkey, asked, proof, rules, until, payer, signer } = await answer(call('join', [call('transfer')]));
  assert.deepEqual(rules, [0, 0]);
  assert.equal(until, 900);
  assert.equal(signer.payer, payer.publicKey());
  assert.equal(signer.address, ACCOUNT);

  const { challenge } = JSON.parse(new TextDecoder().decode(proof.client_data)) as { challenge: string };
  assert.equal(challenge, Buffer.from(asked).toString('base64url'));
  const message = concatBytes(proof.authenticator_data!, sha256(proof.client_data!));
  assert.ok(p256.verify(proof.signature!, message, passkey.publicKey, { format: 'compact' }));
});

test('another call is another question', async () => {
  const [a, b] = await Promise.all([answer(call('join')), answer(call('collect'))]);
  assert.notDeepEqual(a.asked, b.asked);
});

test('the network only gets the smaller form of a signature', async () => {
  // A phone gives either form, about half the time each.
  for (let i = 0; i < 12; i++) {
    const { proof } = await answer(call('join'));
    assert.equal(p256.Signature.fromBytes(proof.signature!, 'compact').hasHighS(), false);
  }
});

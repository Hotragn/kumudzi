//! Opens accounts that a member unlocks with a passkey: a fingerprint, a face or
//! the code of their phone.
//!
//! The account itself is OpenZeppelin's smart account. Its address follows from
//! the passkey alone, so a new phone finds it on the ledger without a server,
//! an index or anything that was saved before. Nobody can take an address first,
//! because only the account of that very passkey can be opened there.
#![no_std]

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractimpl, contracttype, vec, Address, Bytes, BytesN, ContractExecutable, Env, IntoVal, Map,
    Val, Vec,
};

/// Someone who can sign for an account, as OpenZeppelin's contract stores it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Signer {
    Delegated(Address),
    /// The contract that checks the signature, and the public key.
    External(Address, Bytes),
}

#[contracttype]
enum Key {
    /// Hash of the smart account's code.
    Code,
    /// The contract that checks passkey signatures.
    Verifier,
}

#[contract]
pub struct Accounts;

#[contractimpl]
impl Accounts {
    pub fn __constructor(env: Env, code: BytesN<32>, verifier: Address) {
        env.storage().instance().set(&Key::Code, &code);
        env.storage().instance().set(&Key::Verifier, &verifier);
    }

    /// Opens the account of this passkey. Anyone may pay for it, because the
    /// passkey is the only one that can sign for it.
    pub fn open(env: Env, passkey: BytesN<65>) -> Address {
        let storage = env.storage().instance();
        env.deployer()
            .extend_ttl_for_contract_instance(env.current_contract_address(), KEEP - 17_280, KEEP);
        env.deployer()
            .extend_ttl_for_code(env.current_contract_address(), KEEP - 17_280, KEEP);
        let code: BytesN<32> = storage.get(&Key::Code).unwrap();
        let verifier: Address = storage.get(&Key::Verifier).unwrap();
        let signers = vec![&env, Signer::External(verifier, passkey.clone().into())];
        let policies: Map<Address, Val> = Map::new(&env);
        let arguments: Vec<Val> = (signers, policies).into_val(&env);
        env.deployer()
            .with_current_contract(salt(&env, passkey))
            .deploy_contract(ContractExecutable::Wasm(code), arguments)
    }

    /// Where the account of this passkey is, or would be.
    pub fn address(env: Env, passkey: BytesN<65>) -> Address {
        env.deployer()
            .with_current_contract(salt(&env, passkey))
            .deployed_address()
    }
}

/// In ledgers, about 170 days. Whoever opens an account keeps this contract on the ledger too.
const KEEP: u32 = 3_000_000;

fn salt(env: &Env, passkey: BytesN<65>) -> BytesN<32> {
    env.crypto().sha256(&passkey.into()).into()
}

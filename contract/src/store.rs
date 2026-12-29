//! Reading and writing the ledger.
use soroban_sdk::{Address, Env, IntoVal, TryFromVal, Val, Vec};

use crate::types::{Book, Claim, Error, Key, Rules, Totals, Turn};

pub const PAGE: u32 = 100;

const DAY: u32 = 17_280;
const KEEP: u32 = 175 * DAY;
const RENEW_BELOW: u32 = 145 * DAY;

/// Writes an entry for the society as a whole.
pub fn set<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().instance().set(key, value);
    // The code entry is shared by every society and is far larger, so it is not
    // extended here. Otherwise one member would sometimes pay rent for everyone.
    let society = env.current_contract_address();
    env.deployer()
        .extend_ttl_for_contract_instance(society, RENEW_BELOW, KEEP);
}

/// Writes an entry for one book, claim or funeral.
pub fn save<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage().persistent().extend_ttl(key, RENEW_BELOW, KEEP);
}

fn load<V: TryFromVal<Env, Val>>(env: &Env, key: &Key) -> Option<V> {
    env.storage().persistent().get(key)
}

fn get<V: TryFromVal<Env, Val>>(env: &Env, key: &Key) -> V {
    // The constructor writes every instance entry, so none can be missing.
    env.storage().instance().get(key).unwrap()
}

pub fn rules(env: &Env) -> Rules {
    get(env, &Key::Rules)
}

pub fn officers(env: &Env) -> Vec<Address> {
    get(env, &Key::Officers)
}

pub fn totals(env: &Env) -> Totals {
    get(env, &Key::Totals)
}

pub fn book(env: &Env, book: &Address) -> Result<Book, Error> {
    load(env, &Key::Book(book.clone())).ok_or(Error::NoBook)
}

pub fn claim(env: &Env, claim: u32) -> Result<Claim, Error> {
    load(env, &Key::Claim(claim)).ok_or(Error::NoClaim)
}

pub fn turn(env: &Env, funeral: u32) -> Turn {
    load(env, &Key::Turn(funeral)).unwrap_or_default()
}

pub fn roster(env: &Env, page: u32) -> Vec<Address> {
    load(env, &Key::Roster(page)).unwrap_or(Vec::new(env))
}

/// How many of these voters are officers now.
pub fn standing(officers: &Vec<Address>, voters: &Vec<Address>) -> u32 {
    voters.iter().filter(|voter| officers.contains(voter)).count() as u32
}

pub fn votes(env: &Env, key: &Key) -> Vec<Address> {
    load(env, key).unwrap_or(Vec::new(env))
}

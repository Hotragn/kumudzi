//! A burial society where nobody holds the money.
//!
//! Members buy stamps in advance. One stamp is one member's gift to one
//! funeral. When a death is confirmed, one stamp is used in every live book and
//! the money goes to the funeral director and the family. Members can take unused
//! stamps back as money after a notice, so nobody who hears of a death can leave
//! before it is paid.
//!
//! Books are not touched when a funeral is paid. Each one stores the number of
//! the last funeral its stamps reach, and the society counts how many books end
//! at each number. A funeral therefore costs the same for ten members as for
//! ten thousand.
#![no_std]

mod books;
mod claims;
mod events;
mod store;
mod types;

#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, Address, Bytes, BytesN, Env, Vec};

pub use types::*;

/// In seconds. Longer than this would keep members' money from them.
const LONGEST_NOTICE: u64 = 365 * 24 * 3600;

#[contract]
pub struct Society;

#[contractimpl]
impl Society {
    pub fn __constructor(env: Env, rules: Rules, officers: Vec<Address>) -> Result<(), Error> {
        if rules.stamp <= 0 {
            return Err(Error::BadStamp);
        }
        if rules.objections == 0 {
            return Err(Error::BadObjections);
        }
        // Shorter, and somebody could leave while a claim is still being paid.
        if !(books::hold(&rules)..=LONGEST_NOTICE).contains(&rules.notice) {
            return Err(Error::BadNotice);
        }
        // One spare officer, so a claim can go ahead when it concerns one of them.
        let repeated = (0..officers.len()).any(|i| {
            let officer = officers.get_unchecked(i);
            officers.first_index_of(&officer) != Some(i)
        });
        if rules.approvals < 2 || officers.len() <= rules.approvals || repeated {
            return Err(Error::BadOfficers);
        }
        store::set(&env, &Key::Rules, &rules);
        store::set(&env, &Key::Officers, &officers);
        store::set(&env, &Key::Totals, &Totals::default());
        Ok(())
    }

    /// One officer's consent for these addresses to join. It takes as many
    /// officers as a claim does, so no officer can fill the society with
    /// accounts of their own and block other people's claims.
    pub fn admit(env: Env, officer: Address, members: Vec<Address>) -> Result<(), Error> {
        officer.require_auth();
        books::admit(&env, &officer, members)
    }

    /// Opens a book. The first seal is the member, the others are relatives.
    /// `names` is what the society may know about them, encrypted by the member.
    pub fn join(
        env: Env,
        member: Address,
        stamps: u32,
        people: Vec<BytesN<32>>,
        names: Bytes,
    ) -> Result<Book, Error> {
        member.require_auth();
        books::open(&env, &member, stamps, people, names)
    }

    /// Adds stamps to any book. Whoever pays, the stamps belong to the book.
    pub fn buy_stamps(env: Env, payer: Address, book: Address, stamps: u32) -> Result<Book, Error> {
        payer.require_auth();
        books::buy(&env, &payer, &book, stamps)
    }

    /// Asks for money back for all stamps above `keep`. With zero, the owner
    /// leaves. Until the notice ends, the stamps still give to funerals.
    pub fn give_notice(env: Env, owner: Address, book: Address, keep: u32) -> Result<Book, Error> {
        owner.require_auth();
        books::give_notice(&env, &owner, &book, keep)
    }

    /// Takes back a notice that is still running.
    pub fn cancel_notice(env: Env, owner: Address, book: Address) -> Result<Book, Error> {
        owner.require_auth();
        books::cancel_notice(&env, &owner, &book)
    }

    /// Pays the owner once the notice is over, unless a death has just been
    /// confirmed. The cover of an owner who leaves ends with the notice, however
    /// long they wait to collect.
    pub fn collect(env: Env, owner: Address, book: Address) -> Result<Book, Error> {
        owner.require_auth();
        books::collect(&env, &owner, &book)
    }

    /// Covers one more relative. Their waiting period starts now. `names`
    /// replaces the encrypted names in the book.
    pub fn add_person(
        env: Env,
        owner: Address,
        book: Address,
        seal: BytesN<32>,
        names: Bytes,
    ) -> Result<Book, Error> {
        owner.require_auth();
        books::add_person(&env, &owner, &book, seal, names)
    }

    /// Reports a death. The owner of the book or any officer can do it.
    pub fn report(env: Env, reporter: Address, report: Report) -> Result<u32, Error> {
        reporter.require_auth();
        claims::report(&env, &reporter, report)
    }

    /// One officer confirms the papers and the people to be paid.
    pub fn approve(env: Env, officer: Address, claim: u32) -> Result<Claim, Error> {
        officer.require_auth();
        claims::approve(&env, &officer, claim)
    }

    /// One member objects. Enough objections stop the claim for good. The owner
    /// of the book it is about stops it alone, because they know who is alive.
    pub fn object(env: Env, owner: Address, book: Address, claim: u32) -> Result<Claim, Error> {
        owner.require_auth();
        claims::object(&env, &owner, &book, claim)
    }

    /// Pays an approved claim once the objection window is over. Anyone can
    /// send this. Send it again to retry a payment that could not be received.
    pub fn pay(env: Env, claim: u32) -> Result<Payout, Error> {
        claims::pay(&env, claim)
    }

    /// Votes to replace an officer. Takes effect at the same number of votes as a claim.
    pub fn replace_officer(env: Env, officer: Address, old: Address, new: Address) -> Result<bool, Error> {
        officer.require_auth();
        claims::replace_officer(&env, &officer, old, new)
    }

    pub fn rules(env: Env) -> Rules {
        store::rules(&env)
    }

    pub fn officers(env: Env) -> Vec<Address> {
        store::officers(&env)
    }

    /// How many more officers have to admit this address before it can join.
    pub fn admissions_needed(env: Env, member: Address) -> u32 {
        books::admissions_needed(&env, &member)
    }

    /// How many members have to object to stop a claim today.
    pub fn objections_needed(env: Env) -> u32 {
        claims::objections_needed(&store::rules(&env), &store::totals(&env))
    }

    pub fn totals(env: Env) -> Totals {
        store::totals(&env)
    }

    pub fn book(env: Env, book: Address) -> Result<Book, Error> {
        store::book(&env, &book)
    }

    pub fn claim(env: Env, claim: u32) -> Result<Claim, Error> {
        store::claim(&env, claim)
    }

    /// Up to 100 book addresses. Pages start at zero.
    pub fn roster(env: Env, page: u32) -> Vec<Address> {
        store::roster(&env, page)
    }
}

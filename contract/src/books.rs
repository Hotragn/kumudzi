//! Membership: opening a book, buying stamps and turning them back into money.
use soroban_sdk::{token::TokenClient, Address, BytesN, Env, Vec};

use crate::events::{Bought, CashedIn, Joined};
use crate::store;
use crate::types::{Book, Error, Key, Person, Totals};

const MAX_STAMPS: u32 = 1_000;
const MAX_PEOPLE: u32 = 12;

/// Records one officer's consent. An address may join once as many officers
/// have admitted it as are needed to approve a claim.
pub fn admit(env: &Env, officer: &Address, members: Vec<Address>) -> Result<(), Error> {
    if !store::officers(env).contains(officer) {
        return Err(Error::NotOfficer);
    }
    for member in members {
        let key = Key::Admitted(member);
        let mut admitted_by = store::votes(env, &key);
        if !admitted_by.contains(officer) {
            admitted_by.push_back(officer.clone());
            store::save(env, &key, &admitted_by);
        }
    }
    Ok(())
}

/// How many more officers have to admit this address before it can join.
pub fn admissions_needed(env: &Env, member: &Address) -> u32 {
    let officers = store::officers(env);
    if officers.contains(member) {
        return 0;
    }
    let admitted_by = store::votes(env, &Key::Admitted(member.clone()));
    store::rules(env)
        .approvals
        .saturating_sub(store::standing(&officers, &admitted_by))
}

pub fn open(env: &Env, member: &Address, stamps: u32, seals: Vec<BytesN<32>>) -> Result<Book, Error> {
    if store::book(env, member).is_ok() {
        return Err(Error::AlreadyMember);
    }
    if admissions_needed(env, member) > 0 {
        return Err(Error::NotAdmitted);
    }
    env.storage().persistent().remove(&Key::Admitted(member.clone()));
    if seals.is_empty() {
        return Err(Error::BadPeople);
    }
    let mut totals = store::totals(env);
    let mut book = Book {
        owner: member.clone(),
        from: totals.funerals,
        until: totals.funerals,
        resumed: env.ledger().timestamp(),
        emptied: 0,
        lapsed: 0,
        people: Vec::new(env),
    };
    for seal in seals {
        cover(env, &mut book, seal)?;
    }
    let page = totals.books / store::PAGE;
    let mut roster = store::roster(env, page);
    roster.push_back(member.clone());
    store::save(env, &Key::Roster(page), &roster);
    totals.books += 1;

    deposit(env, member, stamps)?;
    move_end(env, &mut totals, &mut book, stamps as i64);
    save(env, &totals, member, &book);
    Joined {
        book: member.clone(),
        stamps,
        people: book.people.len(),
    }
    .publish(env);
    Ok(book)
}

pub fn buy(env: &Env, payer: &Address, id: &Address, stamps: u32) -> Result<Book, Error> {
    let mut book = store::book(env, id)?;
    let mut totals = store::totals(env);
    deposit(env, payer, stamps)?;
    if stamps_left(&totals, &book) == 0 {
        resume(env, &totals, &mut book);
    }
    move_end(env, &mut totals, &mut book, stamps as i64);
    save(env, &totals, id, &book);
    Bought {
        book: id.clone(),
        payer: payer.clone(),
        stamps,
    }
    .publish(env);
    Ok(book)
}

pub fn cash_in(env: &Env, owner: &Address, id: &Address, stamps: u32) -> Result<Book, Error> {
    let mut book = owned(env, owner, id)?;
    let mut totals = store::totals(env);
    if stamps == 0 {
        return Err(Error::BadStampCount);
    }
    if stamps > stamps_left(&totals, &book) {
        return Err(Error::NotEnoughStamps);
    }
    move_end(env, &mut totals, &mut book, -(stamps as i64));
    if stamps_left(&totals, &book) == 0 {
        book.emptied = env.ledger().timestamp();
    }
    save(env, &totals, id, &book);
    CashedIn {
        book: id.clone(),
        stamps,
    }
    .publish(env);
    let rules = store::rules(env);
    TokenClient::new(env, &rules.token).transfer(
        &env.current_contract_address(),
        owner,
        &(rules.stamp * stamps as i128),
    );
    Ok(book)
}

pub fn add_person(env: &Env, owner: &Address, id: &Address, seal: BytesN<32>) -> Result<Book, Error> {
    let mut book = owned(env, owner, id)?;
    cover(env, &mut book, seal)?;
    store::save(env, &Key::Book(id.clone()), &book);
    Ok(book)
}

pub fn owned(env: &Env, owner: &Address, id: &Address) -> Result<Book, Error> {
    let book = store::book(env, id)?;
    if book.owner != *owner {
        return Err(Error::NotOwner);
    }
    Ok(book)
}

pub fn stamps_left(totals: &Totals, book: &Book) -> u32 {
    book.until.saturating_sub(totals.funerals)
}

/// When the stamps of an empty book stopped counting.
pub fn ended(env: &Env, book: &Book) -> u64 {
    if book.emptied > 0 {
        return book.emptied;
    }
    store::turn(env, book.until).paid_at
}

/// Starts a new stretch of cover in an empty book. The one that ended is kept,
/// so that a death during it can still be reported.
fn resume(env: &Env, totals: &Totals, book: &mut Book) {
    let now = env.ledger().timestamp();
    // Someone who gave to every funeral so far does not have to wait again.
    let gave_to_all = book.emptied == 0 && book.until == totals.funerals;
    book.lapsed = ended(env, book);
    for i in 0..book.people.len() {
        let mut person = book.people.get_unchecked(i);
        person.earlier = Some(person.since);
        if !gave_to_all {
            person.since = now;
        }
        book.people.set(i, person);
    }
    if !gave_to_all {
        book.from = totals.funerals;
    }
    book.until = totals.funerals;
    book.resumed = now;
    book.emptied = 0;
}

fn cover(env: &Env, book: &mut Book, seal: BytesN<32>) -> Result<(), Error> {
    if book.people.len() == MAX_PEOPLE {
        return Err(Error::BadPeople);
    }
    if book.people.iter().any(|person| person.seal == seal) {
        return Err(Error::AlreadyCovered);
    }
    book.people.push_back(Person {
        seal,
        since: env.ledger().timestamp(),
        earlier: None,
        reports: 0,
        buried: false,
    });
    Ok(())
}

fn deposit(env: &Env, payer: &Address, stamps: u32) -> Result<(), Error> {
    if stamps == 0 || stamps > MAX_STAMPS {
        return Err(Error::BadStampCount);
    }
    let rules = store::rules(env);
    TokenClient::new(env, &rules.token).transfer(
        payer,
        env.current_contract_address(),
        &(rules.stamp * stamps as i128),
    );
    Ok(())
}

/// Moves the last funeral a book reaches, and keeps the counts in step.
/// `book.until` must not be behind the funerals already paid.
fn move_end(env: &Env, totals: &mut Totals, book: &mut Book, change: i64) {
    if book.until > totals.funerals {
        count_end(env, book.until, -1);
        totals.active -= 1;
    }
    book.until = (book.until as i64 + change) as u32;
    if book.until > totals.funerals {
        count_end(env, book.until, 1);
        totals.active += 1;
    }
    totals.stamps = (totals.stamps as i64 + change) as u64;
}

fn count_end(env: &Env, funeral: u32, change: i32) {
    let mut turn = store::turn(env, funeral);
    turn.last_stamps = turn.last_stamps.checked_add_signed(change).unwrap();
    store::save(env, &Key::Turn(funeral), &turn);
}

fn save(env: &Env, totals: &Totals, id: &Address, book: &Book) {
    store::set(env, &Key::Totals, totals);
    store::save(env, &Key::Book(id.clone()), book);
}

//! Membership: opening a book, buying stamps and turning them back into money.
use soroban_sdk::{token::TokenClient, Address, BytesN, Env, Vec};

use crate::events::{Bought, CashedIn, Joined};
use crate::store;
use crate::types::{Book, Error, Key, Person, Totals};

const MAX_STAMPS: u32 = 1_000;
const MAX_PEOPLE: u32 = 12;

pub fn admit(env: &Env, officer: &Address, members: Vec<Address>) -> Result<(), Error> {
    if !store::officers(env).contains(officer) {
        return Err(Error::NotOfficer);
    }
    for member in members {
        store::save(env, &Key::Admitted(member), &true);
    }
    Ok(())
}

pub fn can_join(env: &Env, member: &Address) -> bool {
    let admitted = env.storage().persistent().has(&Key::Admitted(member.clone()));
    (admitted || store::officers(env).contains(member)) && store::book(env, member).is_err()
}

pub fn open(env: &Env, member: &Address, stamps: u32, seals: Vec<BytesN<32>>) -> Result<Book, Error> {
    if store::book(env, member).is_ok() {
        return Err(Error::AlreadyMember);
    }
    if !can_join(env, member) {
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
    if book.until < totals.funerals {
        // The book gave nothing to at least one funeral, so waiting starts again.
        let now = env.ledger().timestamp();
        for i in 0..book.people.len() {
            let person = book.people.get_unchecked(i);
            book.people.set(i, Person { since: now, ..person });
        }
        book.from = totals.funerals;
        book.until = totals.funerals;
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

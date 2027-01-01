//! Membership: opening a book, buying stamps and taking money out after a notice.
use soroban_sdk::{token::TokenClient, Address, Bytes, BytesN, Env, Vec};

use crate::events::{Bought, Collected, Joined, NoticeCancelled, NoticeGiven};
use crate::store;
use crate::types::{Book, Error, Key, Notice, Person, Rules, Stretch, Totals};

const MAX_STAMPS: u32 = 1_000;
const MAX_PEOPLE: u32 = 12;
/// In bytes. Enough for the names, birth dates and salts of 12 people.
const MAX_NAMES: u32 = 3_000;
/// Stretches of cover a book remembers. Each one more takes a funeral that empties it.
const MAX_PAST: u32 = 6;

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

pub fn open(
    env: &Env,
    member: &Address,
    stamps: u32,
    seals: Vec<BytesN<32>>,
    names: Bytes,
) -> Result<Book, Error> {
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
        past: Vec::new(env),
        notice: Notice::default(),
        people: Vec::new(env),
        names: short(names)?,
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
    if book.given_notice().is_some() {
        if book.notice.keep == 0 {
            return Err(Error::Leaving);
        }
        // New stamps are meant to stay, whoever bought them.
        book.notice.keep += stamps;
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

/// Asks for money back. All stamps above `keep` can be collected once the
/// notice is over. Until then they stay in the count, so nobody who hears of a
/// death can take a stamp out before the funeral is paid.
pub fn give_notice(env: &Env, owner: &Address, id: &Address, keep: u32) -> Result<Book, Error> {
    let mut book = owned(env, owner, id)?;
    let left = stamps_left(&store::totals(env), &book);
    if must_collect(env, &book, left) {
        return Err(Error::NoticeOver);
    }
    if keep >= left {
        return Err(Error::NotEnoughStamps);
    }
    let ends = env.ledger().timestamp() + store::rules(env).notice;
    book.notice = Notice { keep, ends };
    store::save(env, &Key::Book(id.clone()), &book);
    NoticeGiven {
        book: id.clone(),
        keep,
        ends,
    }
    .publish(env);
    Ok(book)
}

/// Possible only while the notice runs. Its end is the end of the cover, and
/// nobody can take that back when a death makes them wish to.
pub fn cancel_notice(env: &Env, owner: &Address, id: &Address) -> Result<Book, Error> {
    let mut book = owned(env, owner, id)?;
    let Notice { ends, .. } = book.given_notice().ok_or(Error::NoNotice)?;
    if *ends <= env.ledger().timestamp() {
        return Err(Error::NoticeOver);
    }
    book.notice = Notice::default();
    store::save(env, &Key::Book(id.clone()), &book);
    NoticeCancelled { book: id.clone() }.publish(env);
    Ok(book)
}

/// Pays the owner what the notice was for, less the stamps funerals used since.
pub fn collect(env: &Env, owner: &Address, id: &Address) -> Result<Book, Error> {
    let mut book = owned(env, owner, id)?;
    let mut totals = store::totals(env);
    let Notice { keep, ends } = book.given_notice().cloned().ok_or(Error::NoNotice)?;
    let now = env.ledger().timestamp();
    if now < ends {
        return Err(Error::NoticeRunning);
    }
    let rules = store::rules(env);
    // A claim approved after the end of the notice holds this money no longer, or
    // one claim after another could hold it forever.
    if now < totals.held_until.min(ends + hold(&rules)) {
        return Err(Error::Held);
    }
    book.notice = Notice::default();
    let stamps = stamps_left(&totals, &book).saturating_sub(keep);
    if keep == 0 && (stamps > 0 || store::turn(env, book.until).paid_at > ends) {
        book.emptied = ends;
    }
    move_end(env, &mut totals, &mut book, -(stamps as i64));
    save(env, &totals, id, &book);
    Collected {
        book: id.clone(),
        stamps,
    }
    .publish(env);
    TokenClient::new(env, &rules.token).transfer(
        &env.current_contract_address(),
        &book.owner,
        &(rules.stamp * stamps as i128),
    );
    Ok(book)
}

/// How long nobody can collect after a claim is approved: the time to object,
/// and as long again for somebody to send the payment.
pub fn hold(rules: &Rules) -> u64 {
    2 * rules.window
}

pub fn add_person(
    env: &Env,
    owner: &Address,
    id: &Address,
    seal: BytesN<32>,
    names: Bytes,
) -> Result<Book, Error> {
    let mut book = owned(env, owner, id)?;
    cover(env, &mut book, seal)?;
    book.names = short(names)?;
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

/// When the present stretch of cover ended, if it has: the book ran out, or a
/// notice to leave is over.
pub fn cover_ended(env: &Env, totals: &Totals, book: &Book) -> Option<u64> {
    let left_at = match book.given_notice() {
        Some(Notice { keep: 0, ends }) if *ends <= env.ledger().timestamp() => Some(*ends),
        _ => None,
    };
    if stamps_left(totals, book) > 0 {
        return left_at;
    }
    let ran_out_at = match book.emptied {
        0 => store::turn(env, book.until).paid_at,
        emptied => emptied,
    };
    Some(ran_out_at.min(left_at.unwrap_or(u64::MAX)))
}

/// A notice is over and there is money to hand back.
fn must_collect(env: &Env, book: &Book, left: u32) -> bool {
    let now = env.ledger().timestamp();
    book.given_notice()
        .is_some_and(|notice| notice.ends <= now && notice.keep < left)
}

/// Starts a new stretch of cover in an empty book. The one that ended is kept,
/// so that a death during it can still be reported.
fn resume(env: &Env, totals: &Totals, book: &mut Book) {
    let now = env.ledger().timestamp();
    let ended = cover_ended(env, totals, book).unwrap_or(now);
    // Someone who gave to every funeral so far, and fills the book again soon,
    // does not have to wait again. After that, they could be waiting for a death.
    let soon = now < ended.saturating_add(store::rules(env).notice);
    let gave_to_all = book.until == totals.funerals && ended == store::turn(env, book.until).paid_at && soon;
    let mut since = Vec::new(env);
    for i in 0..book.people.len() {
        let mut person = book.people.get_unchecked(i);
        since.push_back(person.since);
        if !gave_to_all {
            person.since = now;
            book.people.set(i, person);
        }
    }
    if book.past.len() == MAX_PAST {
        book.past.pop_front();
    }
    book.past.push_back(Stretch {
        from: book.resumed,
        to: ended,
        since,
    });
    book.notice = Notice::default();
    if !gave_to_all {
        book.from = totals.funerals;
    }
    book.until = totals.funerals;
    book.resumed = now;
    book.emptied = 0;
}

fn short(names: Bytes) -> Result<Bytes, Error> {
    if names.len() > MAX_NAMES {
        return Err(Error::NamesTooLong);
    }
    Ok(names)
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
    book.until = u32::try_from(book.until as i64 + change).unwrap();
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

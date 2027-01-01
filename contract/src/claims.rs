//! A death: reported, approved by officers, open to objection, then paid.
use soroban_sdk::{token::TokenClient, vec, Address, Env};

use crate::books;
use crate::events::{Approved, Objected, OfficerReplaced, Paid, Reported};
use crate::store;
use crate::types::{
    Book, Claim, Due, Error, Key, Notice, Payout, Person, Report, Rules, Stage, Stretch, Totals,
};

/// A member's own reports of one death. Officers can report again after that.
const MAX_REPORTS: u32 = 5;
/// In a large society one family in ten has to object, or a handful could stop every funeral.
const ONE_IN: u32 = 10;

pub fn report(env: &Env, reporter: &Address, report: Report) -> Result<u32, Error> {
    let mut book = store::book(env, &report.book)?;
    let is_officer = store::officers(env).contains(reporter);
    if book.owner != *reporter && !is_officer {
        return Err(Error::NotReporter);
    }
    if report.director_fee < 0 {
        return Err(Error::BadFee);
    }
    let society = env.current_contract_address();
    if report.director == society || report.family == society {
        return Err(Error::BadPayee);
    }
    let mut person = unburied(&book, report.person)?;
    let mut totals = store::totals(env);
    check_cover(env, &totals, &book, report.person, report.died)?;
    if !is_officer {
        if person.reports == MAX_REPORTS {
            return Err(Error::TooManyReports);
        }
        person.reports += 1;
        book.people.set(report.person, person);
        store::save(env, &Key::Book(report.book.clone()), &book);
    }

    let id = totals.claims;
    totals.claims += 1;
    store::set(env, &Key::Totals, &totals);
    Reported {
        book: report.book.clone(),
        claim: id,
        reporter: reporter.clone(),
    }
    .publish(env);
    let claim = Claim {
        report,
        approvals: vec![env],
        objections: vec![env],
        stage: Stage::Reported,
    };
    store::save(env, &Key::Claim(id), &claim);
    Ok(id)
}

pub fn approve(env: &Env, officer: &Address, id: u32) -> Result<Claim, Error> {
    let mut claim = store::claim(env, id)?;
    let officers = store::officers(env);
    if !officers.contains(officer) {
        return Err(Error::NotOfficer);
    }
    if claim.stage != Stage::Reported {
        return Err(Error::ClaimClosed);
    }
    let book = store::book(env, &claim.report.book)?;
    let Report { director, family, .. } = &claim.report;
    if [&book.owner, &claim.report.book, director, family].contains(&officer) {
        return Err(Error::OwnClaim);
    }
    if claim.approvals.contains(officer) {
        return Err(Error::AlreadyAnswered);
    }
    claim.approvals.push_back(officer.clone());
    let rules = store::rules(env);
    if store::standing(&officers, &claim.approvals) >= rules.approvals {
        let now = env.ledger().timestamp();
        claim.stage = Stage::Approved(now);
        // A report alone holds nobody's money, or one false report could lock the society.
        let mut totals = store::totals(env);
        totals.held_until = totals.held_until.max(now + books::hold(&rules));
        store::set(env, &Key::Totals, &totals);
    }
    store::save(env, &Key::Claim(id), &claim);
    Approved {
        claim: id,
        officer: officer.clone(),
    }
    .publish(env);
    Ok(claim)
}

pub fn object(env: &Env, owner: &Address, book_id: &Address, id: u32) -> Result<Claim, Error> {
    let mut claim = store::claim(env, id)?;
    let rules = store::rules(env);
    let now = env.ledger().timestamp();
    let book = books::owned(env, owner, book_id)?;
    // Somebody whose own family it is about can stop it until it is paid.
    let theirs = claim.report.book == *book_id;
    let open = match claim.stage {
        Stage::Reported => true,
        Stage::Approved(at) => theirs || now < at + rules.window,
        Stage::Stopped | Stage::Paid(_) => false,
    };
    if !open {
        return Err(Error::ClaimClosed);
    }
    let totals = store::totals(env);
    let waited = book
        .people
        .iter()
        .any(|person| person.since + rules.waiting <= now);
    if !theirs && (!waited || books::cover_ended(env, &totals, &book).is_some()) {
        return Err(Error::CannotObject);
    }
    if claim.objections.contains(book_id) {
        return Err(Error::AlreadyAnswered);
    }
    claim.objections.push_back(book_id.clone());
    if theirs || claim.objections.len() >= objections_needed(&rules, &totals) {
        claim.stage = Stage::Stopped;
    }
    store::save(env, &Key::Claim(id), &claim);
    Objected {
        claim: id,
        book: book_id.clone(),
    }
    .publish(env);
    Ok(claim)
}

pub fn objections_needed(rules: &Rules, totals: &Totals) -> u32 {
    rules.objections.max(totals.active.div_ceil(ONE_IN))
}

pub fn pay(env: &Env, id: u32) -> Result<Payout, Error> {
    let mut claim = store::claim(env, id)?;
    let rules = store::rules(env);
    let mut totals = store::totals(env);
    let mut payout = match claim.stage {
        Stage::Reported => return Err(Error::NotApproved),
        Stage::Stopped => return Err(Error::ClaimClosed),
        Stage::Paid(payout) => payout,
        Stage::Approved(at) if env.ledger().timestamp() < at + rules.window => {
            return Err(Error::WindowOpen);
        }
        Stage::Approved(_) => use_stamps(env, &rules, &mut totals, id, &claim.report)?,
    };
    for (due, to) in [
        (&mut payout.director, &claim.report.director),
        (&mut payout.family, &claim.report.family),
    ] {
        send(env, &rules, &mut totals, due, to);
    }
    claim.stage = Stage::Paid(payout.clone());
    store::save(env, &Key::Claim(id), &claim);
    store::set(env, &Key::Totals, &totals);
    Ok(payout)
}

pub fn replace_officer(env: &Env, officer: &Address, old: Address, new: Address) -> Result<bool, Error> {
    let mut officers = store::officers(env);
    if !officers.contains(officer) {
        return Err(Error::NotOfficer);
    }
    let seat = officers.first_index_of(&old).ok_or(Error::BadReplacement)?;
    if officers.contains(&new) {
        return Err(Error::BadReplacement);
    }
    let key = Key::Vote(old.clone(), new.clone());
    let mut votes = store::votes(env, &key);
    if votes.contains(officer) {
        return Err(Error::AlreadyAnswered);
    }
    votes.push_back(officer.clone());
    // Votes from people who have since left office do not count.
    if store::standing(&officers, &votes) < store::rules(env).approvals {
        store::save(env, &key, &votes);
        return Ok(false);
    }
    env.storage().persistent().remove(&key);
    officers.set(seat, new.clone());
    store::set(env, &Key::Officers, &officers);
    OfficerReplaced { old, new }.publish(env);
    Ok(true)
}

/// Takes one stamp from every live book and divides the money.
fn use_stamps(
    env: &Env,
    rules: &Rules,
    totals: &mut Totals,
    id: u32,
    report: &Report,
) -> Result<Payout, Error> {
    let mut book = store::book(env, &report.book)?;
    let person = unburied(&book, report.person)?;
    if totals.active == 0 {
        return Err(Error::NothingToPay);
    }
    let members = totals.active;
    let amount = rules.stamp * members as i128;
    let director = report.director_fee.min(amount);

    totals.funerals += 1;
    totals.stamps -= members as u64;
    totals.unsent += amount;
    let mut turn = store::turn(env, totals.funerals);
    turn.paid_at = env.ledger().timestamp();
    totals.active -= turn.last_stamps;
    store::save(env, &Key::Turn(totals.funerals), &turn);

    book.people.set(
        report.person,
        Person {
            buried: true,
            ..person
        },
    );
    if report.person == 0 {
        // The holder has died. The stamps they left belong to the family.
        book.owner = report.family.clone();
        // They never asked to leave. A notice that is over has ended the cover already.
        if book.notice.ends > env.ledger().timestamp() {
            book.notice = Notice::default();
        }
    }
    store::save(env, &Key::Book(report.book.clone()), &book);
    Paid {
        claim: id,
        funeral: totals.funerals,
        members,
        amount,
    }
    .publish(env);
    Ok(Payout {
        funeral: totals.funerals,
        members,
        director: Due {
            amount: director,
            sent: director == 0,
        },
        family: Due {
            amount: amount - director,
            sent: amount == director,
        },
    })
}

/// Sends one share. If the account cannot receive it, the share stays due, so
/// one closed account never holds back the other payment.
fn send(env: &Env, rules: &Rules, totals: &mut Totals, due: &mut Due, to: &Address) {
    if due.sent {
        return;
    }
    let token = TokenClient::new(env, &rules.token);
    let sent = token.try_transfer(&env.current_contract_address(), to, &due.amount);
    if matches!(sent, Ok(Ok(()))) {
        due.sent = true;
        totals.unsent -= due.amount;
    }
}

fn unburied(book: &Book, index: u32) -> Result<Person, Error> {
    let person = book.people.get(index).ok_or(Error::NoPerson)?;
    if person.buried {
        return Err(Error::AlreadyPaid);
    }
    Ok(person)
}

/// The person must have been covered on the day they died, even if the book
/// has run out or been filled again since.
fn check_cover(env: &Env, totals: &Totals, book: &Book, person: u32, died: u64) -> Result<(), Error> {
    if died > env.ledger().timestamp() {
        return Err(Error::BadDate);
    }
    let waiting = store::rules(env).waiting;
    let covered_before = book.past.iter().any(|Stretch { from, to, since }| {
        (from..to).contains(&died) && since.get(person).is_some_and(|since| died >= since + waiting)
    });
    if covered_before {
        return Ok(());
    }
    if died < book.people.get_unchecked(person).since + waiting {
        return Err(Error::StillWaiting);
    }
    let ended = books::cover_ended(env, totals, book).unwrap_or(u64::MAX);
    if died < book.resumed || died >= ended {
        return Err(Error::BookEmpty);
    }
    Ok(())
}

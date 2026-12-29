use soroban_sdk::{vec, Vec};

use super::{World, STAMP, WAITING};
use crate::Error;

#[test]
fn stamps_are_paid_for_and_counted() {
    let w = World::new();
    let member = w.member(4);
    assert_eq!(w.token.balance(&w.society.address), 4 * STAMP);
    assert_eq!(w.token.balance(&member), 96 * STAMP);
    let totals = w.society.totals();
    assert_eq!((totals.books, totals.active, totals.stamps), (1, 1, 4));
    assert_eq!(w.society.roster(&0), vec![&w.env, member]);
}

#[test]
fn unused_stamps_turn_back_into_money() {
    let w = World::new();
    let member = w.member(4);
    w.society.cash_in(&member, &member, &3);
    assert_eq!(w.stamps_left(&member), 1);
    assert_eq!(w.society.totals().active, 1);
    w.society.cash_in(&member, &member, &1);
    assert_eq!(w.society.totals().active, 0);
    assert_eq!(w.token.balance(&member), 100 * STAMP);
    let more = w.society.try_cash_in(&member, &member, &1);
    assert_eq!(more, Err(Ok(Error::NotEnoughStamps)));
}

#[test]
fn a_relative_abroad_can_buy_stamps_but_not_cash_them_in() {
    let w = World::new();
    let mother = w.member(1);
    let son = w.member(1);
    w.society.buy_stamps(&son, &mother, &5);
    assert_eq!(w.stamps_left(&mother), 6);
    assert_eq!(w.token.balance(&son), 94 * STAMP);
    assert_eq!(w.society.try_cash_in(&son, &mother, &5), Err(Ok(Error::NotOwner)));
}

#[test]
fn a_stamp_is_used_at_each_funeral_until_the_book_is_empty() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(3));
    w.wait(WAITING);
    w.funeral(&long, 1);
    assert_eq!((w.stamps_left(&short), w.stamps_left(&long)), (0, 2));
    assert_eq!(w.society.totals().active, 1);
}

#[test]
fn topping_up_before_missing_a_funeral_keeps_the_waiting_period() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    let since = w.society.book(&short).people.get_unchecked(0).since;
    w.wait(WAITING);
    w.funeral(&long, 1);
    w.society.buy_stamps(&short, &short, &1);
    assert_eq!(w.society.book(&short).people.get_unchecked(0).since, since);
    w.society.report(&short, &w.death(&short, 1));
}

#[test]
fn missing_a_funeral_starts_the_waiting_period_again() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    w.wait(WAITING);
    w.funeral(&long, 1);
    w.funeral(&long, 0);
    w.society.buy_stamps(&short, &short, &2);
    assert_eq!(w.stamps_left(&short), 2);
    assert_eq!((w.society.book(&short).from, w.society.book(&long).from), (2, 0));
    let early = w.society.try_report(&short, &w.death(&short, 1));
    assert_eq!(early, Err(Ok(Error::StillWaiting)));
    w.wait(WAITING);
    w.society.report(&short, &w.death(&short, 1));
}

#[test]
fn a_new_relative_has_their_own_waiting_period() {
    let w = World::new();
    let member = w.member(2);
    w.wait(WAITING);
    w.society.add_person(&member, &member, &w.seal(3));
    let early = w.society.try_report(&member, &w.death(&member, 2));
    assert_eq!(early, Err(Ok(Error::StillWaiting)));
    w.society.report(&member, &w.death(&member, 1));
}

#[test]
fn only_people_two_officers_admitted_can_join() {
    let w = World::new();
    let (stranger, officer) = (w.someone(), &w.officers[1]);
    let seals = vec![&w.env, w.seal(1)];
    for who in [&stranger, officer] {
        w.mint.mint(who, &(STAMP * 9));
    }
    assert_eq!(
        w.society.try_join(&stranger, &1, &seals),
        Err(Ok(Error::NotAdmitted))
    );
    let own = w.society.try_admit(&stranger, &vec![&w.env, stranger.clone()]);
    assert_eq!(own, Err(Ok(Error::NotOfficer)));

    // One officer is not enough, however often they try.
    for _ in 0..2 {
        w.society.admit(&w.officers[0], &vec![&w.env, stranger.clone()]);
    }
    assert_eq!(w.society.admissions_needed(&stranger), 1);
    assert_eq!(
        w.society.try_join(&stranger, &1, &seals),
        Err(Ok(Error::NotAdmitted))
    );
    w.society.admit(&w.officers[1], &vec![&w.env, stranger.clone()]);
    w.society.join(&stranger, &1, &seals);
    // Officers belong to the society from the start.
    w.society.join(officer, &1, &seals);
}

#[test]
fn refuses_books_that_make_no_sense() {
    let w = World::new();
    let member = w.member(1);
    let other = w.someone();
    w.admit(&other);
    w.mint.mint(&other, &(STAMP * 2_000));
    let one = vec![&w.env, w.seal(1)];
    let nobody = Vec::new(&w.env);
    let many = Vec::from_iter(&w.env, (0..13).map(|n| w.seal(n)));
    let join = |who, stamps, people| w.society.try_join(who, &stamps, people).err().unwrap().unwrap();
    assert_eq!(join(&member, 1, &one), Error::AlreadyMember);
    assert_eq!(join(&other, 0, &one), Error::BadStampCount);
    assert_eq!(join(&other, 1_001, &one), Error::BadStampCount);
    assert_eq!(join(&other, 1, &nobody), Error::BadPeople);
    assert_eq!(join(&other, 1, &many), Error::BadPeople);
    assert_eq!(
        join(&other, 1, &vec![&w.env, w.seal(1), w.seal(1)]),
        Error::AlreadyCovered
    );
}

#[test]
fn the_roster_continues_on_a_new_page() {
    let w = World::new();
    for _ in 0..101 {
        w.member(1);
    }
    assert_eq!(w.society.roster(&0).len(), 100);
    assert_eq!(w.society.roster(&1).len(), 1);
    assert_eq!(w.society.roster(&2).len(), 0);
}

#[test]
fn an_empty_book_cannot_be_filled_after_a_death() {
    let w = World::new();
    let member = w.member(2);
    w.wait(WAITING);
    w.society.cash_in(&member, &member, &2);
    w.wait(10);
    let death = w.death(&member, 1);
    w.wait(10);
    w.society.buy_stamps(&member, &member, &1);
    let late = w.society.try_report(&member, &death);
    assert_eq!(late, Err(Ok(Error::StillWaiting)));
}

#[test]
fn a_death_between_the_last_stamp_and_the_next_does_not_count() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    w.wait(WAITING);
    w.funeral(&long, 1);
    w.wait(10);
    let death = w.death(&short, 1);
    w.wait(10);
    // No waiting period, because this book gave to every funeral so far.
    w.society.buy_stamps(&short, &short, &1);
    let gap = w.society.try_report(&short, &death);
    assert_eq!(gap, Err(Ok(Error::BookEmpty)));
    w.society.report(&short, &w.death(&short, 1));
}

#[test]
fn filling_an_empty_book_does_not_erase_the_cover_before() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    w.wait(WAITING);
    let covered = w.death(&short, 1);
    w.funeral(&long, 1);
    w.funeral(&long, 0);
    // Somebody else tops up the book before the family reports the death.
    w.society.buy_stamps(&long, &short, &1);
    w.society.report(&short, &covered);
}

use proptest::prelude::*;
use soroban_sdk::{vec, Bytes, Vec};

use super::{World, NOTICE, STAMP, WAITING, WINDOW};
use crate::{Error, Report};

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
fn a_relative_abroad_can_buy_stamps_but_not_take_them_back() {
    let w = World::new();
    let mother = w.member(1);
    let son = w.member(1);
    w.society.buy_stamps(&son, &mother, &5);
    assert_eq!(w.stamps_left(&mother), 6);
    assert_eq!(w.token.balance(&son), 94 * STAMP);
    assert_eq!(
        w.society.try_give_notice(&son, &mother, &1),
        Err(Ok(Error::NotOwner))
    );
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
    w.society.add_person(&member, &member, &w.seal(3), &w.names());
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
        w.society.try_join(&stranger, &1, &seals, &w.names()),
        Err(Ok(Error::NotAdmitted))
    );
    let own = w.society.try_admit(&stranger, &vec![&w.env, stranger.clone()]);
    assert_eq!(own, Err(Ok(Error::NotOfficer)));

    assert_eq!(w.society.admissions_needed(&stranger), 2);
    // One officer is not enough, however often they try.
    for _ in 0..2 {
        w.society.admit(&w.officers[0], &vec![&w.env, stranger.clone()]);
    }
    assert_eq!(w.society.admissions_needed(&stranger), 1);
    assert_eq!(
        w.society.try_join(&stranger, &1, &seals, &w.names()),
        Err(Ok(Error::NotAdmitted))
    );
    w.society.admit(&w.officers[1], &vec![&w.env, stranger.clone()]);
    w.society.join(&stranger, &1, &seals, &w.names());
    // Officers belong to the society from the start.
    w.society.join(officer, &1, &seals, &w.names());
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
    let join = |who, stamps, people| {
        w.society
            .try_join(who, &stamps, people, &w.names())
            .err()
            .unwrap()
            .unwrap()
    };
    assert_eq!(join(&member, 1, &one), Error::AlreadyMember);
    assert_eq!(join(&other, 0, &one), Error::BadStampCount);
    assert_eq!(join(&other, 1_001, &one), Error::BadStampCount);
    assert_eq!(join(&other, 1, &nobody), Error::BadPeople);
    assert_eq!(join(&other, 1, &many), Error::BadPeople);
    assert_eq!(
        join(&other, 1, &vec![&w.env, w.seal(1), w.seal(1)]),
        Error::AlreadyCovered
    );
    // The largest number that is allowed.
    assert_eq!(w.society.join(&other, &1_000, &one, &w.names()).until, 1_000);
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
    w.leave(&member);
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

#[test]
fn a_death_while_waiting_does_not_count_after_the_book_was_filled_again() {
    let w = World::new();
    let old = w.member(3);
    w.wait(WAITING);
    let new = w.member(1);
    let early = w.death(&new, 1);
    w.funeral(&old, 1);
    // That was the only stamp, so this fills an empty book.
    w.society.buy_stamps(&new, &new, &2);
    let refused = w.society.try_report(&new, &early);
    assert_eq!(refused, Err(Ok(Error::StillWaiting)));
}

#[test]
fn a_gap_never_becomes_cover_however_often_the_book_is_filled() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(9));
    w.wait(WAITING);
    w.funeral(&long, 1);
    w.wait(100);
    let gap = w.death(&short, 1);
    w.wait(100);
    w.society.buy_stamps(&short, &short, &1);
    w.leave(&short);
    w.society.buy_stamps(&short, &short, &1);
    let report = w.society.try_report(&short, &gap);
    assert_eq!(report, Err(Ok(Error::StillWaiting)));
}

#[test]
fn refilling_long_after_the_last_funeral_starts_the_waiting_period_again() {
    let w = World::new();
    let (soon, late, long) = (w.member(1), w.member(1), w.member(9));
    w.wait(WAITING);
    w.funeral(&long, 1);
    w.wait(NOTICE - 1);
    w.society.buy_stamps(&soon, &soon, &1);
    w.wait(1);
    w.society.buy_stamps(&late, &late, &1);
    w.society.report(&soon, &w.death(&soon, 1));
    let report = w.society.try_report(&late, &w.death(&late, 1));
    assert_eq!(report, Err(Ok(Error::StillWaiting)));
}

#[test]
fn keeps_encrypted_names_but_not_a_whole_file() {
    let w = World::new();
    let member = w.member(1);
    assert_eq!(w.society.book(&member).names, w.names());
    let more = Bytes::from_array(&w.env, &[8; 200]);
    w.society.add_person(&member, &member, &w.seal(3), &more);
    assert_eq!(w.society.book(&member).names, more);
    let longest = Bytes::from_array(&w.env, &[8; 3_000]);
    w.society.add_person(&member, &member, &w.seal(5), &longest);
    let file = Bytes::from_array(&w.env, &[8; 3_001]);
    let refused = w.society.try_add_person(&member, &member, &w.seal(4), &file);
    assert_eq!(refused, Err(Ok(Error::NamesTooLong)));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(400))]

    /// Whatever a member does, a day without cover is never paid for.
    #[test]
    fn a_day_without_cover_stays_without_cover(
        steps in prop::collection::vec((0..7u8, 0..2usize, 1..3u32, 0..5usize), 1..40),
    ) {
        let w = World::new();
        let books = [w.member(1), w.member(2)];
        let other = w.member(50);
        let mut bare_days = std::vec![];
        for (action, b, n, pause) in steps {
            let book = &books[b];
            match action {
                0 => drop(w.society.try_buy_stamps(book, book, &n)),
                1 => drop(w.society.try_give_notice(book, book, &(n - 1))),
                2 => drop(w.society.try_cancel_notice(book, book)),
                3 => drop(w.society.try_collect(book, book)),
                4 if w.society.try_report(&other, &w.death(&other, n - 1)).is_ok() => {
                    let claim = w.society.totals().claims - 1;
                    w.approve(claim);
                    w.wait(WINDOW);
                    w.society.pay(&claim);
                }
                _ => w.wait([10, WINDOW, NOTICE, NOTICE + 7, WAITING][pause]),
            }
            let now = w.now();
            for book in &books {
                let left = w.society.book(book).given_notice().is_some_and(|n| n.keep == 0 && n.ends <= now);
                if left || w.stamps_left(book) == 0 {
                    bare_days.push((book, now));
                }
            }
            w.wait(1);
            for (book, day) in &bare_days {
                let report = Report { died: *day, ..w.death(book, 1) };
                prop_assert!(w.society.try_report(&w.officers[0], &report).is_err());
            }
        }
    }
}

#[test]
fn a_death_counts_although_the_book_ran_out_twice_since() {
    let w = World::new();
    let (small, big) = (w.member(1), w.member(9));
    w.wait(WAITING);
    let death = w.death(&small, 1);
    w.wait(1);
    let stranger = w.someone();
    w.mint.mint(&stranger, &(2 * STAMP));
    for person in [1, 0] {
        w.funeral(&big, person);
        w.society.buy_stamps(&stranger, &small, &1);
    }
    w.society.report(&small, &death);
}

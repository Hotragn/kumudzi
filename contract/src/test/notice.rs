//! Taking money out. Nobody who hears of a death can leave before it is paid.
use proptest::prelude::*;

use super::{World, NOTICE, STAMP, WAITING, WINDOW};
use crate::{Error, Notice};

#[test]
fn stamps_turn_back_into_money_after_the_notice() {
    let w = World::new();
    let member = w.member(4);
    let book = w.society.give_notice(&member, &member, &1);
    assert_eq!(
        book.notice,
        Notice {
            keep: 1,
            ends: w.now() + NOTICE
        }
    );
    assert_eq!(
        (w.stamps_left(&member), w.token.balance(&member)),
        (4, 96 * STAMP)
    );
    w.wait(NOTICE - 1);
    assert_eq!(w.society.try_collect(&member), Err(Ok(Error::NoticeRunning)));
    w.wait(1);
    w.society.collect(&member);
    assert_eq!(
        (w.stamps_left(&member), w.token.balance(&member)),
        (1, 99 * STAMP)
    );
    assert_eq!(w.society.try_collect(&member), Err(Ok(Error::NoNotice)));
    w.leave(&member);
    assert_eq!(w.society.totals().active, 0);
    assert_eq!(w.token.balance(&member), 100 * STAMP);
    let empty = w.society.try_give_notice(&member, &member, &0);
    assert_eq!(empty, Err(Ok(Error::NotEnoughStamps)));
}

#[test]
fn a_rush_to_leave_after_a_death_does_not_shrink_the_payment() {
    let w = World::new();
    let members: std::vec::Vec<_> = (0..8).map(|_| w.member(2)).collect();
    w.wait(WAITING);
    let death = w.death(&members[0], 1);
    // Everybody else hears of it before the family has reported anything.
    for member in &members[1..] {
        w.society.give_notice(member, member, &0);
    }
    let claim = w.society.report(&members[0], &death);
    w.approve(claim);
    w.wait(WINDOW);
    assert_eq!(w.society.pay(&claim).members, 8);
    w.wait(NOTICE - WINDOW);
    for member in &members[1..] {
        w.society.collect(member);
        // One stamp went to the funeral, the other one came back.
        assert_eq!(w.token.balance(member), 99 * STAMP);
    }
}

#[test]
fn a_funeral_during_the_notice_never_eats_the_stamps_that_stay() {
    let w = World::new();
    let (saver, other) = (w.member(5), w.member(5));
    w.wait(WAITING);
    w.society.give_notice(&saver, &saver, &3);
    w.funeral(&other, 1);
    w.wait(NOTICE);
    w.society.collect(&saver);
    assert_eq!((w.stamps_left(&saver), w.token.balance(&saver)), (3, 96 * STAMP));
    w.society.give_notice(&saver, &saver, &2);
    w.funeral(&other, 0);
    w.wait(NOTICE);
    w.society.collect(&saver);
    assert_eq!((w.stamps_left(&saver), w.token.balance(&saver)), (2, 96 * STAMP));
}

#[test]
fn anyone_can_finish_a_notice_but_only_the_owner_is_paid() {
    let w = World::new();
    let member = w.member(3);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE);
    w.env.mock_auths(&[]);
    w.society.collect(&member);
    assert_eq!(w.token.balance(&member), 100 * STAMP);
}

#[test]
fn a_leaving_member_is_covered_until_the_notice_ends_and_not_after() {
    let w = World::new();
    let member = w.member(3);
    w.wait(WAITING);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE - 1);
    let last_day = w.death(&member, 1);
    w.wait(1);
    // Waiting to collect does not keep the cover, so nobody can hold a finished
    // notice in reserve for the day somebody dies.
    let after = w.death(&member, 1);
    let report = |death| {
        w.society
            .try_report(&member, death)
            .map(|_| ())
            .map_err(|e| e.unwrap())
    };
    assert_eq!(report(&after), Err(Error::BookEmpty));
    assert_eq!(report(&last_day), Ok(()));
    w.wait(500);
    w.society.collect(&member);
    assert_eq!(report(&after), Err(Error::BookEmpty));
    assert_eq!(report(&last_day), Ok(()));
    w.society.buy_stamps(&member, &member, &1);
    let too_soon = w.death(&member, 1);
    assert_eq!(report(&too_soon), Err(Error::StillWaiting));
    assert_eq!(report(&last_day), Ok(()));
}

#[test]
fn a_finished_notice_cannot_be_taken_back_to_regain_cover() {
    let w = World::new();
    let member = w.member(3);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE);
    let cancel = w.society.try_cancel_notice(&member, &member);
    assert_eq!(cancel, Err(Ok(Error::NoticeOver)));
    let again = w.society.try_give_notice(&member, &member, &0);
    assert_eq!(again, Err(Ok(Error::NoticeOver)));
}

#[test]
fn a_member_who_changes_their_mind_in_time_stays_covered() {
    let w = World::new();
    let member = w.member(3);
    w.wait(WAITING);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE - 1);
    w.society.cancel_notice(&member, &member);
    w.wait(NOTICE);
    w.society.report(&member, &w.death(&member, 1));
    let none = w.society.try_cancel_notice(&member, &member);
    assert_eq!(none, Err(Ok(Error::NoNotice)));
}

#[test]
fn asking_again_starts_the_notice_again() {
    let w = World::new();
    let member = w.member(3);
    w.society.give_notice(&member, &member, &1);
    w.wait(NOTICE - 1);
    w.society.give_notice(&member, &member, &0);
    w.wait(1);
    assert_eq!(w.society.try_collect(&member), Err(Ok(Error::NoticeRunning)));
}

#[test]
fn a_gift_stays_in_the_book_and_a_leaving_book_takes_none() {
    let w = World::new();
    let (mother, son) = (w.member(4), w.member(1));
    w.society.give_notice(&mother, &mother, &1);
    w.society.buy_stamps(&son, &mother, &2);
    w.wait(NOTICE);
    w.society.collect(&mother);
    assert_eq!(
        (w.stamps_left(&mother), w.token.balance(&mother)),
        (3, 99 * STAMP)
    );
    w.society.give_notice(&mother, &mother, &0);
    let gift = w.society.try_buy_stamps(&son, &mother, &1);
    assert_eq!(gift, Err(Ok(Error::Leaving)));
}

#[test]
fn a_leaving_book_that_ran_out_is_not_covered_past_its_notice() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    w.wait(WAITING);
    w.society.give_notice(&short, &short, &0);
    w.wait(NOTICE);
    let after = w.death(&short, 1);
    w.wait(10);
    // This funeral still takes the last stamp, because nobody collected it.
    w.funeral(&long, 1);
    w.society.buy_stamps(&short, &short, &1);
    let book = w.society.book(&short);
    assert_eq!((book.given_notice(), w.stamps_left(&short)), (None, 1));
    let refused = w.society.try_report(&short, &after);
    assert_eq!(refused, Err(Ok(Error::StillWaiting)));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(150))]

    /// Whatever members do after a death, everyone who had not already asked
    /// to leave gives a stamp, as long as the payment comes within the notice.
    #[test]
    fn nobody_escapes_a_funeral_they_know_about(
        stamps in prop::collection::vec(1..4u32, 2..8),
        before in prop::collection::vec((any::<usize>(), 0..3u32, 0..NOTICE), 0..6),
        after in prop::collection::vec((any::<usize>(), 0..4u32, 0..3u32), 0..20),
        delay in 0..NOTICE - WINDOW,
    ) {
        let w = World::new();
        let books: std::vec::Vec<_> = stamps.iter().map(|n| w.member(*n)).collect();
        w.wait(WAITING);
        for (b, keep, pause) in before {
            let book = &books[b % books.len()];
            let _ = w.society.try_give_notice(book, book, &keep);
            w.wait(pause);
        }
        let covered = books.iter().position(|book| w.society.try_report(&w.officers[0], &w.death(book, 1)).is_ok());
        prop_assume!(covered.is_some());
        let bound = books
            .iter()
            .filter(|book| w.stamps_left(book) > 0 && w.society.book(book).given_notice().is_none_or(|n| n.keep > 0))
            .count() as u32;
        let steps = after.len() as u64 + 1;
        for (b, action, keep) in after {
            let book = &books[b % books.len()];
            match action {
                0 | 1 => drop(w.society.try_give_notice(book, book, &(keep * action))),
                2 => drop(w.society.try_cancel_notice(book, book)),
                _ => drop(w.society.try_collect(book)),
            }
            w.wait(delay / steps);
        }
        w.approve(0);
        w.wait(WINDOW);
        for book in &books {
            let _ = w.society.try_collect(book);
        }
        prop_assert!(w.society.pay(&0).members >= bound);
    }
}

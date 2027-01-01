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
    assert_eq!(
        w.society.try_collect(&member, &member),
        Err(Ok(Error::NoticeRunning))
    );
    w.wait(1);
    w.collect(&member);
    assert_eq!(
        (w.stamps_left(&member), w.token.balance(&member)),
        (1, 99 * STAMP)
    );
    assert_eq!(w.society.try_collect(&member, &member), Err(Ok(Error::NoNotice)));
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
        w.collect(member);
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
    w.collect(&saver);
    assert_eq!((w.stamps_left(&saver), w.token.balance(&saver)), (3, 96 * STAMP));
    w.society.give_notice(&saver, &saver, &2);
    w.funeral(&other, 0);
    w.wait(NOTICE);
    w.collect(&saver);
    assert_eq!((w.stamps_left(&saver), w.token.balance(&saver)), (2, 96 * STAMP));
}

#[test]
fn only_the_owner_can_collect() {
    let w = World::new();
    let (member, stranger) = (w.member(3), w.someone());
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE);
    assert_eq!(
        w.society.try_collect(&stranger, &member),
        Err(Ok(Error::NotOwner))
    );
    w.env.mock_auths(&[]);
    assert!(w.society.try_collect(&member, &member).is_err());
}

#[test]
fn a_holder_who_dies_after_asking_leaves_the_money_to_the_family() {
    let w = World::new();
    let (holder, _other) = (w.member(10), w.member(5));
    w.wait(WAITING);
    w.society.give_notice(&holder, &holder, &0);
    w.wait(NOTICE - WINDOW);
    let death = w.funeral(&holder, 0);
    let received = w.token.balance(&death.family);
    // The notice ended in the second the funeral was paid.
    w.wait(WINDOW);
    w.collect(&holder);
    assert_eq!(w.token.balance(&death.family) - received, 9 * STAMP);
    assert_eq!(w.token.balance(&holder), 90 * STAMP);
}

#[test]
fn a_family_does_not_inherit_the_wish_to_leave() {
    let w = World::new();
    let (holder, _other) = (w.member(10), w.member(5));
    w.wait(WAITING);
    w.society.give_notice(&holder, &holder, &0);
    let family = w.funeral(&holder, 0).family;
    w.wait(NOTICE);
    w.society.report(&family, &w.death(&holder, 1));
}

/// Seven of eight ask for everything as soon as they hear of a death.
fn payers_after_a_rush(notice: u64, until_approved: u64) -> u32 {
    let w = World::with_notice(notice);
    let members: std::vec::Vec<_> = (0..8).map(|_| w.member(2)).collect();
    w.wait(WAITING);
    let claim = w.society.report(&members[0], &w.death(&members[0], 1));
    for member in &members[1..] {
        w.society.give_notice(member, member, &0);
    }
    w.wait(until_approved);
    w.approve(claim);
    w.wait(WINDOW);
    for member in &members[1..] {
        let _ = w.society.try_collect(member, member);
    }
    w.society.pay(&claim).members
}

#[test]
fn a_death_confirmed_before_a_notice_ends_is_paid_in_full() {
    assert_eq!(payers_after_a_rush(2 * WINDOW, 1), 8);
    assert_eq!(payers_after_a_rush(NOTICE, NOTICE - 1), 8);
}

#[test]
fn a_report_that_nobody_confirms_holds_no_money() {
    let w = World::new();
    let (member, other) = (w.member(3), w.member(3));
    w.wait(WAITING);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE);
    let claim = w.society.report(&other, &w.death(&other, 1));
    w.society.approve(&w.officers[0], &claim);
    w.collect(&member);
}

#[test]
fn a_confirmed_death_holds_money_for_two_windows_at_most() {
    let w = World::new();
    let (member, other) = (w.member(3), w.member(3));
    w.wait(WAITING);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE);
    w.approve(w.society.report(&other, &w.death(&other, 1)));
    w.wait(2 * WINDOW - 1);
    let held = w.society.try_collect(&member, &member);
    assert_eq!(held, Err(Ok(Error::Held)));
    w.wait(1);
    w.collect(&member);
}

#[test]
fn one_claim_after_another_cannot_keep_a_leaver_in() {
    let w = World::new();
    let (leaver, other) = (w.member(3), w.member(3));
    w.wait(WAITING);
    w.society.give_notice(&leaver, &leaver, &0);
    w.wait(NOTICE);
    // Two officers approve a lie as often as it takes. The family stops each one at once.
    for _ in 0..2 {
        let claim = w.society.report(&w.officers[0], &w.death(&other, 1));
        w.approve(claim);
        w.society.object(&other, &other, &claim);
        w.wait(2 * WINDOW - 1);
    }
    w.collect(&leaver);
    assert_eq!(w.token.balance(&leaver), 100 * STAMP);
}

#[test]
fn a_member_whose_cover_is_over_cannot_stop_a_claim() {
    let w = World::new();
    let (member, other) = (w.member(5), w.member(5));
    w.wait(WAITING);
    w.society.give_notice(&member, &member, &0);
    w.wait(NOTICE);
    let claim = w.society.report(&other, &w.death(&other, 1));
    let objection = w.society.try_object(&member, &member, &claim);
    assert_eq!(objection, Err(Ok(Error::CannotObject)));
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
    w.collect(&member);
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
fn not_even_after_a_funeral_took_the_last_stamp() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    w.wait(WAITING);
    w.society.give_notice(&short, &short, &0);
    w.wait(NOTICE);
    let after = w.death(&short, 1);
    w.funeral(&long, 1);
    let cancel = w.society.try_cancel_notice(&short, &short);
    assert_eq!(cancel, Err(Ok(Error::NoticeOver)));
    let report = w.society.try_report(&short, &after);
    assert_eq!(report, Err(Ok(Error::BookEmpty)));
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
    assert_eq!(
        w.society.try_collect(&member, &member),
        Err(Ok(Error::NoticeRunning))
    );
}

#[test]
fn a_gift_stays_in_the_book_and_a_leaving_book_takes_none() {
    let w = World::new();
    let (mother, son) = (w.member(4), w.member(1));
    w.society.give_notice(&mother, &mother, &1);
    w.society.buy_stamps(&son, &mother, &2);
    w.wait(NOTICE);
    w.collect(&mother);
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

    /// Everyone who is covered when a death is confirmed gives to that funeral,
    /// whatever they do before and after, as long as it is paid within the hold.
    #[test]
    fn nobody_escapes_a_confirmed_death(
        stamps in prop::collection::vec(1..4u32, 2..8),
        before in prop::collection::vec((any::<usize>(), 0..4u32, 0..3u32, 0..NOTICE), 0..12),
        after in prop::collection::vec((any::<usize>(), 0..4u32, 0..3u32, 0..WINDOW), 0..12),
        late in 0..WINDOW,
    ) {
        let w = World::new();
        let grieving = w.member(4);
        let books: std::vec::Vec<_> = stamps.iter().map(|n| w.member(*n)).collect();
        w.wait(WAITING);
        let act = |b: usize, action: u32, keep: u32| {
            let book = &books[b % books.len()];
            match action {
                0 | 1 => drop(w.society.try_give_notice(book, book, &(keep * action))),
                2 => drop(w.society.try_cancel_notice(book, book)),
                _ => drop(w.society.try_collect(book, book)),
            }
        };
        for (b, action, keep, pause) in before {
            act(b, action, keep);
            w.wait(pause);
        }
        let claim = w.society.report(&grieving, &w.death(&grieving, 1));
        w.approve(claim);
        let now = w.now();
        let covered = 1 + books
            .iter()
            .filter(|book| {
                let notice = w.society.book(book).notice;
                let left = notice.ends > 0 && notice.keep == 0 && notice.ends <= now;
                w.stamps_left(book) > 0 && !left
            })
            .count() as u32;
        let paid_at = now + WINDOW + late;
        for (b, action, keep, pause) in after {
            act(b, action, keep);
            w.wait(pause.min(paid_at - w.now()));
        }
        w.wait(paid_at - w.now());
        for b in 0..books.len() {
            act(b, 3, 0);
        }
        prop_assert!(w.society.pay(&claim).members >= covered);
    }
}

#[test]
fn a_leaving_member_can_object_until_the_notice_ends() {
    let w = World::new();
    let (member, leaving) = (w.member(2), w.member(2));
    w.wait(WAITING);
    w.society.give_notice(&leaving, &leaving, &0);
    let claim = w.society.report(&w.officers[0], &w.death(&member, 1));
    w.society.object(&leaving, &leaving, &claim);
    assert_eq!(w.society.claim(&claim).objections.len(), 1);
}

#[test]
fn asks_again_when_funerals_used_all_that_was_coming_back() {
    let w = World::new();
    let member = w.member(3);
    w.wait(WAITING);
    w.society.give_notice(&member, &member, &2);
    w.funeral(&member, 1);
    w.wait(NOTICE);
    // Two stamps are left and two stay, so there is nothing to collect first.
    assert_eq!(w.society.give_notice(&member, &member, &1).notice.keep, 1);
}

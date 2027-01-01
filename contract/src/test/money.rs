//! Random histories. After every step the society must hold exactly what its
//! books say, and at the end every member must be able to leave with their money.
use proptest::prelude::*;
use soroban_sdk::Address;

use super::{World, NOTICE, STAMP, WAITING, WINDOW};
use crate::Stage;

#[derive(Clone, Debug)]
enum Step {
    Join(u32),
    Buy(usize, u32),
    GiveNotice(usize, u32),
    CancelNotice(usize),
    Collect(usize),
    Report(usize, u32),
    Object(usize, usize),
    Pay(usize),
    Wait(u64),
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        (1..6u32).prop_map(Step::Join),
        (any::<usize>(), 1..4u32).prop_map(|(b, n)| Step::Buy(b, n)),
        (any::<usize>(), 0..3u32).prop_map(|(b, n)| Step::GiveNotice(b, n)),
        any::<usize>().prop_map(Step::CancelNotice),
        any::<usize>().prop_map(Step::Collect),
        (any::<usize>(), 0..2u32).prop_map(|(b, p)| Step::Report(b, p)),
        (any::<usize>(), any::<usize>()).prop_map(|(b, c)| Step::Object(b, c)),
        any::<usize>().prop_map(Step::Pay),
        prop_oneof![Just(WINDOW), Just(NOTICE), Just(WAITING)].prop_map(Step::Wait),
    ]
}

fn check(w: &World, books: &[Address], paid_out: i128, paid_in: i128) {
    let totals = w.society.totals();
    let left: std::vec::Vec<u32> = books.iter().map(|b| w.stamps_left(b)).collect();
    let held = w.token.balance(&w.society.address);
    assert_eq!(totals.stamps, left.iter().map(|&n| n as u64).sum::<u64>());
    assert_eq!(totals.active as usize, left.iter().filter(|&&n| n > 0).count());
    assert_eq!(held, totals.stamps as i128 * STAMP + totals.unsent);
    assert_eq!(held, paid_in - paid_out);
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(300))]

    #[test]
    fn the_money_always_adds_up(steps in prop::collection::vec(step(), 1..60)) {
        let w = World::new();
        let mut books = std::vec![w.member(2), w.member(1)];
        let mut claims = 0usize;
        let (mut paid_in, mut paid_out) = (3 * STAMP, 0);
        for step in steps {
            match step {
                Step::Join(stamps) => {
                    books.push(w.member(stamps));
                    paid_in += stamps as i128 * STAMP;
                }
                Step::Buy(b, stamps) => {
                    let book = &books[b % books.len()];
                    let payer = w.someone();
                    w.mint.mint(&payer, &(stamps as i128 * STAMP));
                    let left = w.stamps_left(book);
                    let kept = w.society.book(book).given_notice().map(|notice| notice.keep);
                    let bought = w.society.try_buy_stamps(&payer, book, &stamps).is_ok();
                    prop_assert_eq!(bought, left == 0 || kept != Some(0));
                    if bought {
                        paid_in += stamps as i128 * STAMP;
                    }
                }
                Step::GiveNotice(b, keep) => {
                    let book = &books[b % books.len()];
                    let owner = w.society.book(book).owner;
                    let _ = w.society.try_give_notice(&owner, book, &keep);
                }
                Step::CancelNotice(b) => {
                    let book = &books[b % books.len()];
                    let owner = w.society.book(book).owner;
                    let _ = w.society.try_cancel_notice(&owner, book);
                }
                Step::Collect(b) => {
                    let book = &books[b % books.len()];
                    let left = w.stamps_left(book);
                    let notice = w.society.book(book).given_notice().cloned();
                    let held = w.society.totals().held_until;
                    let over = notice
                        .as_ref()
                        .is_some_and(|notice| notice.ends <= w.now() && held.min(notice.ends + 2 * WINDOW) <= w.now());
                    let owner = w.society.book(book).owner;
                    prop_assert_eq!(w.society.try_collect(&owner, book).is_ok(), over);
                    if over {
                        let back = left.saturating_sub(notice.unwrap().keep);
                        prop_assert_eq!(w.stamps_left(book), left - back);
                        paid_out += back as i128 * STAMP;
                    }
                }
                Step::Report(b, person) => {
                    let book = &books[b % books.len()];
                    if w.society.try_report(&w.officers[0], &w.death(book, person)).is_ok() {
                        w.approve(claims as u32);
                        claims += 1;
                    }
                }
                Step::Object(b, c) if claims > 0 => {
                    let book = &books[b % books.len()];
                    let owner = w.society.book(book).owner;
                    let _ = w.society.try_object(&owner, book, &((c % claims) as u32));
                }
                Step::Pay(c) if claims > 0 => {
                    let claim = (c % claims) as u32;
                    let already = matches!(w.society.claim(&claim).stage, Stage::Paid(_));
                    let live = w.society.totals().active;
                    if let Ok(Ok(payout)) = w.society.try_pay(&claim) {
                        if !already {
                            prop_assert_eq!(payout.members, live);
                            paid_out += live as i128 * STAMP;
                        }
                    }
                }
                Step::Wait(seconds) => w.wait(seconds),
                Step::Object(..) | Step::Pay(_) => {}
            }
            check(&w, &books, paid_out, paid_in);
        }
        // Whatever has happened, a member can always get out within one hold and one notice.
        w.wait(2 * WINDOW);
        for book in &books {
            if w.society.book(book).given_notice().is_some_and(|notice| notice.ends <= w.now()) {
                w.collect(book);
            }
            if w.stamps_left(book) > 0 {
                w.leave(book);
            }
        }
        prop_assert_eq!(w.token.balance(&w.society.address), 0);
    }
}

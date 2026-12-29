//! Random histories. After every step the society must hold exactly what its
//! books say, and at the end every member must be able to leave with their money.
use proptest::prelude::*;
use soroban_sdk::Address;

use super::{World, STAMP, WAITING, WINDOW};
use crate::Stage;

#[derive(Clone, Debug)]
enum Step {
    Join(u32),
    Buy(usize, u32),
    CashIn(usize, u32),
    Report(usize, u32),
    Object(usize, usize),
    Pay(usize),
    Wait(u64),
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        (1..6u32).prop_map(Step::Join),
        (any::<usize>(), 1..4u32).prop_map(|(b, n)| Step::Buy(b, n)),
        (any::<usize>(), 1..4u32).prop_map(|(b, n)| Step::CashIn(b, n)),
        (any::<usize>(), 0..2u32).prop_map(|(b, p)| Step::Report(b, p)),
        (any::<usize>(), any::<usize>()).prop_map(|(b, c)| Step::Object(b, c)),
        any::<usize>().prop_map(Step::Pay),
        prop_oneof![Just(WINDOW), Just(WAITING)].prop_map(Step::Wait),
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
                    w.society.buy_stamps(&payer, book, &stamps);
                    paid_in += stamps as i128 * STAMP;
                }
                Step::CashIn(b, stamps) => {
                    let book = &books[b % books.len()];
                    let enough = w.stamps_left(book) >= stamps;
                    let owner = w.society.book(book).owner;
                    let result = w.society.try_cash_in(&owner, book, &stamps);
                    prop_assert_eq!(result.is_ok(), enough);
                    if enough {
                        paid_out += stamps as i128 * STAMP;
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
        for book in &books {
            let left = w.stamps_left(book);
            if left > 0 {
                w.society.cash_in(&w.society.book(book).owner, book, &left);
            }
        }
        prop_assert_eq!(w.token.balance(&w.society.address), 0);
    }
}

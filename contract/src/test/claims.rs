use soroban_sdk::testutils::{IssuerFlags, MockAuth, MockAuthInvoke};
use soroban_sdk::{vec, Address, IntoVal};

use super::{World, STAMP, WAITING, WINDOW};
use crate::{Error, Report, Stage};

#[test]
fn a_funeral_pays_the_director_and_the_family() {
    let w = World::new();
    let members: std::vec::Vec<_> = (0..5).map(|_| w.member(2)).collect();
    w.wait(WAITING);
    let report = w.funeral(&members[0], 1);
    assert_eq!(w.token.balance(&report.director), STAMP);
    assert_eq!(w.token.balance(&report.family), 4 * STAMP);
    assert_eq!(w.token.balance(&w.society.address), 5 * STAMP);
    assert!(members.iter().all(|m| w.stamps_left(m) == 1));
}

#[test]
fn the_director_never_gets_more_than_was_collected() {
    let w = World::new();
    let member = w.member(1);
    w.wait(WAITING);
    let report = Report {
        director_fee: 50 * STAMP,
        ..w.death(&member, 1)
    };
    let claim = w.society.report(&member, &report);
    w.approve(claim);
    w.wait(WINDOW);
    let payout = w.society.pay(&claim);
    assert_eq!((payout.director.amount, payout.family.amount), (STAMP, 0));
}

#[test]
fn a_dead_members_book_passes_to_the_family() {
    let w = World::new();
    let member = w.member(4);
    w.wait(WAITING);
    let report = w.funeral(&member, 0);
    assert_eq!(w.society.book(&member).owner, report.family);
    assert_eq!(
        w.society.try_give_notice(&member, &member, &0),
        Err(Ok(Error::NotOwner))
    );
    w.leave(&member);
    // One stamp less the director's fee, plus the three stamps that were left.
    assert_eq!(w.token.balance(&report.family), 3 * STAMP);
}

#[test]
fn nobody_is_paid_for_twice() {
    let w = World::new();
    let member = w.member(4);
    w.wait(WAITING);
    // Two reports of one death, for example because the first had a wrong address.
    let first = w.society.report(&member, &w.death(&member, 1));
    let second = w.society.report(&member, &w.death(&member, 1));
    w.approve(first);
    w.approve(second);
    w.wait(WINDOW);
    w.society.pay(&second);
    assert_eq!(w.society.try_pay(&first), Err(Ok(Error::AlreadyPaid)));
    let third = w.society.try_report(&member, &w.death(&member, 1));
    assert_eq!(third, Err(Ok(Error::AlreadyPaid)));
}

#[test]
fn a_death_before_the_last_stamp_was_used_still_counts() {
    let w = World::new();
    let (short, long) = (w.member(1), w.member(5));
    w.wait(WAITING);
    let same_day = w.death(&short, 1);
    w.funeral(&long, 1);
    assert_eq!(w.stamps_left(&short), 0);
    w.society.report(&short, &same_day);
    let later = w.society.try_report(&short, &w.death(&short, 1));
    assert_eq!(later, Err(Ok(Error::BookEmpty)));
}

#[test]
fn refuses_reports_that_break_the_rules() {
    let w = World::new();
    let member = w.member(2);
    let refuse = |who: &Address, report: Report| w.society.try_report(who, &report).err().unwrap().unwrap();
    assert_eq!(refuse(&member, w.death(&member, 1)), Error::StillWaiting);
    w.wait(WAITING);
    assert_eq!(refuse(&w.someone(), w.death(&member, 1)), Error::NotReporter);
    assert_eq!(refuse(&member, w.death(&member, 7)), Error::NoPerson);
    assert_eq!(refuse(&member, w.death(&w.someone(), 0)), Error::NoBook);
    let future = Report {
        died: w.now() + 1,
        ..w.death(&member, 1)
    };
    assert_eq!(refuse(&member, future), Error::BadDate);
    let negative = Report {
        director_fee: -1,
        ..w.death(&member, 1)
    };
    assert_eq!(refuse(&member, negative), Error::BadFee);
}

#[test]
fn a_family_can_ask_for_all_of_the_money() {
    let w = World::new();
    let member = w.member(2);
    w.wait(WAITING);
    let report = Report {
        director_fee: 0,
        ..w.death(&member, 1)
    };
    let claim = w.society.report(&member, &report);
    w.approve(claim);
    w.wait(WINDOW);
    w.society.pay(&claim);
    assert_eq!(w.token.balance(&report.director), 0);
    assert_eq!(w.token.balance(&report.family), STAMP);
}

#[test]
fn payment_waits_for_approvals_and_the_window() {
    let w = World::new();
    let member = w.member(2);
    w.wait(WAITING);
    let claim = w.society.report(&member, &w.death(&member, 1));
    w.society.approve(&w.officers[0], &claim);
    assert_eq!(w.society.try_pay(&claim), Err(Ok(Error::NotApproved)));
    let again = w.society.try_approve(&w.officers[0], &claim);
    assert_eq!(again, Err(Ok(Error::AlreadyAnswered)));
    w.society.approve(&w.officers[1], &claim);
    let late = w.society.try_approve(&w.officers[2], &claim);
    assert_eq!(late, Err(Ok(Error::ClaimClosed)));
    w.wait(WINDOW - 1);
    assert_eq!(w.society.try_pay(&claim), Err(Ok(Error::WindowOpen)));
    w.wait(1);
    w.society.pay(&claim);
}

#[test]
fn members_can_stop_a_claim_the_officers_approved() {
    let w = World::new();
    let members = [w.member(2), w.member(2), w.member(2)];
    w.wait(WAITING);
    let claim = w.society.report(&w.officers[0], &w.death(&members[0], 1));
    w.approve(claim);
    let newcomer = w.member(2);
    let too_new = w.society.try_object(&newcomer, &newcomer, &claim);
    assert_eq!(too_new, Err(Ok(Error::CannotObject)));
    w.society.object(&members[1], &members[1], &claim);
    let twice = w.society.try_object(&members[1], &members[1], &claim);
    assert_eq!(twice, Err(Ok(Error::AlreadyAnswered)));
    w.society.object(&members[2], &members[2], &claim);
    assert_eq!(w.society.claim(&claim).stage, Stage::Stopped);
    w.wait(WINDOW);
    assert_eq!(w.society.try_pay(&claim), Err(Ok(Error::ClaimClosed)));
    assert_eq!(w.society.totals().stamps, 8);
}

#[test]
fn objections_end_with_the_window() {
    let w = World::new();
    let members = [w.member(2), w.member(2)];
    w.wait(WAITING);
    let claim = w.society.report(&members[0], &w.death(&members[0], 1));
    w.approve(claim);
    w.wait(WINDOW);
    let late = w.society.try_object(&members[1], &members[1], &claim);
    assert_eq!(late, Err(Ok(Error::ClaimClosed)));
}

#[test]
fn a_member_cannot_flood_the_society_with_reports() {
    let w = World::new();
    let member = w.member(2);
    w.wait(WAITING);
    let death = w.death(&member, 1);
    for _ in 0..5 {
        w.society.report(&member, &death);
    }
    let again = w.society.try_report(&member, &death);
    assert_eq!(again, Err(Ok(Error::TooManyReports)));
    w.society.report(&w.officers[0], &death);
}

#[test]
fn the_society_cannot_be_named_as_the_family() {
    let w = World::new();
    let member = w.member(2);
    w.wait(WAITING);
    let report = Report {
        family: w.society.address.clone(),
        ..w.death(&member, 1)
    };
    let refused = w.society.try_report(&member, &report);
    assert_eq!(refused, Err(Ok(Error::BadPayee)));
}

#[test]
fn the_approval_of_a_former_officer_does_not_count() {
    let w = World::new();
    let member = w.member(2);
    let new = w.someone();
    let [a, b, c] = &w.officers[..] else { panic!() };
    w.wait(WAITING);
    let claim = w.society.report(&member, &w.death(&member, 1));
    w.society.approve(c, &claim);
    w.society.replace_officer(a, c, &new);
    w.society.replace_officer(b, c, &new);
    assert_eq!(w.society.approve(a, &claim).stage, Stage::Reported);
    assert!(matches!(w.society.approve(b, &claim).stage, Stage::Approved(_)));
}

#[test]
fn an_officer_cannot_approve_their_own_claim() {
    let w = World::new();
    let officer = &w.officers[0];
    w.mint.mint(officer, &STAMP);
    w.society.join(officer, &1, &vec![&w.env, w.seal(5)], &w.names());
    let member = w.member(1);
    w.wait(WAITING);
    let own = w.society.report(officer, &w.death(officer, 0));
    assert_eq!(w.society.try_approve(officer, &own), Err(Ok(Error::OwnClaim)));
    let paid_to_self = Report {
        family: officer.clone(),
        ..w.death(&member, 1)
    };
    let claim = w.society.report(officer, &paid_to_self);
    assert_eq!(w.society.try_approve(officer, &claim), Err(Ok(Error::OwnClaim)));
}

#[test]
fn an_account_that_cannot_receive_does_not_hold_back_the_other() {
    let w = World::new();
    let members = [w.member(2), w.member(2)];
    w.wait(WAITING);
    let report = w.death(&members[0], 1);
    w.issuer.set_flag(IssuerFlags::RevocableFlag);
    w.mint.set_authorized(&report.family, &false);
    let claim = w.society.report(&members[0], &report);
    w.approve(claim);
    w.wait(WINDOW);
    let payout = w.society.pay(&claim);
    assert!(payout.director.sent && !payout.family.sent);
    assert_eq!(w.token.balance(&report.director), STAMP);
    assert_eq!(w.society.totals().unsent, STAMP);
    assert_eq!(w.token.balance(&w.society.address), 3 * STAMP);

    w.mint.set_authorized(&report.family, &true);
    assert!(w.society.pay(&claim).family.sent);
    // Asking again changes nothing.
    w.society.pay(&claim);
    assert_eq!(w.token.balance(&report.family), STAMP);
    assert_eq!(w.society.totals().unsent, 0);
    assert_eq!(w.stamps_left(&members[1]), 1);
}

#[test]
fn a_member_must_sign_for_their_own_money() {
    let w = World::new();
    let (member, thief) = (w.member(2), w.someone());
    w.env.mock_auths(&[MockAuth {
        address: &thief,
        invoke: &MockAuthInvoke {
            contract: &w.society.address,
            fn_name: "give_notice",
            args: (&member, &member, 0u32).into_val(&w.env),
            sub_invokes: &[],
        },
    }]);
    assert!(w.society.try_give_notice(&member, &member, &0).is_err());
    assert_eq!(w.society.book(&member).given_notice(), None);
}

#[test]
fn a_living_member_stops_a_false_claim_alone() {
    let w = World::new();
    let (member, _other) = (w.member(4), w.member(4));
    w.wait(WAITING);
    // Two dishonest officers want the member's money, and wait until nobody else can object.
    let claim = w.society.report(&w.officers[0], &w.death(&member, 0));
    w.approve(claim);
    w.wait(WINDOW);
    w.society.object(&member, &member, &claim);
    assert_eq!(w.society.claim(&claim).stage, Stage::Stopped);
    assert_eq!(w.society.try_pay(&claim), Err(Ok(Error::ClaimClosed)));
}

#[test]
fn a_member_with_an_empty_book_can_stop_a_claim_about_their_own_family() {
    let w = World::new();
    let (member, other) = (w.member(1), w.member(3));
    w.wait(WAITING);
    let death = w.death(&member, 1);
    w.funeral(&other, 1);
    assert_eq!(w.stamps_left(&member), 0);
    let claim = w.society.report(&w.officers[0], &death);
    w.society.object(&member, &member, &claim);
    assert_eq!(w.society.claim(&claim).stage, Stage::Stopped);
}

#[test]
fn a_large_society_is_not_stopped_by_two_members() {
    let w = World::new();
    let members: std::vec::Vec<_> = (0..31).map(|_| w.member(2)).collect();
    assert_eq!(w.society.objections_needed(), 4);
    w.wait(WAITING);
    let claim = w.society.report(&members[0], &w.death(&members[0], 1));
    for member in &members[1..4] {
        w.society.object(member, member, &claim);
    }
    assert_eq!(w.society.claim(&claim).stage, Stage::Reported);
    w.society.object(&members[4], &members[4], &claim);
    assert_eq!(w.society.claim(&claim).stage, Stage::Stopped);
}

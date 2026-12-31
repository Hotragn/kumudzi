use soroban_sdk::{vec, Address, Env, Vec};

use super::{rules, World};
use crate::{Error, Rules, Society};

#[test]
fn two_officers_can_replace_a_third() {
    let w = World::new();
    let new = w.someone();
    let [a, b, c] = &w.officers[..] else { panic!() };
    assert!(!w.society.replace_officer(a, c, &new));
    assert_eq!(
        w.society.try_replace_officer(a, c, &new),
        Err(Ok(Error::AlreadyAnswered))
    );
    assert!(w.society.replace_officer(b, c, &new));
    assert_eq!(
        w.society.officers(),
        vec![&w.env, a.clone(), b.clone(), new.clone()]
    );
    assert_eq!(
        w.society.try_replace_officer(c, a, &w.someone()),
        Err(Ok(Error::NotOfficer))
    );
    assert_eq!(
        w.society.try_replace_officer(a, b, &new),
        Err(Ok(Error::BadReplacement))
    );
}

#[test]
fn votes_of_a_former_officer_do_not_count() {
    let w = World::new();
    let [a, b, c] = &w.officers[..] else { panic!() };
    let (d, e) = (w.someone(), w.someone());
    // C votes to replace B, then C is replaced.
    w.society.replace_officer(c, b, &e);
    w.society.replace_officer(a, c, &d);
    w.society.replace_officer(b, c, &d);
    assert!(!w.society.replace_officer(a, b, &e));
    assert!(w.society.replace_officer(&d, b, &e));
}

#[test]
fn refuses_societies_that_are_not_safe() {
    let w = World::new();
    let good = rules(&w.env, &w.token.address);
    let [a, b, c] = &w.officers[..] else { panic!() };
    let three = vec![&w.env, a.clone(), b.clone(), c.clone()];
    let founds = |rules: Rules, officers: Vec<Address>| founds(&w.env, rules, officers);
    assert!(founds(good.clone(), three.clone()));
    assert!(!founds(
        Rules {
            stamp: 0,
            ..good.clone()
        },
        three.clone()
    ));
    assert!(!founds(
        Rules {
            objections: 0,
            ..good.clone()
        },
        three.clone()
    ));
    assert!(!founds(
        Rules {
            approvals: 1,
            ..good.clone()
        },
        three.clone()
    ));
    assert!(!founds(
        Rules {
            approvals: 3,
            ..good.clone()
        },
        three.clone()
    ));
    // A notice shorter than the time to object would let members leave before a
    // payment they know about. An endless one would keep their money.
    for notice in [good.window - 1, 366 * 24 * 3600, u64::MAX] {
        assert!(!founds(
            Rules {
                notice,
                ..good.clone()
            },
            three.clone()
        ));
    }
    assert!(!founds(good, vec![&w.env, a.clone(), b.clone(), a.clone()]));
}

fn founds(env: &Env, rules: Rules, officers: Vec<Address>) -> bool {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(Society, (rules, officers))
    }))
    .is_ok()
}

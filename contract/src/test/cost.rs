use soroban_sdk::testutils::{storage::Instance as _, Ledger as _};

use super::{World, WAITING, WINDOW};

/// Ledger entries read and written, and bytes written, to pay one funeral.
fn funeral_footprint(members: u32) -> (u32, u32, u32) {
    let w = World::new();
    let first = w.member(2);
    for _ in 1..members {
        w.member(2);
    }
    w.wait(WAITING);
    let claim = w.society.report(&first, &w.death(&first, 1));
    w.approve(claim);
    w.wait(WINDOW);
    assert_eq!(w.society.pay(&claim).members, members);
    let used = w.env.cost_estimate().resources();
    (
        used.disk_read_entries + used.memory_read_entries,
        used.write_entries,
        used.write_bytes,
    )
}

#[test]
fn a_funeral_touches_the_same_entries_however_many_members_there_are() {
    assert_eq!(funeral_footprint(10), funeral_footprint(500));
}

#[test]
fn a_society_in_use_stays_on_the_ledger() {
    const DAY: u32 = 17_280;
    let w = World::new();
    let member = w.member(1);
    let days_left = || {
        let left = w
            .env
            .as_contract(&w.society.address, || w.env.storage().instance().get_ttl());
        left / DAY
    };
    assert_eq!(days_left(), 175);
    // Renewing costs rent, so it only happens once a month has passed.
    for (days, left) in [(20, 155), (20, 175)] {
        let now = w.env.ledger().sequence();
        w.env.ledger().set_sequence_number(now + days * DAY);
        w.society.buy_stamps(&member, &member, &1);
        assert_eq!(days_left(), left);
    }
}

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

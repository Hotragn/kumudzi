use soroban_sdk::{contractevent, Address};

#[contractevent]
pub struct Joined {
    #[topic]
    pub book: Address,
    pub stamps: u32,
    pub people: u32,
}

#[contractevent]
pub struct Bought {
    #[topic]
    pub book: Address,
    pub payer: Address,
    pub stamps: u32,
}

#[contractevent]
pub struct NoticeGiven {
    #[topic]
    pub book: Address,
    pub keep: u32,
    pub ends: u64,
}

#[contractevent]
pub struct NoticeCancelled {
    #[topic]
    pub book: Address,
}

#[contractevent]
pub struct Collected {
    #[topic]
    pub book: Address,
    pub stamps: u32,
}

#[contractevent]
pub struct Reported {
    #[topic]
    pub book: Address,
    pub claim: u32,
    pub reporter: Address,
}

#[contractevent]
pub struct Approved {
    #[topic]
    pub claim: u32,
    pub officer: Address,
}

#[contractevent]
pub struct Objected {
    #[topic]
    pub claim: u32,
    pub book: Address,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub claim: u32,
    pub funeral: u32,
    pub members: u32,
    pub amount: i128,
}

#[contractevent]
pub struct OfficerReplaced {
    pub old: Address,
    pub new: Address,
}

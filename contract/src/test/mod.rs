mod books;
mod claims;
mod cost;
mod money;
mod notice;
mod officers;

use soroban_sdk::testutils::{Address as _, Ledger, StellarAssetIssuer};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{vec, Address, Bytes, BytesN, Env, String, Vec};

use crate::{Report, Rules, Society, SocietyClient};

pub const STAMP: i128 = 3_0000000;
pub const WAITING: u64 = 90 * 24 * 3600;
pub const WINDOW: u64 = 24 * 3600;
pub const NOTICE: u64 = 30 * 24 * 3600;
const START: u64 = 1_800_000_000;

/// A society with three officers, two approvals and two objections.
pub struct World {
    pub env: Env,
    pub society: SocietyClient<'static>,
    pub officers: std::vec::Vec<Address>,
    pub token: TokenClient<'static>,
    pub mint: StellarAssetClient<'static>,
    pub issuer: StellarAssetIssuer,
}

pub fn rules(env: &Env, token: &Address) -> Rules {
    Rules {
        name: String::from_str(env, "Test society"),
        token: token.clone(),
        stamp: STAMP,
        waiting: WAITING,
        window: WINDOW,
        notice: NOTICE,
        approvals: 2,
        objections: 2,
    }
}

impl World {
    pub fn new() -> Self {
        Self::with_notice(NOTICE)
    }

    pub fn with_notice(notice: u64) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START);
        let asset = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let token = asset.address();
        let officers: std::vec::Vec<_> = (0..3).map(|_| Address::generate(&env)).collect();
        let id = env.register(
            Society,
            (
                Rules {
                    notice,
                    ..rules(&env, &token)
                },
                Vec::from_slice(&env, &officers),
            ),
        );
        World {
            society: SocietyClient::new(&env, &id),
            token: TokenClient::new(&env, &token),
            mint: StellarAssetClient::new(&env, &token),
            issuer: asset.issuer(),
            officers,
            env,
        }
    }

    pub fn seal(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.env, &[n; 32])
    }

    /// Stands for encrypted names. The contract cannot read them.
    pub fn names(&self) -> Bytes {
        Bytes::from_array(&self.env, &[7; 100])
    }

    pub fn someone(&self) -> Address {
        Address::generate(&self.env)
    }

    pub fn admit(&self, member: &Address) {
        for officer in &self.officers[..2] {
            self.society.admit(officer, &vec![&self.env, member.clone()]);
        }
    }

    /// A member covering themselves (seal 1) and one relative (seal 2).
    pub fn member(&self, stamps: u32) -> Address {
        let member = self.someone();
        self.mint.mint(&member, &(STAMP * 100));
        self.admit(&member);
        self.society.join(
            &member,
            &stamps,
            &vec![&self.env, self.seal(1), self.seal(2)],
            &self.names(),
        );
        member
    }

    pub fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    pub fn wait(&self, seconds: u64) {
        self.env.ledger().set_timestamp(self.now() + seconds);
    }

    pub fn death(&self, book: &Address, person: u32) -> Report {
        Report {
            book: book.clone(),
            person,
            died: self.now(),
            director: self.someone(),
            director_fee: STAMP,
            family: self.someone(),
            papers: self.seal(9),
        }
    }

    pub fn approve(&self, claim: u32) {
        self.society.approve(&self.officers[0], &claim);
        self.society.approve(&self.officers[1], &claim);
    }

    /// Reports, approves, waits out the window and pays.
    pub fn funeral(&self, book: &Address, person: u32) -> Report {
        let report = self.death(book, person);
        let claim = self.society.report(&self.officers[0], &report);
        self.approve(claim);
        self.wait(WINDOW);
        self.society.pay(&claim);
        report
    }

    /// Leaves the society the slow way: notice first, then the money.
    pub fn leave(&self, book: &Address) {
        self.society.give_notice(&self.society.book(book).owner, book, &0);
        self.wait(NOTICE);
        self.collect(book);
    }

    pub fn collect(&self, book: &Address) {
        self.society.collect(&self.society.book(book).owner, book);
    }

    pub fn stamps_left(&self, book: &Address) -> u32 {
        self.society
            .book(book)
            .until
            .saturating_sub(self.society.totals().funerals)
    }
}

use soroban_sdk::{contracterror, contracttype, Address, Bytes, BytesN, String, Vec};

/// Fixed when the society is founded. Nobody can change them afterwards.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rules {
    pub name: String,
    /// The Stellar asset contract that stamps are bought and paid out in.
    pub token: Address,
    /// Price of one stamp, which is what one member gives to one funeral.
    pub stamp: i128,
    /// Seconds a person must be covered before a death counts.
    pub waiting: u64,
    /// Seconds between approval and payment, for members to object.
    pub window: u64,
    /// Seconds between asking for money back and getting it. Until it has passed,
    /// the stamps still give to funerals.
    pub notice: u64,
    /// How many officers must approve a claim.
    pub approvals: u32,
    /// How many members must object to stop a claim, or one in ten if that is more.
    pub objections: u32,
}

/// Running totals for the whole society.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Totals {
    /// Every book ever opened.
    pub books: u32,
    /// Books with at least one stamp left.
    pub active: u32,
    /// Funerals paid so far.
    pub funerals: u32,
    /// Unused stamps across all books.
    pub stamps: u64,
    pub claims: u32,
    /// Paid out on paper but not yet received, because an account could not take it.
    pub unsent: i128,
    /// A claim was approved, so until this time nobody can collect whose notice
    /// was still running then.
    pub held_until: u64,
}

/// One household's membership.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Book {
    /// Who may use the stamps. Passes to the family when the holder dies.
    pub owner: Address,
    /// Funerals already paid when this unbroken run of stamps began.
    pub from: u32,
    /// The number of the last funeral these stamps reach.
    pub until: u32,
    /// When the stamps in the book now began to count.
    pub resumed: u64,
    /// When a notice to leave ended the cover of a book that is now empty, or zero.
    pub emptied: u64,
    /// Earlier stretches of cover, the latest last.
    pub past: Vec<Stretch>,
    pub notice: Notice,
    /// The holder first, then the relatives they cover.
    pub people: Vec<Person>,
    /// Their names, encrypted with a key that only the society's members have.
    pub names: Bytes,
}

/// A time in which a book was covered. A death on one of these days still counts,
/// also after the book has run out or was filled again.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stretch {
    pub from: u64,
    pub to: u64,
    /// When the waiting period of each person began, in the order of the book.
    pub since: Vec<u64>,
}

/// The owner of a book has asked for money back.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Notice {
    /// How many stamps stay in the book. With none, the owner is leaving, and
    /// the book is covered only until the notice ends.
    pub keep: u32,
    /// Zero if no notice was given.
    pub ends: u64,
}

impl Book {
    pub fn given_notice(&self) -> Option<&Notice> {
        Some(&self.notice).filter(|notice| notice.ends > 0)
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Person {
    /// SHA-256 of a random salt, the name and the birth date. Names stay off the ledger.
    pub seal: BytesN<32>,
    /// When this person's waiting period began.
    pub since: u64,
    /// How often the owner of the book has reported this person's death.
    pub reports: u32,
    /// True once a funeral has been paid for them.
    pub buried: bool,
}

/// What the officers are asked to confirm.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Report {
    /// The address the book was opened with.
    pub book: Address,
    /// Position in the book's list of people.
    pub person: u32,
    /// Unix time of death, checked by the officers against the papers.
    pub died: u64,
    pub director: Address,
    /// Paid to the funeral director first. The family receives the rest.
    pub director_fee: i128,
    pub family: Address,
    /// SHA-256 of the death certificate or burial order.
    pub papers: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claim {
    pub report: Report,
    pub approvals: Vec<Address>,
    pub objections: Vec<Address>,
    pub stage: Stage,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Stage {
    Reported,
    /// Holds the time of the last approval needed.
    Approved(u64),
    Stopped,
    Paid(Payout),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payout {
    /// This was the society's nth funeral.
    pub funeral: u32,
    /// How many books gave a stamp.
    pub members: u32,
    pub director: Due,
    pub family: Due,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Due {
    pub amount: i128,
    pub sent: bool,
}

/// What happens at each funeral number.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Turn {
    /// Books whose last stamp is used at this funeral.
    pub last_stamps: u32,
    /// When this funeral was paid, or zero.
    pub paid_at: u64,
}

#[contracttype]
pub enum Key {
    Rules,
    Officers,
    Totals,
    /// The officers who admitted an address that has not joined yet.
    Admitted(Address),
    Book(Address),
    /// Addresses of books in the order they were opened, one page at a time.
    Roster(u32),
    Claim(u32),
    Turn(u32),
    /// Officers who want the first address replaced by the second.
    Vote(Address, Address),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// The price of a stamp must be more than zero.
    BadStamp = 1,
    /// A society needs at least two approvals per claim, and more officers than that.
    BadOfficers = 2,
    /// At least one objection must be needed to stop a claim.
    BadObjections = 3,
    /// This address already has a book.
    AlreadyMember = 4,
    /// There is no book for this address.
    NoBook = 5,
    /// Only the owner of the book can do this.
    NotOwner = 6,
    /// Choose between 1 and 1,000 stamps.
    BadStampCount = 7,
    /// The book does not have that many stamps left.
    NotEnoughStamps = 8,
    /// A book covers between 1 and 12 people.
    BadPeople = 9,
    /// This person is already in the book.
    AlreadyCovered = 10,
    /// There is no such person in the book.
    NoPerson = 11,
    /// Only the owner of the book or an officer can report a death.
    NotReporter = 12,
    /// The date of death is in the future.
    BadDate = 13,
    /// This person was still in the waiting period on the date of death.
    StillWaiting = 14,
    /// The book had no stamps on the date of death.
    BookEmpty = 15,
    /// A funeral has already been paid for this person.
    AlreadyPaid = 16,
    /// The funeral director's fee cannot be negative.
    BadFee = 17,
    /// There is no such claim.
    NoClaim = 18,
    /// Only an officer of the society can do this.
    NotOfficer = 19,
    /// An officer cannot approve a claim that pays them or their own book.
    OwnClaim = 20,
    /// You have already answered this.
    AlreadyAnswered = 21,
    /// This claim is no longer waiting for an answer.
    ClaimClosed = 22,
    /// Only members who are covered and have finished the waiting period can object.
    CannotObject = 23,
    /// The claim does not have enough approvals yet.
    NotApproved = 24,
    /// Members still have time to object.
    WindowOpen = 25,
    /// No book has a stamp left, so there is nothing to pay.
    NothingToPay = 26,
    /// The new officer is already an officer, or the old one is not.
    BadReplacement = 27,
    /// The officers have to admit this address before it can join.
    NotAdmitted = 28,
    /// This death has been reported too often. Ask an officer to report it.
    TooManyReports = 29,
    /// The society cannot pay itself. Name the director's and the family's own accounts.
    BadPayee = 30,
    /// The notice must be at least twice as long as the time to object, and at most a year.
    BadNotice = 31,
    /// Nobody has asked for money back from this book.
    NoNotice = 32,
    /// The notice is still running.
    NoticeRunning = 33,
    /// The notice is over. Collect that money first.
    NoticeOver = 34,
    /// This book is leaving, so it takes no new stamps. The owner can cancel the notice.
    Leaving = 35,
    /// A death was just confirmed, so this money waits until there was time to pay for the funeral.
    Held = 36,
    /// The encrypted names take more than 3,000 bytes.
    NamesTooLong = 37,
}

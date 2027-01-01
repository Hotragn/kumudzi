use soroban_sdk::testutils::{Deployer as _, Ledger as _};
use soroban_sdk::{contractimport, Address, Bytes, BytesN, Env};

use crate::{Accounts, AccountsClient, DAY, KEEP};

/// OpenZeppelin's smart account v0.8.0, as it is on testnet under this hash.
mod smart_account {
    use super::*;
    contractimport!(
        file = "fixtures/smart_account.wasm",
        sha256 = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1"
    );
}

/// The contract that checks passkey signatures, also theirs. Accounts ask it about their key when they open.
mod verifier {
    use super::*;
    contractimport!(
        file = "fixtures/passkey_verifier.wasm",
        sha256 = "e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76"
    );
}

fn accounts(env: &Env) -> (AccountsClient<'_>, Address) {
    let code: BytesN<32> = env.deployer().upload_contract_wasm(smart_account::WASM);
    let verifier = env.register(verifier::WASM, ());
    let id = env.register(Accounts, (code, verifier.clone()));
    (AccountsClient::new(env, &id), verifier)
}

fn passkey(env: &Env, n: u8) -> BytesN<65> {
    BytesN::from_array(env, &[n; 65])
}

#[test]
fn an_account_opens_where_its_passkey_says_and_only_that_passkey_can_sign() {
    let env = Env::default();
    let (accounts, verifier) = accounts(&env);
    let expected = accounts.address(&passkey(&env, 4));
    let opened = accounts.open(&passkey(&env, 4));
    assert_eq!(opened, expected);
    assert_ne!(opened, accounts.address(&passkey(&env, 5)));

    let account = smart_account::Client::new(&env, &opened);
    assert_eq!(account.get_context_rules_count(), 1);
    let rule = account.get_context_rule(&0);
    let signer = smart_account::Signer::External(verifier, Bytes::from_array(&env, &[4; 65]));
    assert_eq!(rule.signers, soroban_sdk::vec![&env, signer]);
    assert!(rule.policies.is_empty() && rule.valid_until.is_none());
}

#[test]
fn opening_an_account_again_only_keeps_it_for_longer() {
    let env = Env::default();
    let (accounts, _) = accounts(&env);
    let account = accounts.open(&passkey(&env, 4));
    let lives = || env.deployer().get_contract_instance_ttl(&account);
    assert_eq!(lives(), KEEP);
    env.ledger().with_mut(|ledger| ledger.sequence_number += 30 * DAY);
    assert_eq!(lives(), KEEP - 30 * DAY);

    assert_eq!(accounts.open(&passkey(&env, 4)), account);
    assert_eq!(lives(), KEEP);
    assert_eq!(
        smart_account::Client::new(&env, &account).get_context_rules_count(),
        1
    );
}

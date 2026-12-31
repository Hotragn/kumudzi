#!/usr/bin/env bash
# Uploads the society contract to testnet, starts the contract that opens
# passkey accounts, and records both. Founding a society creates a new contract
# from the recorded code hash.
# Usage: scripts/upload.sh <stellar-cli-key-name>
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?name of a funded key from "stellar keys"}
on_testnet=(--source "$key" --network testnet)

# OpenZeppelin's smart account v0.8.0 and the contract that checks passkeys, both already on testnet:
# https://github.com/stellar/smart-account-kit/blob/main/docs/deployments-stellar-accounts-0.8-2026-10-25.md
account_code=c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1
verifier=CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F

code=$(stellar contract upload --wasm wasm/kumudzi.wasm "${on_testnet[@]}")
accounts=$(stellar contract deploy --wasm wasm/kumudzi_accounts.wasm "${on_testnet[@]}" -- --code $account_code --verifier $verifier)
# Without this the network archives the code after a week, and the next person to
# use a society pays to restore it.
stellar contract extend --wasm-hash "$code" --ledgers-to-extend 3000000 "${on_testnet[@]}"
# The practice money in the same file stays as it is.
node -e 'const fs = require("fs"), file = "deployments/testnet.json", [code, accounts, verifier] = process.argv.slice(1);
fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), code, accounts, verifier }, null, 2) + "\n")' "$code" "$accounts" $verifier
cat deployments/testnet.json

#!/usr/bin/env bash
# Uploads the society contract to testnet and records its code hash. Founding a
# society creates a new contract from this hash.
# Usage: scripts/upload.sh <stellar-cli-key-name>
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?name of a funded key from "stellar keys"}

code=$(stellar contract upload --wasm wasm/kumudzi.wasm --source "$key" --network testnet)
# Without this the network archives the code after a week, and the next person to
# use a society pays to restore it.
stellar contract extend --wasm-hash "$code" --ledgers-to-extend 3000000 --source "$key" --network testnet
# The practice money in the same file stays as it is.
node -e 'const fs = require("fs"), file = "deployments/testnet.json";
fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), code: process.argv[1] }, null, 2) + "\n")' "$code"
cat deployments/testnet.json

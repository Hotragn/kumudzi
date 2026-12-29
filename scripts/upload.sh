#!/usr/bin/env bash
# Uploads the society contract to testnet and records its code hash. Founding a
# society creates a new contract from this hash.
# Usage: scripts/upload.sh <stellar-cli-key-name>
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?name of a funded key from "stellar keys"}

code=$(stellar contract upload --wasm wasm/kumudzi.wasm --source "$key" --network testnet)
printf '{ "code": "%s" }\n' "$code" | tee deployments/testnet.json

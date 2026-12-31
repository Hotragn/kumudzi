#!/usr/bin/env bash
# Rebuilds the two contracts in wasm/ and the interface file the SDK reads.
# Needs Rust and the Stellar CLI 30.0.1 or later.
set -euo pipefail
cd "$(dirname "$0")/.."

stellar contract build --out-dir wasm
printf '{ "society": "%s" }\n' \
  "$(stellar --quiet contract info interface --wasm wasm/kumudzi.wasm --output xdr-base64)" \
  >sdk/src/interface.json

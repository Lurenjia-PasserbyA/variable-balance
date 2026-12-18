#!/usr/bin/env bash
# Build the Rust core to WebAssembly and regenerate the JS bindings consumed by the web app.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="$HOME/.cargo/bin:$PATH"

if ! rustup target list --installed 2>/dev/null | grep -q '^wasm32-unknown-unknown$'; then
  rustup target add wasm32-unknown-unknown
fi

cargo build --target wasm32-unknown-unknown -p vb-wasm --release

WASM_BINDGEN="${WASM_BINDGEN:-wasm-bindgen}"
if ! command -v "$WASM_BINDGEN" >/dev/null 2>&1; then
  echo "wasm-bindgen CLI not found. Install the pinned version with:" >&2
  echo "  cargo install wasm-bindgen-cli --version 0.2.100 --locked" >&2
  exit 1
fi

"$WASM_BINDGEN" \
  target/wasm32-unknown-unknown/release/vb_wasm.wasm \
  --target web \
  --out-dir apps/web/src/wasm/pkg \
  --out-name vb_wasm

echo "WASM bundle written to apps/web/src/wasm/pkg"
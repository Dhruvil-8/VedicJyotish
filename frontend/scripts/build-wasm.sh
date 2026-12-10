#!/usr/bin/env bash
# Rebuild the vedic_wasm engine from Rust source and refresh committed copies.
#
# Swiss Ephemeris (public/swisseph.wasm + app/lib/ephemeris/swisseph.js) was
# produced with Emscripten from the C library; the original emcc version/flags
# were not recorded, so that binary is hash-pinned only (see WASM_PROVENANCE.md).
# Before rebuilding it, capture the exact emcc invocation here and pin versions.
#
# Usage:  bash frontend/scripts/build-wasm.sh
# Prereqs: rustup target add wasm32-unknown-unknown, cargo install wasm-pack
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$FRONTEND_DIR/.." && pwd)"
CRATE_DIR="$REPO_ROOT/backend_rust/crates/vedic_wasm"
OUT_TMP="$(mktemp -d)"
trap 'rm -rf "$OUT_TMP"' EXIT

command -v wasm-pack >/dev/null || { echo "wasm-pack not found: cargo install wasm-pack" >&2; exit 1; }

wasm-pack build "$CRATE_DIR" --target web --out-dir "$OUT_TMP/pkg" --out-name vedic_wasm

# Runtime loads /vedic_wasm_bg.wasm from public/; the lib copy must stay identical.
cp "$OUT_TMP/pkg/vedic_wasm_bg.wasm" "$FRONTEND_DIR/public/vedic_wasm_bg.wasm"
cp "$OUT_TMP/pkg/vedic_wasm_bg.wasm" "$FRONTEND_DIR/app/lib/wasm/vedic_wasm_bg.wasm"
cp "$OUT_TMP/pkg/vedic_wasm.js" "$FRONTEND_DIR/app/lib/wasm/vedic_wasm.js"
cp "$OUT_TMP/pkg/vedic_wasm.d.ts" "$FRONTEND_DIR/app/lib/wasm/vedic_wasm.d.ts" 2>/dev/null || true

echo "Rebuilt vedic_wasm. Now verify and refresh pins:"
echo "  bun frontend/scripts/verify-wasm-hashes.mjs   # expected to FAIL on new hashes"
echo "  # review the rebuilt output, then update frontend/wasm.sha256"

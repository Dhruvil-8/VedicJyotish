#!/usr/bin/env bash
# Rebuild the jyotish_wasm engine from the sibling vedic-jyotish repo and
# refresh committed copies in this web app.
#
# Swiss Ephemeris (public/swisseph.wasm + app/lib/ephemeris/swisseph.js) was
# produced with Emscripten from the C library; the original emcc version/flags
# were not recorded, so that binary is hash-pinned only (see WASM_PROVENANCE.md).
# Before rebuilding it, capture the exact emcc invocation here and pin versions.
#
# Usage:  bash frontend/scripts/build-wasm.sh
# Prereqs: rustup target add wasm32-unknown-unknown
#          cargo install wasm-bindgen-cli --version 0.2.130 --locked
# Env:     ENGINE_REPO=/path/to/vedic-jyotish (default: ../vedic-jyotish)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$FRONTEND_DIR/.." && pwd)"
ENGINE_REPO="${ENGINE_REPO:-$REPO_ROOT/../vedic-jyotish}"
OUT_TMP="$(mktemp -d)"
trap 'rm -rf "$OUT_TMP"' EXIT

[[ -f "$ENGINE_REPO/Cargo.toml" ]] || {
  echo "engine repo not found at $ENGINE_REPO (set ENGINE_REPO)" >&2
  exit 1
}
command -v wasm-bindgen >/dev/null || {
  echo "wasm-bindgen not found: cargo install wasm-bindgen-cli --version 0.2.130 --locked" >&2
  exit 1
}

cargo build \
  --manifest-path "$ENGINE_REPO/Cargo.toml" \
  --release --locked \
  -p jyotish-wasm \
  --target wasm32-unknown-unknown

wasm-bindgen \
  --target web \
  --out-dir "$OUT_TMP" \
  --out-name jyotish_wasm \
  "$ENGINE_REPO/target/wasm32-unknown-unknown/release/jyotish_wasm.wasm"

# Remove wasm-bindgen's default `new URL('jyotish_wasm_bg.wasm', import.meta.url)`
# fallback. This app always passes an explicit URL/module (browser
# `/jyotish_wasm_bg.wasm`, Edge fetch from request origin, or precompiled module),
# and the default reference makes Next/Vercel bundle a second 2.4 MB copy into
# the Edge function (exceeding the 1 MB limit).
python3 - "$OUT_TMP/jyotish_wasm.js" <<'WASM_PATCH'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
s = p.read_text()
old = """    if (module_or_path === undefined) {
        module_or_path = new URL('jyotish_wasm_bg.wasm', import.meta.url);
    }"""
new = """    if (module_or_path === undefined) {
        throw new Error('jyotish_wasm_bg.wasm path must be supplied explicitly');
    }"""
if old not in s:
    raise SystemExit("expected wasm-bindgen default init block not found")
p.write_text(s.replace(old, new, 1))
WASM_PATCH

# Runtime loads /jyotish_wasm_bg.wasm from public/; the lib copy must stay identical.
cp "$OUT_TMP/jyotish_wasm_bg.wasm" "$FRONTEND_DIR/public/jyotish_wasm_bg.wasm"
cp "$OUT_TMP/jyotish_wasm_bg.wasm" "$FRONTEND_DIR/app/lib/wasm/jyotish_wasm_bg.wasm"
cp "$OUT_TMP/jyotish_wasm.js" "$FRONTEND_DIR/app/lib/wasm/jyotish_wasm.js"
cp "$OUT_TMP/jyotish_wasm.d.ts" "$FRONTEND_DIR/app/lib/wasm/jyotish_wasm.d.ts"
cp "$OUT_TMP/jyotish_wasm_bg.wasm.d.ts" "$FRONTEND_DIR/app/lib/wasm/jyotish_wasm_bg.wasm.d.ts"

echo "Rebuilt jyotish_wasm. Now verify and refresh pins:"
echo "  bun frontend/scripts/verify-wasm-hashes.mjs   # expected to FAIL on new hashes"
echo "  # review the rebuilt output, then update frontend/wasm.sha256"
echo "  # and bump CACHE_NAME in frontend/public/sw.js"

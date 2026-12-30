# WASM Provenance

The web app calculates charts **client-side in WebAssembly** — no separate
Rust API server is required for the deployed website.

## Engines

| Artifact | Source | Build |
|---|---|---|
| `public/jyotish_wasm_bg.wasm` + `app/lib/wasm/jyotish_wasm_bg.wasm` (identical copies) | `crates/jyotish-wasm` in the sibling `vedic-jyotish` engine repo (Rust, `wasm-bindgen` 0.2.130) | `bash frontend/scripts/build-wasm.sh` (requires `wasm32-unknown-unknown` + `wasm-bindgen-cli` 0.2.130; `ENGINE_REPO` overrides sibling path) |
| `public/swisseph.wasm` + `app/lib/ephemeris/swisseph.js` | Swiss Ephemeris C library compiled with Emscripten | Original emcc version/flags were **not recorded** — hash-pinned only until the exact invocation is captured in `scripts/build-wasm.sh` |

## Integrity pins

`frontend/wasm.sha256` pins the SHA-256 of every committed WASM binary (and
the SwissEph glue JS). CI and local checks verify them:

```bash
bun frontend/scripts/verify-wasm-hashes.mjs
```

The two `jyotish_wasm_bg.wasm` copies must always be identical: the browser
fetches `/jyotish_wasm_bg.wasm` from `public/`, while the Edge route imports the
`public/` copy as a precompiled module and `app/lib/wasm/` is the wasm-bindgen
output directory. The verifier enforces the hashes.

## Updating a binary

1. Rebuild (`scripts/build-wasm.sh` for `jyotish_wasm`).
2. Review the source diff for the engine change.
3. Run the verifier — it will report the new hashes.
4. Update `wasm.sha256` with the new values in the same commit.
5. Bump `CACHE_NAME` in `public/sw.js` (WASM is network-first, so updates
   propagate on the next online visit regardless).

## Serving

Both `.wasm` files are served as `application/wasm` with `nosniff`
(see `headers()` in `next.config.js`). The CSP allows WASM compilation via
`'wasm-unsafe-eval'` in `script-src`/`worker-src`.

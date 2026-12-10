// Verify committed WASM binaries match frontend/wasm.sha256 (run in CI).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readFileSync(join(frontendRoot, "wasm.sha256"), "utf8");

let failed = false;
for (const line of manifest.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const [expected, relPath] = trimmed.split(/\s+/);
  const filePath = join(frontendRoot, relPath);
  let actual;
  try {
    actual = createHash("sha256").update(readFileSync(filePath)).digest("hex");
  } catch {
    console.error(`MISSING  ${relPath}`);
    failed = true;
    continue;
  }
  if (actual === expected) {
    console.log(`OK       ${relPath}`);
  } else {
    console.error(`MISMATCH ${relPath}\n  expected ${expected}\n  actual   ${actual}`);
    failed = true;
  }
}

if (failed) {
  console.error(
    "\nWASM hash verification FAILED. If you rebuilt the engines intentionally,\n" +
      "review the diff, then update wasm.sha256 (see WASM_PROVENANCE.md).",
  );
  process.exit(1);
}
console.log("\nAll WASM hashes match wasm.sha256.");

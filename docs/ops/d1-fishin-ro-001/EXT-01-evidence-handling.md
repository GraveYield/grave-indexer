# D-1-FISHIN-RO-001-EXT-01 — Evidence Handling & Preservation Instructions

## 1. Local Preservation Rules (Termux Workspace)

1. **Isolated directory:** Store all run outputs outside any git repository working tree (e.g. `~/ext01-evidence/2026-12-15-run/{raw,logs,reports,hashes}`). Never commit raw Mainnet evidence or run logs into `GraveYield/grave-indexer` or `GraveYield/graveyield-protocol`.
2. **Mandatory redaction before disk write:** Strip all endpoint URLs, API keys, query strings, bearer tokens, and authorization headers from every raw request/response file, log, and report. Identify the endpoint solely by its secret reference name `SNAPSHOTTER_RPC_URL` and its non-secret bare lowercase hostname (`provider_identity.endpoint_hostname: "mainnet.helius-rpc.com"`, `provider_identity.hostname_approval_ref: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"`).
3. **Complete provenance, timestamps, structured genesis, canonical requests & evidence binding:** Ensure `reports/bundle.json` and `reports/manifest.json` record:
   - `authorization_id: "D-1-FISHIN-RO-001-EXT-01"`, `operator: "sethoshi18"`, and `execution_environment: "owner-controlled Termux workspace"`.
   - `provider_identity` (`provider: "helius"`, `endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`, `classification_method: "hostname_allowlist"`, `endpoint_hostname: "mainnet.helius-rpc.com"`, `hostname_approval_ref: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"`) — strictly distinct from Mainnet-Beta `getGenesisHash` (cluster identity).
   - `config.endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`, `config.encoding: "base64"`, `config.pagination_limits_approval_ref: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"` (owner-approved `limit = 1000`, `max_pages = 20`), and standardized `anchor_provenance` derived solely from `initial_supply.result.context.slot`.
   - Structured `genesis_hash` operation evidence (`request: { provider: "helius", method: "getGenesisHash" }`, explicit numeric `httpStatus: 200`, valid Gregorian UTC `request_timestamp_utc` / `response_timestamp_utc` inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` preceding `initial_supply`, and `result: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"`). Plain-string `genesis_hash` is rejected fail-closed.
   - Canonical redacted `request` objects (no legacy aliases), explicit numeric `httpStatus: 200`, and real-calendar monotonic UTC `request_timestamp_utc` / `response_timestamp_utc` within `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` on `genesis_hash`, `initial_supply`, every DAS `getTokenAccounts` page (`mint`, `limit`, `options.showZeroBalance`, `cursor`), every `getMultipleAccounts` batch (`pubkeys`, `commitment: "finalized"`, `encoding: "base64"`, `minContextSlot`), and `final_supply` (`minContextSlot`).
   - `evidence_binding` mapping `sha256sums_file`, `bundle_file` (the exact `--input` file, e.g. `reports/bundle.json`), `genesis_file`, `initial_supply_file`, `das_page_files`, `gma_batch_files`, `final_supply_file`, `request_capture_mode` (`"CAPTURED_SANITIZED_ARTIFACTS"` or `"OPERATOR_RECORDED_ONLY"`), and (when captured) `request_files` (`genesis_file`, `initial_supply_file`, `das_page_files`, `gma_batch_files`, `final_supply_file`) so `ext01_offline_validator.mjs --evidence-dir` can verify file integrity against `hashes/SHA256SUMS` and payload/request-artifact consistency.
4. **Sanitized request artifact schema (when `request_capture_mode === "CAPTURED_SANITIZED_ARTIFACTS"`):**
   - Preserve one sanitized JSON request artifact per operation (`raw/00_genesis_hash.request.json`, `raw/01_initial_supply.request.json`, `raw/page_<p>.request.json`, `raw/99_final_supply.request.json`) directly from the request-construction path with **zero endpoint URLs, API keys, authorization headers, or credentials**.
   - Each sanitized request artifact records `operation_id` (globally unique), `operation_sequence` (strictly increasing integer `1..N`), `request_timestamp_utc`, `method`, and the applicable sanitized parameters (`commitment`, `encoding`, `lp_mint`, `mint`, `limit`, `cursor`, `options`, `pubkeys`, `minContextSlot`).
   - Do **not** fabricate request artifacts from `reports/bundle.json`. If the capture harness cannot preserve sanitized request artifacts independently, omit `request_files` and set `request_capture_mode: "OPERATOR_RECORDED_ONLY"`; the validator will classify request metadata explicitly as `OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED`.
5. **Safe, fail-closed zero-secret verification (never prints matched content):**
   Do **not** use raw `grep -rnE ... || echo "REDACTION_CLEAN"`, which can leak matched secret lines to terminal output and mask scanner/filesystem errors as clean. Run the following fail-closed Node scanner from any directory; it never prints file contents or matched substrings, distinguishes clean runs from scanner/unreadable-file errors, and exits non-zero (`REDACTION_BLOCKED` / `REDACTION_SCAN_ERROR`) on any violation or error:
   ```bash
   node -e '
   const fs = require("node:fs");
   const path = require("node:path");
   const root = process.argv[1];
   if (!root) { console.error("REDACTION_SCAN_ERROR: missing evidence root path"); process.exit(1); }
   const rules = [
     ["url_scheme", /https?:\/\//i],
     ["api_key_pattern", /api[-_]?key/i],
     ["bearer_token", /\bbearer\s+\S+/i],
     ["authorization_header", /\bauthorization\s*[:=]/i],
     ["token_assignment", /\b(?:access|auth|api|secret|session)?[_-]?token\s*[:=]/i],
     ["credential_assignment", /\b(?:secret|password|passwd|credential|private[_-]?key)\s*[:=]/i],
     ["x_api_key_header", /\bx-api-key\b/i],
     ["rpc_endpoint_url_or_alchemy", /(?:\.helius-rpc\.com[/?]|\.g\.alchemy\.com)/i],
   ];
   let violations = 0;
   let scanned = 0;
   function walk(dir) {
     const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "C"));
     for (const ent of entries) {
       const full = path.join(dir, ent.name);
       const rel = path.relative(root, full).replace(/\\/g, "/");
       if (ent.isSymbolicLink()) { throw new Error(`symlink not permitted: ${rel}`); }
       if (ent.isDirectory()) { walk(full); continue; }
       if (!ent.isFile()) { continue; }
       const text = fs.readFileSync(full, "utf8");
       scanned++;
       const hits = rules.filter(([, re]) => re.test(text)).map(([name]) => name);
       if (hits.length > 0) {
         violations++;
         console.error(`REDACTION_VIOLATION: ${rel} [${hits.join(", ")}]`);
       }
     }
   }
   try {
     const st = fs.statSync(root);
     if (!st.isDirectory()) throw new Error("evidence root is not a directory");
     walk(root);
     if (violations > 0) { console.error(`REDACTION_BLOCKED: ${violations} file(s) failed redaction check`); process.exit(1); }
     console.log(`REDACTION_CLEAN: scanned ${scanned} file(s) with zero violations`);
   } catch (err) {
     console.error(`REDACTION_SCAN_ERROR: ${err.message}`);
     process.exit(1);
   }
   ' ~/ext01-evidence/2026-12-15-run
   ```
6. **Robust, deterministic SHA-256 hashing (handles empty directories cleanly; never self-hashes):**
   Do **not** use unguarded shell globs (`sha256sum raw/* logs/* reports/*`), which fail when a directory is empty (e.g. during an early-stop or blocked run) or depend on shell locale ordering. Generate `hashes/SHA256SUMS` deterministically across `raw/`, `logs/`, and `reports/` (including `reports/bundle.json` and any sanitized `raw/*.request.json` files, never hashing `hashes/SHA256SUMS` into itself, and failing closed on symlinks, missing root, unreadable files, or zero total files), then verify from the evidence root with `sha256sum -c`:
   ```bash
   node -e '
   const crypto = require("node:crypto");
   const fs = require("node:fs");
   const path = require("node:path");
   const root = process.argv[1];
   if (!root) { console.error("HASH_ERROR: missing evidence root path"); process.exit(1); }
   try {
     if (!fs.statSync(root).isDirectory()) throw new Error("evidence root is not a directory");
     const files = [];
     function walk(relDir) {
       const absDir = path.join(root, relDir);
       if (!fs.existsSync(absDir)) return;
       const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "C"));
       for (const ent of entries) {
         const rel = path.posix.join(relDir, ent.name);
         if (ent.isSymbolicLink()) throw new Error(`symlink not permitted: ${rel}`);
         if (ent.isDirectory()) walk(rel);
         else if (ent.isFile() && rel !== "hashes/SHA256SUMS") files.push(rel);
       }
     }
     for (const sub of ["logs", "raw", "reports"]) walk(sub);
     files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
     if (files.length === 0) throw new Error("zero evidence files found under logs/, raw/, or reports/");
     fs.mkdirSync(path.join(root, "hashes"), { recursive: true });
     const lines = files.map((rel) => {
       const digest = crypto.createHash("sha256").update(fs.readFileSync(path.join(root, rel))).digest("hex");
       return `${digest}  ${rel}`;
     });
     fs.writeFileSync(path.join(root, "hashes/SHA256SUMS"), `${lines.join("\n")}\n`, "utf8");
     console.log(`HASH_OK: wrote ${lines.length} SHA-256 entries to hashes/SHA256SUMS`);
   } catch (err) {
     console.error(`HASH_ERROR: ${err.message}`);
     process.exit(1);
   }
   ' ~/ext01-evidence/2026-12-15-run && (cd ~/ext01-evidence/2026-12-15-run && sha256sum -c hashes/SHA256SUMS)
   ```

## 2. Evidence Integrity Scope vs. Unverified Authenticity Ceiling

- **Bound integrity validation (`--evidence-dir`):** Run the offline validator with `--input` and `--evidence-dir` so it verifies `hashes/SHA256SUMS` digests for the **exact `--input` bundle (`reports/bundle.json`)**, raw response JSON files (`raw/00_genesis_hash.json`, `raw/01_initial_supply.json`, `raw/page_<p>.json`, `raw/99_final_supply.json`), and (when captured) sanitized request artifacts (`raw/*.request.json`), and checks payload equality against `reports/bundle.json`:
  ```bash
  node scripts/d1/ext01_offline_validator.mjs \
    --input ~/ext01-evidence/2026-12-15-run/reports/bundle.json \
    --evidence-dir ~/ext01-evidence/2026-12-15-run
  ```
- **What `--evidence-dir` proves (integrity only):**
  - `file_integrity_against_supplied_manifest: "VERIFIED"` — the supplied files (including the exact parsed `--input` bundle) match the digests in the supplied `hashes/SHA256SUMS` manifest without symlink escape, path traversal, or duplicate/ambiguous entries.
  - `bundle_raw_response_consistency: "VERIFIED"` — the structured bundle's response payloads match the bound raw response JSON files.
  - `request_artifact_binding`: `"VERIFIED_AGAINST_CAPTURED_REQUEST_ARTIFACTS"` when sanitized request artifacts are present and bound, or `"OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED"` in operator-recorded-only mode.
- **What `--evidence-dir` does NOT prove (remains `UNVERIFIED`):**
  - `provider_source_authenticity: "UNVERIFIED"` — SHA-256 hashing does not prove that the files originated from Helius or that the manifest was not generated after alteration.
  - `actual_rpc_request_authenticity: "UNVERIFIED"` — local capture alone does not independently prove that the recorded RPC requests or parameters were actually transmitted to or executed by the remote provider.
  - `operator_recorded_metadata: "OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED"` — bundle metadata and timestamps are operator-recorded unless backed by an independently trusted cryptographic provenance mechanism.
- **Standalone validation scope:** Running `--input <bundle.json>` without `--evidence-dir` checks internal structure, configuration, window timestamps, cursor continuity, and `BigInt` reconciliation only; its output explicitly marks `evidence_binding_status: "UNBOUND_STRUCTURAL_ONLY"` and `evidence_file_integrity_verified: false`.

## 3. Owner-Controlled Archiving (Post-Window, Separately Authorized)

- **Local generation is not archival:** Generating files in Termux does **not** constitute archiving in `GraveYield / D5 / Evidence Archive` (OD-1).
- **No automatic upload:** Do not upload evidence to Google Drive, GitHub Releases, or any external store during EXT-01 execution.
- **Later archival steps (owner-controlled only):**
  1. After `sethoshi18` completes the run (once all prerequisite owner approvals are recorded), executes the safe redaction scanner (`REDACTION_CLEAN`), generates/verifies `hashes/SHA256SUMS`, and runs the offline validator with `--evidence-dir` from the `GraveYield/grave-indexer` repository root to produce the final classification (`PARTIALLY VERIFIED` or `BLOCKED`), verify `SHA256SUMS` and `manifest.json` locally.
  2. When the owner initiates OD-1 archival, place the frozen bundle inside a dated run folder in `GraveYield / D5 / Evidence Archive`, preserve the SHA-256 manifest, and maintain the separate encrypted backup per OD-1.
  3. Record explicitly in the archive note that EXT-01 is an uncertified LP-account inventory input only (capped at `PARTIALLY VERIFIED`), that SHA-256 verification establishes supplied-manifest integrity only (not provider or request authenticity), and that EXT-01 is separate from `GY-OPS-RB-05` UNCX screening, `OD-3` sink-ledger approval, and D5 acceptance (`0/9`).

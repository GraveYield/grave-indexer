# D-1-FISHIN-RO-001-EXT-01 — Operator Execution Runbook

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18` (sole authorized initiator)  
**Environment:** `owner-controlled Termux workspace`  
**Window (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04` — OWNER-APPROVED 2026-12-15; `BLOCKED — START GATE MISSED`):** `2026-12-15 10:00–11:00 UTC` (`2026-12-15 18:00–19:00 PHT` / `6:00–7:00 PM PHT`, Tuesday) — inclusive start `2026-12-15T10:00:00Z`, exclusive hard expiration `2026-12-15T11:00:00Z` (replacing Amendment 03's `2026-12-15 06:00–07:00 UTC` / `14:00–15:00 PHT` window, disposition `BLOCKED — NOT EXECUTED`, and earlier superseded windows)
**Window Disposition:** **`BLOCKED — START GATE MISSED (NOT EXECUTED)`** *(separately approved future execution window and validator alignment required)*

> **Preparation vs. Execution Boundary & Remaining Operational Gates:**  
> This runbook is a **preparation artifact**; approval alone does not establish operational readiness or confirm execution. `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04` received explicit owner approval from `sethoshi18` on December 15, 2026 in the project conversation, and validator PR #57 is merged at `017f013b89905af153ed9213234d6777f0c2d586`. However, because PR #60 remained open and pre-window local preflight was not completed prior to `2026-12-15T10:00:00Z` (`18:00 PHT`), the December 15 `18:00–19:00 PHT` (`10:00–11:00 UTC`) start gate was **missed** and EXT-01 remains **`BLOCKED — NOT EXECUTED`** for this window. Merging PR #60 after `18:00 PHT` does **not** retroactively authorize execution. Any future EXT-01 execution requires a separately approved future execution window, updated/merged/pinned validator alignment for that window, fresh Phase 1 local preflight prior to window start, and explicit start-of-window confirmation by `sethoshi18`.
> **Owner Amendment 01 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`):**  
> - **Owner-approved:** `limit = 1000`, `max_pages = 20`, Helius provider / existing `SNAPSHOTTER_RPC_URL` configuration with exact bare lowercase hostname `mainnet.helius-rpc.com`, and narrow owner waiver for existing PR #43 unsigned commits.  
> - **Preserved ceilings:** Multi-page enumeration remains non-atomic (maximum classification `PARTIALLY VERIFIED`, never `VERIFIED`), and supplied-manifest SHA-256 checks do not establish cryptographic provider/source or remote RPC request authenticity.
> **Mandatory Prerequisite — Supplemental Schema Probe (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02`, PR #55 / PR #59):** See `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` and `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md`. Documented Probe 02 outcome is **`SCHEMA_COMPATIBLE_OBSERVED`**, preserving all limitations: the sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; and full enumeration, supply reconciliation, and EXT-01 readiness were not established. EXT-01 execution during Amendment 04's `10:00–11:00 UTC` (`18:00–19:00 PHT`) window is **`BLOCKED — START GATE MISSED (NOT EXECUTED)`**; any future EXT-01 execution requires a separately approved future window, updated validator alignment, fresh local preflight, and explicit start-of-window confirmation.

---

## Phase 1 — Pre-Window Local Checks (Zero Network Calls)

Complete before `2026-12-15T10:00:00Z` from the `GraveYield/grave-indexer` repository root:
1. Verify and record `GraveYield/grave-indexer` revisions using the two-revision distinction:
   - **Previous validator implementation revision (`prior_validator_implementation_commit_sha`):** `53017799432fe742c1876e0abc2ac04878118768` (merged PR #49, enforcing superseded Amendment 03 `06:00–07:00 UTC` window).
   - **Target validator implementation revision (`validator_implementation_commit_sha`):** `017f013b89905af153ed9213234d6777f0c2d586` (merged **PR #57**, enforcing `[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)`; `scripts/d1/ext01_offline_validator.mjs` SHA-256 `3409d73fdd7ae8252fad83491e89f028c506256e648a1085c600b9841eeeb122`). Do **not** use `53017799432fe742c1876e0abc2ac04878118768` as `VALIDATOR_SHA` for the `10:00–11:00 UTC` run.
   - **Execution checkout revision (`execution_checkout_commit_sha`):** The actual `git rev-parse HEAD` at the time of the EXT-01 operation, recorded at runtime in `reports/manifest.json` alongside `git branch --show-current`.
   - Verify before starting that the new merged Amendment 04 validator commit (`VALIDATOR_SHA`) is an ancestor of `HEAD` and that neither validator file has changed since that commit:
     ```bash
     VALIDATOR_SHA="017f013b89905af153ed9213234d6777f0c2d586"
     git merge-base --is-ancestor "$VALIDATOR_SHA" HEAD
     git diff --quiet "$VALIDATOR_SHA" HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
     sha256sum scripts/d1/ext01_offline_validator.mjs
     ```
2. Create an isolated evidence directory outside any git repo:
   ```bash
   mkdir -p ~/ext01-evidence/2026-12-15-run/{raw,logs,reports,hashes}
   ```
3. Record local tool versions in `reports/env-versions.txt` (`node -v`, `sha256sum --version | head -n 1`, `date -u +"%Y-%m-%dT%H:%M:%SZ"`).
4. Verify `SNAPSHOTTER_RPC_URL` is set and its bare lowercase hostname matches the **owner-approved Helius hostname** (`mainnet.helius-rpc.com`, per `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`) **without ever printing the URL, API key, or query string**:
   ```bash
   node -e '
   const raw = process.env.SNAPSHOTTER_RPC_URL || "";
   if (!raw) { console.error("SNAPSHOTTER_RPC_URL=UNSET"); process.exit(1); }
   const host = new URL(raw).hostname.toLowerCase();
   if (host !== "mainnet.helius-rpc.com") { console.error("PROVIDER_HOST_BLOCKED"); process.exit(1); }
   console.log(`SNAPSHOTTER_RPC_URL=SET endpoint_hostname=${host}`);
   '
   ```
5. From the `GraveYield/grave-indexer` repository root, verify the offline validator CLI and 106-case test suite pass locally:
   ```bash
   node scripts/d1/ext01_offline_validator.mjs --help
   node --test scripts/d1/ext01_offline_validator.test.mjs
   ```
6. Confirm operator's redacted Helius `getProgramAccountsV2` probe schema matches `encoding: "base64"`, `withContext: true`, and `minContextSlot` parameter placement.

---

## Phase 2 — Start-of-Window Authorization Confirmation & Structured Genesis Check

At or after `2026-12-15T10:00:00Z` (and strictly before `2026-12-15T11:00:00Z`), only after Amendment 04 approval, merged/pinned validator alignment, Probe 02 offline review, and all Phase 1 preflight checks are verified complete, reconfirm owner authorization and window validity:
1. Record `date -u +"%Y-%m-%dT%H:%M:%SZ"` as `utc_window_start_check`.
2. Confirm `sethoshi18` explicitly authorizes starting the run inside the `owner-controlled Termux workspace`, and confirm canonical owner approval references exist for both numeric pagination limits and the exact Helius hostname.
3. Call `getGenesisHash` on `SNAPSHOTTER_RPC_URL` and verify explicit numeric HTTP `200`, valid UTC `request_timestamp_utc` / `response_timestamp_utc` inside `[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)` with `request <= response`, zero JSON-RPC `error`, and exact match to `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
4. Save the redacted response to `raw/00_genesis_hash.json` (and sanitized request artifact to `raw/00_genesis_hash.request.json` when request capture is enabled), and record `genesis_hash` as a **structured operation object** (`request: { provider: "helius", method: "getGenesisHash" }`, `httpStatus: 200`, `request_timestamp_utc`, `response_timestamp_utc`, `result`) in `reports/bundle.json`. Plain-string `genesis_hash` is rejected fail-closed. *(Note: `getGenesisHash` verifies **cluster identity** only; **provider identity** is recorded separately via `provider_identity` and `config.endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`.)*

---

## Phase 3 — Approved Pre-Supply Read (Sole Authoritative `anchor_slot` Source)

1. After `genesis_hash.response_timestamp_utc`, call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"`.
2. Verify explicit numeric HTTP `200`, zero JSON-RPC `error`, and extract/record:
   - `initial_supply_raw = result.value.amount`
   - `initial_supply_decimals = result.value.decimals` (integer `0..255`)
   - `anchor_slot = result.context.slot` — `initial_supply.result.context.slot` is the **sole authoritative source** of `anchor_slot`; no independently supplied slot override is permitted.
   - `request_timestamp_utc` and `response_timestamp_utc` (real calendar UTC ISO-8601 inside `[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)`, `genesis_hash.response_timestamp_utc <= request_timestamp_utc <= response_timestamp_utc`).
   - `anchor_provenance`:
     - `method`: `"getTokenSupply"`
     - `commitment`: `"finalized"`
     - `lp_mint`: `"CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`
     - `response_context_slot`: `<result.context.slot>`
     - `timestamp_utc`: `<UTC ISO-8601 timestamp within initial_supply request/response interval>`
3. Save redacted response to `raw/01_initial_supply.json` (and sanitized request artifact to `raw/01_initial_supply.request.json` when request capture is enabled) and preserve the canonical redacted `initial_supply.request` metadata object (`provider: "helius"`, `method: "getTokenSupply"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `commitment: "finalized"`) in `reports/bundle.json`. Abort (`BLOCKED`) on error or malformed fields.

---

## Phase 4 — Sequential Paginated Enumeration (`getProgramAccountsV2`)

Issue **one sequential request at a time** (never concurrent) with canonical parameters:
- `provider: "helius"`
- `method: "getProgramAccountsV2"`
- `token_program: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"` (canonical key; do not use `programId`)
- `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`
- `commitment: "finalized"`
- `encoding: "base64"` (strictly pinned; `jsonParsed`, `base58`, and `base64+zstd` are prohibited)
- `filters: [{ memcmp: { offset: 0, bytes: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB" } }]` (no `dataSize` filter)
- `limit: 1000` (owner-approved via `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
- `max_pages: 20` (owner-approved via `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
- `withContext: true` (canonical key; do not use `with_context`)
- `minContextSlot: <anchor_slot>` (canonical key; do not use `min_context_slot`)
- `paginationKey`: omitted/`null` on Page 1; exact `result.value.paginationKey` from previous page thereafter (canonical key; do not use `pagination_key`).

For each page `p` (`1 <= p <= max_pages`):
1. Check UTC clock `< 2026-12-15T11:00:00Z`. If expired, stop and classify `BLOCKED`.
2. Verify explicit numeric HTTP `200` and no JSON-RPC `error`.
3. Verify `result.context.slot >= anchor_slot`.
4. Verify `result.value.accounts` is an array and `result.value` has `paginationKey` (`string` or `null`).
5. Save the redacted response to `raw/page_<p>.json` (and sanitized request artifact to `raw/page_<p>.request.json` when request capture is enabled) **and** preserve the canonical redacted per-page `request` metadata object (`provider`, `method`, `commitment`, `encoding`, `token_program`, `lp_mint`, `filters`, `withContext`, `minContextSlot`, `limit`, and `paginationKey`), explicit `httpStatus: 200`, and monotonic `request_timestamp_utc` / `response_timestamp_utc` inside each page entry of `reports/bundle.json`.
6. Fail closed (`BLOCKED`) immediately if:
   - `accounts.length === 0` and `paginationKey !== null` (empty-page anomaly)
   - `paginationKey !== null` and already seen (repeated/cyclic cursor)
   - `p === max_pages` and `paginationKey !== null` (safety page cap reached)
7. Continue if `accounts.length < limit` and `paginationKey !== null` (short page is NOT completion).
8. Stop pagination cleanly only when `paginationKey === null`.

---

## Phase 5 — Account Validation

Validate every returned account record:
1. `account.owner === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`.
2. `account.executable === false` (strict boolean `false`; reject `true`, missing, `null`, or non-boolean).
3. Valid 32-byte Base58 `pubkey`; **no duplicate pubkeys** across or within pages (fail closed on duplicate).
4. Strictly pinned `[base64String, "base64"]` tuple decoding to an exact 165-byte SPL Token account layout (reject `jsonParsed`, `base58`, `base64+zstd`, malformed base64, or unsupported extensions).
5. Decoded `mint === "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`.
6. Account `state` is `initialized` (`1`) or `frozen` (`2`) — **include both** and record separate counts and raw subtotals. Reject `uninitialized` (`0`) or unknown states.
7. Valid unsigned 64-bit integer `amount` (`BigInt`).

---

## Phase 6 — Approved Post-Supply Read

Immediately after `paginationKey === null` (and strictly before `2026-12-15T11:00:00Z`):
1. Call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"` and `minContextSlot: <anchor_slot>`.
2. Verify explicit numeric HTTP `200`, zero JSON-RPC `error`, and record `final_supply_raw = result.value.amount`, `final_supply_decimals = result.value.decimals`, `final_slot = result.context.slot`, and monotonic UTC `request_timestamp_utc` / `response_timestamp_utc`.
3. Verify `final_slot >= anchor_slot` and `final_supply_decimals === initial_supply_decimals`. Save redacted response to `raw/99_final_supply.json` (and sanitized request artifact to `raw/99_final_supply.request.json` when request capture is enabled) and preserve the canonical redacted `final_supply.request` metadata object (`provider: "helius"`, `method: "getTokenSupply"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `commitment: "finalized"`, `minContextSlot: <anchor_slot>`) in `reports/bundle.json`.

---

## Phase 7 — Evidence Hashing, Redaction Scan & Bound Offline Validation

1. Assemble the redacted `reports/bundle.json` containing `authorization_id`, `operator`, `execution_environment`, `provider_identity` (including `hostname_approval_ref`), complete `config` (including `endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`, `encoding: "base64"`, and `pagination_limits_approval_ref`), structured `genesis_hash`, `anchor_provenance`, `evidence_binding` (including `bundle_file: "reports/bundle.json"`, response files, `request_capture_mode`, and `request_files` when captured), mandatory canonical `initial_supply.request` / `final_supply.request`, mandatory per-page `request` metadata, explicit `httpStatus: 200`, and real-calendar monotonic UTC timestamps on all operations.
2. Run the safe, fail-closed redaction scanner in `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.5 and confirm `REDACTION_CLEAN` (zero secret/URL output).
3. Generate and verify `hashes/SHA256SUMS` (covering `reports/bundle.json`, raw response JSON, and any sanitized request artifacts) using the deterministic empty-dir-safe procedure in `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.6.
4. Run the offline validator **with `--evidence-dir`** from the `GraveYield/grave-indexer` repository root:
   ```bash
   node scripts/d1/ext01_offline_validator.mjs \
     --input ~/ext01-evidence/2026-12-15-run/reports/bundle.json \
     --evidence-dir ~/ext01-evidence/2026-12-15-run
   ```
5. Verify exact `BigInt` equality (`sum(unique enumerated balances) == initial_supply_raw == final_supply_raw`), matching `decimals`, `evidence_file_integrity_verified === true`, and `evidence_guarantees.file_integrity_against_supplied_manifest === "VERIFIED"`. Note that `provider_source_authenticity` and `actual_rpc_request_authenticity` always remain `"UNVERIFIED"` without an independently trusted cryptographic provenance mechanism.
6. Any mismatch, missing owner approval, missing/invalid metadata or timestamp, plain-string genesis, disallowed/conflicting alias, non-200 or missing `httpStatus`, non-`base64` encoding, executable account, unapproved extra key (e.g. `dataSlice`, `changedSinceSlot`), broken cursor chain, missing input-bundle SHA-256 entry, digest/payload/request-artifact mismatch, or supply/decimals drift classifies the run as `BLOCKED`.

---

## Phase 8 — Manifest Completion

1. Populate `reports/manifest.json` from `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json` (recording `prior_validator_implementation_commit_sha` = `53017799432fe742c1876e0abc2ac04878118768`, `validator_implementation_commit_sha` = `017f013b89905af153ed9213234d6777f0c2d586` (verified in Phase 1), runtime `execution_checkout_commit_sha`, `provider_identity`, `evidence_guarantees`, and leaving any uncollected fields explicitly marked `NOT COLLECTED`).
2. Re-run the safe redaction scanner (§1.5) and deterministic `SHA256SUMS` generator/verifier (§1.6) in `EXT-01-evidence-handling.md` after writing `reports/manifest.json`.

---

## Phase 9 — Final Result Classification

- **`PARTIALLY VERIFIED`** (maximum ceiling): All checks passed (including recorded canonical owner approvals for pagination limits and Helius hostname), `paginationKey === null` within `max_pages`, complete structured genesis and canonical request/cursor/timestamp/provider-identity evidence verified, `sum == initial == final` with matching `decimals`, `evidence_file_integrity_verified === true`, all operations monotonic inside `[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)`. Never classify as `VERIFIED` (multi-page enumeration is non-atomic, and supplied-manifest file integrity does not establish provider or request authenticity).
- **`BLOCKED`**: Any stop condition triggered, missing owner approval, anomaly detected, page cap reached, missing/broken genesis, request, alias, encoding, executable flag, timestamp, cursor-chain, or evidence-integrity failure, mismatch, redaction violation, or window expired.

---

## Phase 10 — Stop and Escalation Procedure

1. On any stop condition, halt further RPC calls immediately, preserve all redacted partial responses/logs, run the safe redaction scanner and empty-dir-safe `SHA256SUMS` generator from `EXT-01-evidence-handling.md`, and record `classification: "BLOCKED"` with the exact failure code.
2. Do **not** switch to Alchemy, Token-2022, or unpaginated `getProgramAccounts`, and do **not** alter `limit` or `max_pages` during the window.
3. Escalate the redacted failure summary and manifest to the owner (`sethoshi18`) for post-window review.

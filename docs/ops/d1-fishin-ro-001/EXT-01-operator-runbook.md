# D-1-FISHIN-RO-001-EXT-01 — Operator Execution Runbook

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18` (sole authorized initiator)  
**Environment:** `owner-controlled Termux workspace`  
**Approved Window (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07` — `OWNER-APPROVED` 2026-12-15 via PR #62 owner-authorization record):** `2026-12-16 02:00–05:00 UTC` (`2026-12-16 10:00–13:00 PHT` / `10:00 AM–1:00 PM PHT`, Wednesday) — single continuous 3-hour end-to-end completion window (no staged run cycles or repeated probes), inclusive start `2026-12-16T02:00:00Z`, exclusive hard expiration `2026-12-16T05:00:00Z` (superseding Amendment 05's `2026-12-15 14:00–15:00 UTC` / `22:00–23:00 PHT` window, disposition `SUPERSEDED — NOT EXECUTED`, and earlier superseded windows)
**Hard Expiration:** `2026-12-16T05:00:00Z` *(if any start gate is missed or this window expires without execution, a separately approved future window is required)*

> **Preparation vs. Execution Boundary & Remaining Operational Gates:**  
> This runbook is a **preparation artifact**; repository alignment and approval alone do not authorize an RPC call or establish that operational prerequisites or the start gate have passed. `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07` is **`OWNER-APPROVED`** via the merged PR #62 next-amendment owner-authorization record (`6166616d35eca98a48bf81dddfc64d485d263fd6`) and `sethoshi18`'s December 15, 2026 window selection, superseding Amendment 05 (`SUPERSEDED — NOT EXECUTED`). This single continuous 3-hour window covers all necessary work for EXT-01 completion end-to-end (no staged runs or repeated probes). Only `sethoshi18` may initiate Mainnet RPC calls from the `owner-controlled Termux workspace`, and **only** after: (1) owner merge of the Amendment 07 PR to `main` before `2026-12-16T02:00:00Z`, (2) fresh Phase 1 local preflight on clean `main` verifying validator SHA-256 `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527` and `15/15` tests, and (3) explicit start-of-window confirmation strictly inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` (`2026-12-16 10:00–13:00 PHT`). Never execute before `02:00 UTC` or at/after `05:00 UTC`.
> **Owner Amendment 01 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`):**  
> - **Owner-approved:** `limit = 1000`, `max_pages = 20`, Helius provider / existing `SNAPSHOTTER_RPC_URL` configuration with exact bare lowercase hostname `mainnet.helius-rpc.com`, and narrow owner waiver for existing PR #43 unsigned commits.  

> **Amendment 07 Technical Scope (Option B2 — Hybrid DAS + Finalized Core RPC):** Replaces `getProgramAccountsV2` with sequential Helius DAS `getTokenAccounts` mint-indexed pubkey discovery (`mint = CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, `limit = 1000`, `max_das_pages = 20`, `options.showZeroBalance = true`, hard watermark gate `last_indexed_slot >= anchor_slot`) followed by codepoint-sorted batched core RPC `getMultipleAccounts` (`commitment: "finalized"`, `encoding: "base64"`, `minContextSlot: anchor_slot`, `gma_batch_size = 100`, `max_gma_batches = 200`) for authoritative 165-byte Classic SPL Token verification (`owner === TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`). Raw artifacts: `raw/02_das_page_N.{json,request.json}` and `raw/03_gma_batch_N.{json,request.json}`. See `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-07-2026-12-16.md`.
> - **Preserved ceilings:** Multi-page enumeration remains non-atomic (maximum classification `PARTIALLY VERIFIED`, never `VERIFIED`), and supplied-manifest SHA-256 checks do not establish cryptographic provider/source or remote RPC request authenticity.
> **Mandatory Prerequisite — Supplemental Schema Probe (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02`, PR #55 / PR #59):** See `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` and `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md`. Documented Probe 02 outcome is **`SCHEMA_COMPATIBLE_OBSERVED`**, preserving all limitations: the sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; and full enumeration, supply reconciliation, and EXT-01 readiness were not established. Probe 02 is complete and does not need to be repeated. EXT-01 execution during Amendment 07's single continuous `02:00–05:00 UTC` (`2026-12-16 10:00–13:00 PHT`) completion window remains strictly gated on PR merge to `main`, fresh Phase 1 local preflight prior to `02:00 UTC`, and explicit start-of-window confirmation.

---

## Phase 1 — Pre-Window Local Checks (Zero Network Calls)

Complete before `2026-12-16T02:00:00Z` from the `GraveYield/grave-indexer` repository root:
1. Verify and record `GraveYield/grave-indexer` revisions using the two-revision distinction:
   - **Previous validator implementation revision (`prior_validator_implementation_commit_sha`):** `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1` (merged PR #61, enforcing superseded Amendment 05 `14:00–15:00 UTC` window; SHA-256 `d8ea0f82c13b3c19decd0b2dd93150a677cb4032ef3cba71165dd23861889276`).
   - **Target validator implementation revision (`validator_implementation_commit_sha`):** Merged Amendment 07 PR commit SHA on `main` (enforcing `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`; pinned `scripts/d1/ext01_offline_validator.mjs` SHA-256 `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527`). Do **not** use `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1` as `VALIDATOR_SHA` for the `02:00–05:00 UTC` completion window.
   - **Execution checkout revision (`execution_checkout_commit_sha`):** The actual `git rev-parse HEAD` at the time of the EXT-01 operation, recorded at runtime in `reports/manifest.json` alongside `git branch --show-current`.
   - Verify before starting that the merged Amendment 07 validator commit (`VALIDATOR_SHA`) is an ancestor of `HEAD`, neither validator file has changed since that commit, and `sha256sum` matches `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527`:
     ```bash
     VALIDATOR_SHA="<MERGED_AMENDMENT_06_PR_COMMIT_SHA>"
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

At or after `2026-12-16T02:00:00Z` (and strictly before `2026-12-16T05:00:00Z`), only after Amendment 07 PR merge to `main` and all fresh Phase 1 preflight checks are verified complete, reconfirm start-of-window validity:
1. Record `date -u +"%Y-%m-%dT%H:%M:%SZ"` as `utc_window_start_check`.
2. Confirm `sethoshi18` explicitly authorizes starting the run inside the `owner-controlled Termux workspace`, and confirm canonical owner approval references exist for both numeric pagination limits and the exact Helius hostname.
3. Call `getGenesisHash` on `SNAPSHOTTER_RPC_URL` and verify explicit numeric HTTP `200`, valid UTC `request_timestamp_utc` / `response_timestamp_utc` inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` with `request <= response`, zero JSON-RPC `error`, and exact match to `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
4. Save the redacted response to `raw/00_genesis_hash.json` (and sanitized request artifact to `raw/00_genesis_hash.request.json` when request capture is enabled), and record `genesis_hash` as a **structured operation object** (`request: { provider: "helius", method: "getGenesisHash" }`, `httpStatus: 200`, `request_timestamp_utc`, `response_timestamp_utc`, `result`) in `reports/bundle.json`. Plain-string `genesis_hash` is rejected fail-closed. *(Note: `getGenesisHash` verifies **cluster identity** only; **provider identity** is recorded separately via `provider_identity` and `config.endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`.)*

---

## Phase 3 — Approved Pre-Supply Read (Sole Authoritative `anchor_slot` Source)

1. After `genesis_hash.response_timestamp_utc`, call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"`.
2. Verify explicit numeric HTTP `200`, zero JSON-RPC `error`, and extract/record:
   - `initial_supply_raw = result.value.amount`
   - `initial_supply_decimals = result.value.decimals` (integer `0..255`)
   - `anchor_slot = result.context.slot` — `initial_supply.result.context.slot` is the **sole authoritative source** of `anchor_slot`; no independently supplied slot override is permitted.
   - `request_timestamp_utc` and `response_timestamp_utc` (real calendar UTC ISO-8601 inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`, `genesis_hash.response_timestamp_utc <= request_timestamp_utc <= response_timestamp_utc`).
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
1. Check UTC clock `< 2026-12-16T05:00:00Z`. If expired, stop and classify `BLOCKED`.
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

Immediately after `paginationKey === null` (and strictly before `2026-12-16T05:00:00Z`):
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

1. Populate `reports/manifest.json` from `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json` (recording `prior_validator_implementation_commit_sha` = `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1`, `validator_implementation_commit_sha` = merged Amendment 07 PR commit SHA verified in Phase 1, runtime `execution_checkout_commit_sha`, `provider_identity`, `evidence_guarantees`, and leaving any uncollected fields explicitly marked `NOT COLLECTED`).
2. Re-run the safe redaction scanner (§1.5) and deterministic `SHA256SUMS` generator/verifier (§1.6) in `EXT-01-evidence-handling.md` after writing `reports/manifest.json`.

---

## Phase 9 — Final Result Classification

- **`PARTIALLY VERIFIED`** (maximum ceiling): All checks passed (including recorded canonical owner approvals for pagination limits and Helius hostname), `paginationKey === null` within `max_pages`, complete structured genesis and canonical request/cursor/timestamp/provider-identity evidence verified, `sum == initial == final` with matching `decimals`, `evidence_file_integrity_verified === true`, all operations monotonic inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`. Never classify as `VERIFIED` (multi-page enumeration is non-atomic, and supplied-manifest file integrity does not establish provider or request authenticity).
- **`BLOCKED`**: Any stop condition triggered, missing owner approval, anomaly detected, page cap reached, missing/broken genesis, request, alias, encoding, executable flag, timestamp, cursor-chain, or evidence-integrity failure, mismatch, redaction violation, or window expired.

---

## Phase 10 — Stop and Escalation Procedure

1. On any stop condition, halt further RPC calls immediately, preserve all redacted partial responses/logs, run the safe redaction scanner and empty-dir-safe `SHA256SUMS` generator from `EXT-01-evidence-handling.md`, and record `classification: "BLOCKED"` with the exact failure code.
2. Do **not** switch to Alchemy, Token-2022, or unpaginated `getProgramAccounts`, and do **not** alter `limit` or `max_pages` during the window.
3. Escalate the redacted failure summary and manifest to the owner (`sethoshi18`) for post-window review.

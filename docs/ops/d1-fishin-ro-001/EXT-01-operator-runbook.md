# D-1-FISHIN-RO-001-EXT-01 — Operator Execution Runbook

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18` (sole authorized initiator)  
**Environment:** `owner-controlled Termux workspace`  
**Approved Window:** `2026-12-14 08:00–09:00 UTC` (`16:00–17:00 PHT`) — inclusive start `2026-12-14T08:00:00Z`, exclusive hard expiration `2026-12-14T09:00:00Z`  
**Hard Expiration:** `2026-12-14T09:00:00Z`

> **Preparation vs. Execution Boundary:**  
> This runbook is a **preparation artifact**. Only `sethoshi18` may initiate Mainnet RPC calls, and **only** during `[2026-12-14T08:00:00Z, 2026-12-14T09:00:00Z)`. Do not run any Mainnet command before `08:00 UTC` or at/after `09:00 UTC`, and never configure automatic retries outside the window.

---

## Phase 1 — Pre-Window Local Checks (Zero Network Calls)

Complete before `2026-12-14T08:00:00Z` from the `GraveYield/grave-indexer` repository root:
1. Verify and record `GraveYield/grave-indexer` revisions using the two-revision distinction:
   - **Previous validator implementation revision (`prior_validator_implementation_commit_sha`):** `bd0cd8df0e33f5364477286dba50df579a372b62` (historical pin prior to the consolidated PR #43 hardening pass).
   - **Current validator implementation revision (`validator_implementation_commit_sha`):** `2ed5989c9f793d8f91b7d58ea2d86694f930ddb7`.
   - **Execution checkout revision (`execution_checkout_commit_sha`):** The actual `git rev-parse HEAD` at the time of the EXT-01 operation, recorded at runtime in `reports/manifest.json` alongside `git branch --show-current`.
   - Use a reviewed checkout containing the pinned validator implementation commit `2ed5989c9f793d8f91b7d58ea2d86694f930ddb7`. If the execution checkout is later than `2ed5989c9f793d8f91b7d58ea2d86694f930ddb7`, verify before starting that the implementation commit is an ancestor of `HEAD` and that neither validator file has changed since that commit:
     ```bash
     git merge-base --is-ancestor 2ed5989c9f793d8f91b7d58ea2d86694f930ddb7 HEAD
     git diff --quiet 2ed5989c9f793d8f91b7d58ea2d86694f930ddb7 HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
     ```
2. Create an isolated evidence directory outside any git repo:
   ```bash
   mkdir -p ~/ext01-evidence/2026-12-14-run/{raw,logs,reports,hashes}
   ```
3. Record local tool versions in `reports/env-versions.txt` (`node -v`, `sha256sum --version | head -n 1`, `date -u +"%Y-%m-%dT%H:%M:%SZ"`).
4. Verify `SNAPSHOTTER_RPC_URL` is set and its bare hostname matches the approved Helius allowlist (`mainnet.helius-rpc.com`) **without ever printing the URL, API key, or query string**:
   ```bash
   node -e '
   const raw = process.env.SNAPSHOTTER_RPC_URL || "";
   if (!raw) { console.error("SNAPSHOTTER_RPC_URL=UNSET"); process.exit(1); }
   const host = new URL(raw).hostname.toLowerCase();
   const allow = ["mainnet.helius-rpc.com"];
   if (!allow.includes(host)) { console.error("PROVIDER_HOST_BLOCKED"); process.exit(1); }
   console.log(`SNAPSHOTTER_RPC_URL=SET endpoint_hostname=${host}`);
   '
   ```
   *(If the owner's `SNAPSHOTTER_RPC_URL` uses a dedicated Helius tenant subdomain instead of `mainnet.helius-rpc.com`, stop and obtain explicit owner approval to update the allowlist before execution.)*
5. From the `GraveYield/grave-indexer` repository root, verify the offline validator CLI and 91-case test suite pass locally:
   ```bash
   node scripts/d1/ext01_offline_validator.mjs --help
   node --test scripts/d1/ext01_offline_validator.test.mjs
   ```
6. Confirm operator's redacted Helius `getProgramAccountsV2` probe schema matches `encoding: "base64"`, `withContext: true`, and `minContextSlot` parameter placement.

---

## Phase 2 — Start-of-Window Authorization Confirmation

At or after `2026-12-14T08:00:00Z` (and strictly before `2026-12-14T09:00:00Z`):
1. Record `date -u +"%Y-%m-%dT%H:%M:%SZ"` as `utc_window_start_check`.
2. Confirm `sethoshi18` explicitly authorizes starting the run inside the `owner-controlled Termux workspace`.
3. Call `getGenesisHash` on `SNAPSHOTTER_RPC_URL` and verify explicit HTTP `200` and exact match to `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`. Save redacted response to `raw/00_genesis_hash.json`. Abort (`BLOCKED`) on mismatch. *(Note: `getGenesisHash` verifies **cluster identity** only; **provider identity** is recorded separately via `provider_identity` and `config.endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`.)*

---

## Phase 3 — Approved Pre-Supply Read (Sole Authoritative `anchor_slot` Source)

1. Call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"`.
2. Verify explicit numeric HTTP `200`, zero JSON-RPC `error`, and extract/record:
   - `initial_supply_raw = result.value.amount`
   - `initial_supply_decimals = result.value.decimals` (integer `0..255`)
   - `anchor_slot = result.context.slot` — `initial_supply.result.context.slot` is the **sole authoritative source** of `anchor_slot`; no independently supplied slot override is permitted.
   - `request_timestamp_utc` and `response_timestamp_utc` (real calendar UTC ISO-8601 inside `[2026-12-14T08:00:00Z, 2026-12-14T09:00:00Z)`, `request <= response`).
   - `anchor_provenance`:
     - `method`: `"getTokenSupply"`
     - `commitment`: `"finalized"`
     - `lp_mint`: `"CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`
     - `response_context_slot`: `<result.context.slot>`
     - `timestamp_utc`: `<UTC ISO-8601 timestamp within initial_supply request/response interval>`
3. Save redacted response to `raw/01_initial_supply.json` and preserve the canonical redacted `initial_supply.request` metadata object (`provider: "helius"`, `method: "getTokenSupply"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `commitment: "finalized"`) in `reports/bundle.json`. Abort (`BLOCKED`) on error or malformed fields.

---

## Phase 4 — Sequential Paginated Enumeration (`getProgramAccountsV2`)

Issue **one sequential request at a time** (never concurrent) with frozen canonical parameters:
- `provider: "helius"`
- `method: "getProgramAccountsV2"`
- `token_program: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"` (canonical key; do not use `programId`)
- `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`
- `commitment: "finalized"`
- `encoding: "base64"` (strictly pinned; `jsonParsed`, `base58`, and `base64+zstd` are prohibited)
- `filters: [{ memcmp: { offset: 0, bytes: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB" } }]` (no `dataSize` filter)
- `limit: 1000` (frozen)
- `withContext: true` (canonical key; do not use `with_context`)
- `minContextSlot: <anchor_slot>` (canonical key; do not use `min_context_slot`)
- `paginationKey`: omitted/`null` on Page 1; exact `result.value.paginationKey` from previous page thereafter (canonical key; do not use `pagination_key`).

For each page `p` (`1 <= p <= 20`):
1. Check UTC clock `< 2026-12-14T09:00:00Z`. If expired, stop and classify `BLOCKED`.
2. Verify explicit numeric HTTP `200` and no JSON-RPC `error`.
3. Verify `result.context.slot >= anchor_slot`.
4. Verify `result.value.accounts` is an array and `result.value` has `paginationKey` (`string` or `null`).
5. Save the redacted response to `raw/page_<p>.json` **and** preserve the canonical redacted per-page `request` metadata object (`provider`, `method`, `commitment`, `encoding`, `token_program`, `lp_mint`, `filters`, `withContext`, `minContextSlot`, `limit`, and `paginationKey`), explicit `httpStatus: 200`, and monotonic `request_timestamp_utc` / `response_timestamp_utc` inside each page entry of `reports/bundle.json`.
6. Fail closed (`BLOCKED`) immediately if:
   - `accounts.length === 0` and `paginationKey !== null` (empty-page anomaly)
   - `paginationKey !== null` and already seen (repeated/cyclic cursor)
   - `p === 20` and `paginationKey !== null` (safety page cap reached)
7. Continue if `accounts.length < 1000` and `paginationKey !== null` (short page is NOT completion).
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

Immediately after `paginationKey === null` (and strictly before `2026-12-14T09:00:00Z`):
1. Call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"` and `minContextSlot: <anchor_slot>`.
2. Verify explicit numeric HTTP `200`, zero JSON-RPC `error`, and record `final_supply_raw = result.value.amount`, `final_supply_decimals = result.value.decimals`, `final_slot = result.context.slot`, and monotonic UTC `request_timestamp_utc` / `response_timestamp_utc`.
3. Verify `final_slot >= anchor_slot` and `final_supply_decimals === initial_supply_decimals`. Save redacted response to `raw/99_final_supply.json` and preserve the canonical redacted `final_supply.request` metadata object (`provider: "helius"`, `method: "getTokenSupply"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `commitment: "finalized"`, `minContextSlot: <anchor_slot>`) in `reports/bundle.json`.

---

## Phase 7 — Evidence Hashing, Redaction Scan & Bound Offline Validation

1. Assemble the redacted `reports/bundle.json` containing `authorization_id`, `operator`, `execution_environment`, `provider_identity`, complete `config` (including `endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"` and `encoding: "base64"`), `anchor_provenance`, `evidence_binding`, mandatory canonical `initial_supply.request` / `final_supply.request`, mandatory per-page `request` metadata, explicit `httpStatus: 200`, and real-calendar UTC timestamps on all operations.
2. Run the safe, fail-closed redaction scanner in `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.4 and confirm `REDACTION_CLEAN` (zero secret/URL output).
3. Generate and verify `hashes/SHA256SUMS` using the deterministic empty-dir-safe procedure in `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.5.
4. Run the offline validator **with `--evidence-dir`** from the `GraveYield/grave-indexer` repository root:
   ```bash
   node scripts/d1/ext01_offline_validator.mjs \
     --input ~/ext01-evidence/2026-12-14-run/reports/bundle.json \
     --evidence-dir ~/ext01-evidence/2026-12-14-run
   ```
5. Verify exact `BigInt` equality (`sum(unique enumerated balances) == initial_supply_raw == final_supply_raw`), matching `decimals`, `evidence_binding_status === "VERIFIED_AGAINST_RAW_EVIDENCE"`, and `evidence_authenticity_verified === true`.
6. Any mismatch, missing/invalid metadata or timestamp, disallowed/conflicting alias, non-200 or missing `httpStatus`, non-`base64` encoding, executable account, unapproved extra key (e.g. `dataSlice`, `changedSinceSlot`), broken cursor chain, digest/payload binding mismatch, or supply/decimals drift classifies the run as `BLOCKED`.

---

## Phase 8 — Manifest Completion

1. Populate `reports/manifest.json` from `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json` (recording `prior_validator_implementation_commit_sha`, pinned `validator_implementation_commit_sha`, runtime `execution_checkout_commit_sha`, `provider_identity`, and leaving any uncollected fields explicitly marked `NOT COLLECTED`).
2. Re-run the safe redaction scanner (§1.4) and deterministic `SHA256SUMS` generator/verifier (§1.5) in `EXT-01-evidence-handling.md` after writing `reports/manifest.json`.

---

## Phase 9 — Final Result Classification

- **`PARTIALLY VERIFIED`** (maximum ceiling): All checks passed, `paginationKey === null` within `20` pages, complete canonical request/cursor/timestamp/provider-identity evidence verified, `sum == initial == final` with matching `decimals`, `evidence_authenticity_verified === true`, all operations inside `[2026-12-14T08:00:00Z, 2026-12-14T09:00:00Z)`. Never classify as `VERIFIED` (multi-page enumeration is non-atomic).
- **`BLOCKED`**: Any stop condition triggered, anomaly detected, page cap reached, missing/broken request, alias, encoding, executable flag, timestamp, cursor-chain, or evidence-binding failure, mismatch, redaction violation, or window expired.

---

## Phase 10 — Stop and Escalation Procedure

1. On any stop condition, halt further RPC calls immediately, preserve all redacted partial responses/logs, run the safe redaction scanner and empty-dir-safe `SHA256SUMS` generator from `EXT-01-evidence-handling.md`, and record `classification: "BLOCKED"` with the exact failure code.
2. Do **not** switch to Alchemy, Token-2022, or unpaginated `getProgramAccounts`, and do **not** increase `limit` or `max_pages` during the window.
3. Escalate the redacted failure summary and manifest to the owner (`sethoshi18`) for post-window review.

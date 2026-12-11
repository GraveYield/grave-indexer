# D-1-FISHIN-RO-001-EXT-01 — Operator Execution Runbook

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18` (sole authorized initiator)  
**Environment:** Owner-controlled Termux workspace  
**Approved Window:** `2026-12-14 08:00–09:00 UTC` (`16:00–17:00 PHT`)  
**Hard Expiration:** `2026-12-14T09:00:00Z`

> **Preparation vs. Execution Boundary:**  
> This runbook is a **preparation artifact**. Only `sethoshi18` may initiate Mainnet RPC calls, and **only** during `2026-12-14 08:00–09:00 UTC`. Do not run any Mainnet command before `08:00 UTC` or after `09:00 UTC`, and never configure automatic retries outside the window.

---

## Phase 1 — Pre-Window Local Checks (Zero Network Calls)

Complete before `2026-12-14T08:00:00Z` from the `GraveYield/grave-indexer` repository root:
1. Verify and record `GraveYield/grave-indexer` revisions using the two-revision distinction:
   - **Validator implementation revision (`validator_implementation_commit_sha`):** `bd0cd8df0e33f5364477286dba50df579a372b62` (the exact commit containing the P1-corrected `scripts/d1/ext01_offline_validator.mjs` and `scripts/d1/ext01_offline_validator.test.mjs`).
   - **Execution checkout revision (`execution_checkout_commit_sha`):** The actual `git rev-parse HEAD` at the time of the EXT-01 operation, recorded at runtime in `reports/manifest.json` alongside `git branch --show-current`.
   - Use a reviewed checkout containing the pinned validator implementation commit. If the execution checkout is later than `bd0cd8df0e33f5364477286dba50df579a372b62`, verify before starting that the implementation commit is an ancestor of `HEAD` and that neither validator file has changed since that commit:
     ```bash
     git merge-base --is-ancestor bd0cd8df0e33f5364477286dba50df579a372b62 HEAD
     git diff --quiet bd0cd8df0e33f5364477286dba50df579a372b62 HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
     ```
2. Create an isolated evidence directory outside any git repo:
   ```bash
   mkdir -p ~/ext01-evidence/2026-12-14-run/{raw,logs,reports,hashes}
   ```
3. Record local tool versions in `reports/env-versions.txt` (`node -v`, `sha256sum --version | head -n 1`, `date -u +"%Y-%m-%dT%H:%M:%SZ"`).
4. Verify `SNAPSHOTTER_RPC_URL` is set without printing its value:
   ```bash
   test -n "${SNAPSHOTTER_RPC_URL:-}" && echo "SNAPSHOTTER_RPC_URL=SET" || echo "SNAPSHOTTER_RPC_URL=UNSET"
   ```
5. From the `GraveYield/grave-indexer` repository root, verify the offline validator CLI and 70-case test suite pass locally:
   ```bash
   node scripts/d1/ext01_offline_validator.mjs --help
   node --test scripts/d1/ext01_offline_validator.test.mjs
   ```
6. Confirm operator's redacted Helius `getProgramAccountsV2` probe schema matches `withContext: true` and `minContextSlot` parameter placement.

---

## Phase 2 — Start-of-Window Authorization Confirmation

At or after `2026-12-14T08:00:00Z` (and before `2026-12-14T09:00:00Z`):
1. Record `date -u +"%Y-%m-%dT%H:%M:%SZ"` as `utc_window_start_check`.
2. Confirm `sethoshi18` explicitly authorizes starting the run inside the Termux workspace.
3. Call `getGenesisHash` on `SNAPSHOTTER_RPC_URL`. Verify exact match to `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`. Save redacted response to `raw/00_genesis_hash.json`. Abort (`BLOCKED`) on mismatch.

---

## Phase 3 — Approved Pre-Supply Read (Sole Authoritative `anchor_slot` Source)

1. Call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"`.
2. Extract and record:
   - `initial_supply_raw = result.value.amount`
   - `decimals = result.value.decimals`
   - `anchor_slot = result.context.slot` — `initial_supply.result.context.slot` is the **sole authoritative source** of `anchor_slot`; no independently supplied slot override is permitted.
   - `anchor_provenance`:
     - `method`: `"getTokenSupply"`
     - `commitment`: `"finalized"`
     - `lp_mint`: `"CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`
     - `response_context_slot`: `<result.context.slot>`
     - `timestamp_utc`: `<UTC ISO-8601 request/response timestamp>`
   - UTC request/response timestamps.
3. Save redacted response to `raw/01_initial_supply.json` and preserve the redacted `initial_supply.request` metadata object (`provider: "helius"`, `method: "getTokenSupply"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `commitment: "finalized"`) in `reports/bundle.json`. Abort (`BLOCKED`) on error or malformed fields.

---

## Phase 4 — Sequential Paginated Enumeration (`getProgramAccountsV2`)

Issue **one sequential request at a time** (never concurrent) with frozen parameters:
- Program ID: `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`
- `commitment: "finalized"`
- `filters: [{ memcmp: { offset: 0, bytes: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB" } }]` (no `dataSize` filter)
- `limit: 1000` (frozen)
- `withContext: true`
- `minContextSlot: <anchor_slot>`
- `paginationKey`: omitted/`null` on Page 1; exact `result.value.paginationKey` from previous page thereafter.

For each page `p` (`1 <= p <= 20`):
1. Check UTC clock `< 2026-12-14T09:00:00Z`. If expired, stop and classify `BLOCKED`.
2. Verify HTTP `200` and no JSON-RPC `error`.
3. Verify `result.context.slot >= anchor_slot`.
4. Verify `result.value.accounts` is an array and `result.value` has `paginationKey` (`string` or `null`).
5. Save the redacted response to `raw/page_<p>.json` **and** preserve the redacted per-page `request` metadata object (`provider`, `method`, `commitment`, `token_program`, `lp_mint`, `filters`, `withContext`, `minContextSlot`, `limit`, and `paginationKey`) inside each page entry of `reports/bundle.json` (in addition to logging `page_index`, `input_paginationKey`, `returned_paginationKey`, `accounts.length`, `result.context.slot`, `totalResults` if present, `count` only if present, and UTC timestamps).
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
2. Valid 32-byte Base58 `pubkey`; **no duplicate pubkeys** across or within pages (fail closed on duplicate).
3. Valid 165-byte SPL Token account layout (no unsupported extensions).
4. Decoded `mint === "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`.
5. Account `state` is `initialized` (`1`) or `frozen` (`2`) — **include both** and record separate counts and raw subtotals. Reject `uninitialized` (`0`) or unknown states.
6. Valid unsigned 64-bit integer `amount` (`BigInt`).

---

## Phase 6 — Approved Post-Supply Read

Immediately after `paginationKey === null`:
1. Call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"` and `minContextSlot: <anchor_slot>`.
2. Record `final_supply_raw = result.value.amount`, `final_slot = result.context.slot`, and UTC timestamps.
3. Verify `final_slot >= anchor_slot`. Save redacted response to `raw/99_final_supply.json` and preserve the redacted `final_supply.request` metadata object (`provider: "helius"`, `method: "getTokenSupply"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `commitment: "finalized"`, `minContextSlot: <anchor_slot>`) in `reports/bundle.json`.

---

## Phase 7 — Reconciliation & Offline Validation

1. Assemble the redacted `reports/bundle.json` containing the complete `config` object, `anchor_provenance` from Phase 3, **mandatory `initial_supply.request` and `final_supply.request` metadata**, and **mandatory per-page `request` metadata** (including `paginationKey` proving Page 1 starts with `null`/omitted and every subsequent page matches the preceding page's returned `paginationKey`), then run the offline validator from the `GraveYield/grave-indexer` repository root:
   ```bash
   node scripts/d1/ext01_offline_validator.mjs --input ~/ext01-evidence/2026-12-14-run/reports/bundle.json
   ```
2. Verify exact `BigInt` equality:
   `sum(unique enumerated balances) == initial_supply_raw == final_supply_raw`.
3. Any mismatch, missing/invalid config field, unapproved extra key (e.g. `dataSlice`, `encoding`, `changedSinceSlot`) in `config`, `anchor_provenance`, supply requests, or per-page requests, missing/incomplete/contradictory request metadata, broken cursor chain, anchor provenance mismatch, or supply drift classifies the run as `BLOCKED`.

---

## Phase 8 — Evidence Generation & Manifest

1. Populate `reports/manifest.json` from `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json` (recording both `validator_implementation_commit_sha` and runtime `execution_checkout_commit_sha`, and leaving any uncollected fields explicitly marked `NOT COLLECTED`).
2. Generate detached SHA-256 digests:
   ```bash
   cd ~/ext01-evidence/2026-12-14-run && sha256sum raw/* logs/* reports/* > hashes/SHA256SUMS
   sha256sum -c hashes/SHA256SUMS
   ```
3. Run a local redaction scan confirming zero URLs, API keys, or secret values appear in any file.

---

## Phase 9 — Final Result Classification

- **`PARTIALLY VERIFIED`** (maximum ceiling): All checks passed, `paginationKey === null` within `20` pages, complete per-page request and cursor-chain evidence verified, `sum == initial == final`, inside `08:00–09:00 UTC`. Never classify as `VERIFIED` (multi-page enumeration is non-atomic).
- **`BLOCKED`**: Any stop condition triggered, anomaly detected, page cap reached, missing/broken request or cursor-chain evidence, mismatch, or window expired.

---

## Phase 10 — Stop and Escalation Procedure

1. On any stop condition, halt further RPC calls immediately, preserve all redacted partial responses/logs, compute `SHA256SUMS`, and record `classification: "BLOCKED"` with the exact failure code.
2. Do **not** switch to Alchemy, Token-2022, or unpaginated `getProgramAccounts`, and do **not** increase `limit` or `max_pages` during the window.
3. Escalate the redacted failure summary and manifest to the owner (`sethoshi18`) for post-window review.

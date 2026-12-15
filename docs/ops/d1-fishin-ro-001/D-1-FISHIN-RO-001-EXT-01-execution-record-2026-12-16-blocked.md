# D-1-FISHIN-RO-001-EXT-01 — Execution Record (Amendment 06: `COMPLETED_BLOCKED`)

**Sealed Outcome Record for Single Continuous Completion Window Execution (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Execution Record ID:** `D-1-FISHIN-RO-001-EXT-01-EXECUTION-RECORD-2026-12-16`
- **Authorization ID:** `D-1-FISHIN-RO-001-EXT-01`
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Governing Amendment:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-06` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-06-2026-12-15.md`, PR #63, owner-merged to `main` at `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1` on `2026-12-15T14:38:10Z`)
- **Execution Status:** **`COMPLETED_BLOCKED`**
- **Final Classification:** **`BLOCKED`**
- **Repository:** `GraveYield/grave-indexer` (`main` @ `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1`)
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace` (`node v26.14.0`, `sha256sum (GNU coreutils) 9.12`)
- **Raw Evidence Location (Outside Git):** `~/ext01-evidence/2026-12-16-ext01-completion` (sealed locally; zero raw evidence, credentials, or RPC URLs committed to this repository)
- **Preserved Historical Records (Unmodified / Append-Only):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` through `amendment-06-2026-12-15.md`
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-next-amendment-owner-authorization-2026-12-15.md` (PR #62, merged at `6166616d35eca98a48bf81dddfc64d485d263fd6`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` (`SCHEMA_COMPATIBLE_OBSERVED`; complete, do not repeat)

## 1. Execution Window & Disposition Summary

| Field | Recorded Value |
| --- | --- |
| **Approved Window (PHT)** | Wednesday, December 16, 2026, `02:00–06:00 PHT` |
| **Approved Window (UTC)** | Tuesday, December 15, 2026, `18:00–22:00 UTC` (`[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)`) |
| **Fresh Phase 1 Preflight** | Passed (5/5 gates) on clean `main` @ `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1` (`utc_preflight=2026-12-15T14:40:09Z`) |
| **Pinned Validator SHA-256** | `fc087c587a2a39f57aad58d0f6c3e3209136dd80161da54471f99d54cced7f11` (`scripts/d1/ext01_offline_validator.mjs`, `106/106` tests passing, unchanged since PR #63 merge) |
| **Execution Start (UTC / PHT)** | `2026-12-15T18:22:26Z` / `2026-12-16 02:22:26 PHT` (strictly inside approved window) |
| **Provider Endpoint Hostname** | `mainnet.helius-rpc.com` (`SNAPSHOTTER_RPC_URL`; Helius only, Alchemy excluded) |
| **Total RPC Calls Issued** | `3` sequential read-only requests (`getGenesisHash`, initial `getTokenSupply`, `getProgramAccountsV2` Page 1) |
| **Halt Trigger** | Phase 4 / Stop Condition #8 (`empty_page_anomaly`: Page 1 returned `0` accounts with non-null `paginationKey`) |
| **Execution Status** | **`COMPLETED_BLOCKED`** |
| **Final Classification** | **`BLOCKED`** |

## 2. Observed Live Mainnet-Beta Execution Sequence

All live requests were initiated solely by owner/operator `sethoshi18` from the `owner-controlled Termux workspace` inside `[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)` against Helius (`mainnet.helius-rpc.com`):

1. **Request 1 — `getGenesisHash` (`2026-12-15T18:22:27Z`):**
   - HTTP `200`; observed genesis hash `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d` matched Solana Mainnet-Beta exactly.
2. **Request 2 — Initial `getTokenSupply` (`2026-12-15T18:22:27Z`, `commitment: "finalized"`):**
   - Target LP mint: `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` (Raydium AMM V4 FISHIN/WSOL pool context `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP`).
   - HTTP `200`; `anchor_slot = 481905213`, `initial_supply_raw = 5812953404769`.
3. **Request 3 — `getProgramAccountsV2` Page 1 (`2026-12-15T18:22:27Z`):**
   - Parameters: program `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (Classic SPL Token only; Token-2022 excluded), `commitment: "finalized"`, `encoding: "base64"`, `withContext: true`, `minContextSlot: 481905213`, `filters: [{ memcmp: { offset: 0, bytes: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB" } }]` (no `dataSize` filter), `limit: 1000`, initial `paginationKey` omitted.
   - HTTP `200`; `result.context.slot = 481905216`, `result.value.accounts.length = 0`, `result.value.paginationKey !== null` (non-null cursor returned).
4. **Immediate Fail-Closed Halt:**
   - Per `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md` Phase 4 / Stop Condition #8 (`empty_page_anomaly`), execution halted immediately on Page 1.
   - **Zero further RPC calls were issued.** Subsequent pages (`page_2+`) and `final_supply` were not collected (`NOT COLLECTED`), and no retries or mid-window parameter/validator modifications were attempted.

## 3. Offline Phase 10 Sealing & Evidence Hygiene Verification

Offline Phase 10 sealing completed locally inside `~/ext01-evidence/2026-12-16-ext01-completion` with zero additional RPC calls:

- **Redaction Scan:** `REDACTION_CLEAN` across all `9` files (no URL schemes, API keys, bearer/auth headers, secret assignments, or Alchemy references present).
- **Deterministic Integrity Verification:** `hashes/SHA256SUMS` generated and verified `OK` via `sha256sum -c hashes/SHA256SUMS` for all `9` sealed files:
  - `logs/run.log`
  - `raw/00_genesis_hash.json` & `raw/00_genesis_hash.request.json`
  - `raw/01_initial_supply.json` & `raw/01_initial_supply.request.json`
  - `raw/page_1.json` & `raw/page_1.request.json`
  - `reports/env-versions.txt`
  - `reports/manifest.json`
- **Manifest Validation Outcomes:**
  - `status`: `"COMPLETED_BLOCKED"`
  - `pagination_summary.page_count`: `1` (`pagination_completed: false`, `termination_cursor: "NON_NULL_CURSOR_ON_EMPTY_PAGE_HALTED"`)
  - `offline_validator_status`: `"NOT_RUN_EARLY_STOP_BLOCKED"`
  - `evidence_binding_status`: `"PARTIAL_BLOCKED_EVIDENCE_HASHED"`
  - `redaction_scan_status`: `"REDACTION_CLEAN"`
  - `sha256sums_verification_status`: `"VERIFIED"`
  - `anomalies`: `["empty_page_with_non_null_cursor_page_1"]`
  - `failures`: `["empty_page_anomaly: Page 1 returned 0 accounts with non-null paginationKey (slot 481905216)"]`
  - `final_classification`: `"BLOCKED"`

## 4. Technical Root-Cause Finding

Helius `getProgramAccountsV2` iterates over the Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) keyspace in chunks and applies the `memcmp` filter (`offset: 0`, LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`) per chunk. When the initial scanned chunk contains zero matching accounts for that LP mint, Helius returns `accounts: []` together with a non-null `paginationKey` so the caller can advance to subsequent chunks until the scan terminates with `paginationKey === null`.

This behavior is consistent with Probe 02's earlier `SCHEMA_COMPATIBLE_OBSERVED` result (where the single sampled page also returned `0` accounts). Under the currently frozen EXT-01 technical rules—which disallow `dataSize` and mandate a fail-closed `BLOCKED` halt on any empty page carrying a non-null `paginationKey`—re-running EXT-01 under another schedule-only amendment without a technical-scope change is expected to hit the same Page 1 `empty_page_anomaly` halt.

## 5. Governance Boundaries & Next-Step Requirements

- **Window Closed:** The Amendment 06 single continuous completion window (`2026-12-16 02:00–06:00 PHT` / `2026-12-15 18:00–22:00 UTC`) is closed with disposition **`COMPLETED_BLOCKED`**. No further RPC calls are authorized under Amendment 06.
- **No Unfounded Status Promotion:** EXT-01 remains **`BLOCKED`** (not `PARTIALLY VERIFIED` and not `VERIFIED`). D5 Operational Acceptance remains `0/9` gates passed, and `OD-2` (provider infrastructure independence) remains `UNVERIFIED`.
- **Preserved Constraints:** Probe 02 is complete and must not be repeated. Previously unlocated first-run local evidence is not declared lost or deleted.
- **Requirement for Any Future Attempt:** Resolving `empty_page_anomaly` requires an explicit **technical-scope amendment** approved by owner `sethoshi18` (e.g., evaluating bounded empty-page cursor traversal with strict cycle detection and `dataSize: 165`, or migrating EXT-01 to a mint-indexed read method with verified finalized-slot provenance), accompanied by aligned updates to `scripts/d1/ext01_offline_validator.mjs`, `scripts/d1/ext01_offline_validator.test.mjs`, and operative EXT-01 runbooks before any new execution window is scheduled.

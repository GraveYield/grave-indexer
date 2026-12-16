# D-1-FISHIN-RO-001-EXT-01 — Execution Record (Amendment 07 / Option B2: `PARTIALLY VERIFIED`)

**Sealed Outcome Record for Single Continuous Completion Window Execution (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Execution Record ID:** `D-1-FISHIN-RO-001-EXT-01-EXECUTION-RECORD-2026-12-16-AMENDMENT-07`
- **Authorization ID:** `D-1-FISHIN-RO-001-EXT-01`
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Governing Amendment:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-07-2026-12-16.md`, PR #65, owner-merged to `main` at `17d780ac5a4415cfc98e57b3c4137c0867a3376d` on `2026-12-15T21:07:58Z`)
- **Execution Status:** **`COMPLETED_PARTIALLY_VERIFIED`**
- **Final Classification:** **`PARTIALLY VERIFIED`** (governance classification ceiling; never `VERIFIED`)
- **Repository:** `GraveYield/grave-indexer` (`main` @ `17d780ac5a4415cfc98e57b3c4137c0867a3376d`)
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace` (`node v26.14.0`, `sha256sum (GNU coreutils) 9.12`)
- **Raw Evidence Location (Outside Git):** `~/ext01-evidence/2026-12-16-ext01-amendment07-b2` (sealed locally; zero raw evidence, credentials, or RPC URLs committed to this repository)
- **Preserved Historical Records (Unmodified / Append-Only):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` through `amendment-07-2026-12-16.md`
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-execution-record-2026-12-16-blocked.md` (PR #64, merged at `7a4df9afb1216d79a18429f94dff67111f3a1eac` — Amendment 06 closed as `COMPLETED_BLOCKED`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-next-amendment-owner-authorization-2026-12-15.md` (PR #62, merged at `6166616d35eca98a48bf81dddfc64d485d263fd6`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` (`SCHEMA_COMPATIBLE_OBSERVED`; complete, do not repeat)

## 1. Execution Window & Disposition Summary

| Field | Recorded Value |
| --- | --- |
| **Approved Window (PHT)** | Wednesday, December 16, 2026, `10:00–13:00 PHT` |
| **Approved Window (UTC)** | Wednesday, December 16, 2026, `02:00–05:00 UTC` (`[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`) |
| **Fresh Phase 1 Preflight** | Passed on `main` @ `17d780ac5a4415cfc98e57b3c4137c0867a3376d` (`utc_preflight=2026-12-15T21:12:07Z`, `ANCESTOR_OK`, `VALIDATOR_UNCHANGED_OK`) |
| **Pinned Validator SHA-256** | `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527` (`scripts/d1/ext01_offline_validator.mjs`, `15/15` Option B2 tests passing, unchanged since PR #65 merge) |
| **Execution Start / End (UTC)** | `2026-12-16T02:11:24.292Z` – `2026-12-16T02:11:26.275Z` (`2026-12-16 10:11:24–10:11:26 PHT`, strictly inside approved window) |
| **Provider Endpoint Hostname** | `mainnet.helius-rpc.com` (`SNAPSHOTTER_RPC_URL`; Helius only, Alchemy excluded) |
| **Technical Method (Option B2)** | Hybrid Helius DAS `getTokenAccounts` discovery + finalized core-RPC `getMultipleAccounts` verification (`base64`, 165-byte Classic SPL Token layout) |
| **Total RPC Calls Issued** | `6` sequential read-only requests (`getGenesisHash`, initial `getTokenSupply`, `2` DAS `getTokenAccounts` pages, `1` `getMultipleAccounts` batch, final `getTokenSupply`) |
| **Execution Status** | **`COMPLETED_PARTIALLY_VERIFIED`** |
| **Final Classification** | **`PARTIALLY VERIFIED`** (`valid: true`, `failures: []`) |

## 2. Observed Live Mainnet-Beta Execution Sequence

All live requests were initiated solely by owner/operator `sethoshi18` from the `owner-controlled Termux workspace` inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` against Helius (`mainnet.helius-rpc.com`), targeting Raydium AMM V4 FISHIN/WSOL pool context `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP`, LP Mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded):

1. **Request 1 — `getGenesisHash` (`2026-12-16T02:11:25.196Z`):**
   - Verified exact Solana Mainnet-Beta genesis hash `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
2. **Request 2 — Initial `getTokenSupply` (`2026-12-16T02:11:25.501Z`, `commitment: "finalized"`):**
   - `anchor_slot = 482034595`, `initial_supply_raw = 5812953404769`, `initial_supply_decimals = 9`.
3. **Request 3 — Helius DAS `getTokenAccounts` Page 1 (`2026-12-16T02:11:25.603Z`):**
   - Parameters: `mint = CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, `limit = 1000`, `options.showZeroBalance = true`, initial `cursor` omitted.
   - Returned `7` token accounts, `last_indexed_slot = 482034597` (`>= anchor_slot` `482034595`), `cursor = NON_NULL`.
4. **Request 4 — Helius DAS `getTokenAccounts` Page 2 (`2026-12-16T02:11:25.811Z`):**
   - Returned `0` token accounts, `last_indexed_slot = 482034598` (`>= anchor_slot` `482034595`), `cursor = NULL` (clean terminal pagination page).
   - Discovery totals: `pages_processed = 2` (within `max_das_pages = 20`), `discovered_pubkey_count = 7`, `last_indexed_slot_range = 482034597–482034598`, `pagination_completed = true`.
5. **Request 5 — Core RPC `getMultipleAccounts` Batch 1/1 (`2026-12-16T02:11:25.918Z`):**
   - Parameters: deterministic ASCII codepoint-sorted batch of `7` pubkeys (within `gma_batch_size = 100`, `max_gma_batches = 200`), `commitment: "finalized"`, `encoding: "base64"`, `minContextSlot: 482034595`.
   - Verified all `7/7` accounts at finalized `slot = 482034599` (`>= anchor_slot` `482034595`); zero null accounts, zero non-SPL owners, zero Token-2022 accounts, and `das_vs_gma_balance_delta_count_diagnostic = 0`.
6. **Request 6 — Final `getTokenSupply` (`2026-12-16T02:11:26.275Z`, `commitment: "finalized"`, `minContextSlot: 482034595`):**
   - `final_supply_slot = 482034599` (`>= max GMA slot 482034599`), `final_supply_raw = 5812953404769`, `final_supply_decimals = 9`.

## 3. Offline Validator Reconciliation & Sealed Evidence Integrity

Offline validation executed via `scripts/d1/ext01_offline_validator.mjs` (`36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527`) against `~/ext01-evidence/2026-12-16-ext01-amendment07-b2` with zero additional RPC calls:

| Metric / Field | Verified Value |
| --- | --- |
| **`classification`** | **`PARTIALLY VERIFIED`** (`valid: true`, `failures: []`) |
| **`governance_approval_status`** | `technical_scope: OWNER_APPROVED_VIA_AMENDMENT_07`, `provider_hostname: OWNER_APPROVED_VIA_AMENDMENT_01` |
| **`unique_account_count` / `duplicate_count`** | `7` / `0` |
| **`initialized_count` / `initialized_sum_raw`** | `7` / `5812953404769` |
| **`frozen_count` / `frozen_sum_raw`** | `0` / `0` |
| **`enumerated_sum_raw`** | `5812953404769` |
| **`reconciliation`** | `initial_supply_match: true`, `final_supply_match: true`, `supply_drift_detected: false`, `decimals_match: true` |
| **`redaction_scan_status`** | `REDACTION_CLEAN` across all `15` sealed files |
| **`evidence_binding_status`** | `VERIFIED_AGAINST_SUPPLIED_MANIFEST` (`evidence_file_integrity_verified: true`, `verified_evidence_file_count: 15`) |
| **`sha256sum -c hashes/SHA256SUMS`** | `15/15` files verified `OK` |
| **Sealed `hashes/SHA256SUMS` SHA-256** | `61ea76f39c26ca153d0e9b7b80eccb61ebea9343fc47eccb245c5ece590f1dea` |
| **Sealed `reports/bundle.json` SHA-256** | `580eafb5974499b223f74dfb0f549b78b3476d4df928d545d938e67604e5999b` |

### Sealed Local Evidence Inventory (`15` Files Outside Git)

- `logs/run.log`
- `raw/00_genesis_hash.json` & `raw/00_genesis_hash.request.json`
- `raw/01_initial_supply.json` & `raw/01_initial_supply.request.json`
- `raw/02_das_page_1.json` & `raw/02_das_page_1.request.json`
- `raw/02_das_page_2.json` & `raw/02_das_page_2.request.json`
- `raw/03_gma_batch_1.json` & `raw/03_gma_batch_1.request.json`
- `raw/99_final_supply.json` & `raw/99_final_supply.request.json`
- `reports/bundle.json`
- `reports/env-versions.txt`

### Validator Evidence & Atomicity Notices (Preserved Verbatim)

- **Evidence Guarantees:** `file_integrity_against_supplied_manifest: VERIFIED`, `bundle_raw_response_consistency: VERIFIED`, `request_artifact_binding: VERIFIED_AGAINST_CAPTURED_REQUEST_ARTIFACTS`, `provider_source_authenticity: UNVERIFIED`, `actual_rpc_request_authenticity: UNVERIFIED`, `operator_recorded_metadata: OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED`.
- **Non-Atomic Notice:** Hybrid DAS `getTokenAccounts` discovery + batched finalized `getMultipleAccounts` verification is not an atomic single-slot snapshot; matching pre/post finalized supply does not rule out transfers between batches.

## 4. Governance Boundaries & Status Discipline

- **Window Closed:** The Amendment 07 single continuous completion window (`2026-12-16 10:00–13:00 PHT` / `2026-12-16 02:00–05:00 UTC`) is closed with disposition **`COMPLETED_PARTIALLY_VERIFIED`**. No further RPC calls are authorized under Amendment 07.
- **No Unfounded Status Promotion:** EXT-01 is classified **`PARTIALLY VERIFIED`** (never `VERIFIED`). Provider/source authenticity remains `UNVERIFIED`, D5 Operational Acceptance remains `0/9` gates passed, and `OD-2` (provider infrastructure independence) remains `UNVERIFIED`.
- **Preserved Constraints:** Probe 02 is complete and must not be repeated. Previously unlocated first-run local evidence is not declared lost or deleted. Raw evidence remains strictly outside Git trees, and `SNAPSHOTTER_RPC_URL` was unset from the operator shell immediately following sealing.

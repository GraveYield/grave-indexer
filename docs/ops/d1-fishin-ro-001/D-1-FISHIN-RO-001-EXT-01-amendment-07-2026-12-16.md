# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 07 (OWNER-APPROVED)

**Owner-Approved Technical-Scope Amendment (Option B2: Hybrid DAS `getTokenAccounts` Discovery + Finalized Core-RPC `getMultipleAccounts` Verification) & Replacement Execution Window (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07`
- **Authorization ID:** `D-1-FISHIN-RO-001-EXT-01`
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Authorization Status:** **`OWNER-APPROVED`**
- **Approval Record:** Owner `sethoshi18` explicitly selected **Option B2** (Hybrid Helius DAS `getTokenAccounts` mint-indexed pubkey discovery + core RPC finalized `getMultipleAccounts` 165-byte SPL Token verification, with hard `last_indexed_slot >= anchor_slot` watermark gate, DAS discovery-only balance semantics, `max_das_pages = 20`, and `max_gma_batches = 200`) and authorized the replacement single continuous three-hour execution window in the December 16, 2026 project conversation. Merging this PR to `main` by `sethoshi18` completes repository-level recording.
- **Amended & Preserved Historical Records (Append-Only — Unmodified):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` through `amendment-06-2026-12-15.md`
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-execution-record-2026-12-16-blocked.md` (PR #64, merged at `7a4df9afb1216d79a18429f94dff67111f3a1eac` — Amendment 06 closed as **`COMPLETED_BLOCKED`** on Page 1 `empty_page_anomaly`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` (`SCHEMA_COMPATIBLE_OBSERVED`; complete, do **not** repeat)
- **Aligned Operational Documents & Validator Files (Updated Together in This PR):**
  - `scripts/d1/ext01_offline_validator.mjs`
  - `scripts/d1/ext01_offline_validator.test.mjs`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json`
  - `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-pre-run-checklist.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md`
- **Repository:** `GraveYield/grave-indexer`
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace`
- **Execution Status:** **`OWNER-APPROVED — NOT EXECUTED (FRESH PREFLIGHT & START-OF-WINDOW GATES REQUIRED)`**

---

## 1. Prior Window Disposition (Amendment 06)

- **Closed window:** Amendment 06 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-06`, PR #63 `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1`) executed inside `[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)` and halted fail-closed on Page 1 (`empty_page_anomaly`) at `2026-12-15T18:22:27Z`.
- **Recorded outcome:** **`COMPLETED_BLOCKED`** (`final_classification = BLOCKED`), sealed offline and merged to `main` via PR #64 (`7a4df9afb1216d79a18429f94dff67111f3a1eac`).
- **Rationale for technical-scope amendment:** Helius `getProgramAccountsV2` scans the Classic SPL Token (`Tokenkeg...`) keyspace in chunks and emits empty pages with non-null `paginationKey` when a chunk contains no matching LP mint accounts. Option B2 replaces full-program chunk scanning with mint-indexed pubkey discovery (`getTokenAccounts`) backed by finalized core-RPC account verification (`getMultipleAccounts`).

---

## 2. Owner-Approved Technical Scope (Option B2)

All cluster, target, provider, and classification boundaries remain unchanged:
- **Cluster:** Solana Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`).
- **Target:** Raydium AMM V4 FISHIN/WSOL pool context `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP`, LP Mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded).
- **Provider:** **Helius only** (`SNAPSHOTTER_RPC_URL`, exact bare lowercase hostname `mainnet.helius-rpc.com` per Amendment 01); Alchemy, standard `getProgramAccounts`, signing, transactions, and state changes remain prohibited.
- **Classification Ceiling:** **`PARTIALLY VERIFIED`** (never `VERIFIED`); any stop condition or anomaly forces **`BLOCKED`**.

### Required Sequential Read-Only Pipeline
1. **`getGenesisHash`**: Verify exact Mainnet-Beta genesis hash (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`).
2. **Initial `getTokenSupply` (`commitment: "finalized"`)**: Sole authoritative source of `anchor_slot` (`result.context.slot`) and `initial_supply_raw` (exact BigInt).
3. **Mint-Indexed Pubkey Discovery — Helius DAS `getTokenAccounts`**:
   - Sequential cursor-based pagination: `{ mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB", limit: 1000, options: { showZeroBalance: true }, ...(cursor && { cursor }) }` until `cursor` is null/absent.
   - **Bounds:** `das_limit = 1000`, `max_das_pages = 20` (up to 20,000 token accounts).
   - **Hard fail-closed guards:** `result.last_indexed_slot >= anchor_slot` on every page (`das_watermark_below_anchor` → `BLOCKED`); halt `BLOCKED` on empty `token_accounts` with non-null `cursor`, repeated/cyclic `cursor`, wrong `mint`, or duplicate `address` across pages.
   - **Discovery-only balance semantics:** DAS supplies the candidate pubkey set only. Discovered pubkeys are sorted deterministically via ASCII codepoint order (`a < b ? -1 : a > b ? 1 : 0`) before Step 4.
4. **Authoritative Finalized Verification — Core RPC `getMultipleAccounts`**:
   - Batch the sorted pubkeys in chunks of **≤ 100** (`gma_batch_size = 100`, `max_gma_batches = 200`): `getMultipleAccounts([batchPubkeys, { commitment: "finalized", encoding: "base64", minContextSlot: anchor_slot }])`.
   - **Hard fail-closed guards:** `result.context.slot >= anchor_slot`; `result.value.length === batchPubkeys.length`; zero `null` account entries (closed/missing account → `BLOCKED`); every account must satisfy `account.owner === TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`, `executable === false`, strict `base64` 165-byte Classic SPL Token layout, offset `0..32` === LP mint, offset `64..72` u64 LE authoritative balance, and byte `108` in `{1 (Initialized), 2 (Frozen)}`.
   - Mid-run per-account deltas between DAS `amount` and finalized `getMultipleAccounts` `amount` are logged as diagnostic only and do not block if finalized supply reconciles exactly.
5. **Final `getTokenSupply` (`commitment: "finalized"`, `minContextSlot: anchor_slot`)**:
   - Verify `final_slot >= max_gma_slot`, `final_supply_raw === initial_supply_raw` (zero supply drift), and matching `decimals`.
6. **Offline Completeness Reconciliation (`scripts/d1/ext01_offline_validator.mjs`)**:
   - Exact BigInt equality: `sum(finalized_gma_amounts) === initial_supply_raw === final_supply_raw`.

---

## 3. Owner-Approved Replacement Execution Window & Validator Pin

| Field | Approved Value |
| --- | --- |
| **Authorization Status** | **`OWNER-APPROVED`** |
| **Approved Execution Window (PHT)** | **Wednesday, December 16, 2026, `10:00–13:00 PHT`** (`10:00 AM–1:00 PM PHT`) |
| **Approved Execution Window (UTC)** | **Wednesday, December 16, 2026, `02:00–05:00 UTC`** |
| **Duration & Structure** | **Three (3) continuous hours — single end-to-end completion window** |
| **Validator Interval** | **`[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`** — inclusive start `2026-12-16T02:00:00Z`, exclusive hard expiration `2026-12-16T05:00:00Z` |
| **Operator & Environment** | `sethoshi18` from `owner-controlled Termux workspace` |
| **Prior Validator Commit (`prior_validator_implementation_commit_sha`)** | `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1` (PR #63, SHA-256 `fc087c587a2a39f57aad58d0f6c3e3209136dd80161da54471f99d54cced7f11`) |
| **Amendment 07 Validator SHA-256** | `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527` (`15/15` Option B2 validator unit tests passing) |

---

## 4. Explicit Non-Authorization & Pre-Execution Gates

Before any EXT-01 RPC call may occur inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` (`2026-12-16 10:00–13:00 PHT`):
1. This PR must be owner-merged to `main` by `sethoshi18` before `2026-12-16T02:00:00Z` (`2026-12-16 10:00 PHT`).
2. Fresh local Phase 1 preflight must pass on clean `main` inside the `owner-controlled Termux workspace` verifying validator SHA-256 `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527`.
3. `sethoshi18` must explicitly confirm start-of-window authorization strictly inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`.

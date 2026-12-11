# D-1-FISHIN-RO-001-EXT-01 — Pre-Run Checklist

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18`  
**Execution Environment:** Owner-controlled Termux workspace (Android ARM64)  
**Approved Execution Window:** `2026-12-14 08:00–09:00 UTC` (`16:00–17:00 PHT`)  
**Hard Expiration:** `2026-12-14T09:00:00Z`

---

## 1. Governance & Authorization Confirmation

- [ ] **Owner authorization active:** `D-1-FISHIN-RO-001-EXT-01` confirmed `APPROVED` in `GraveYield/grave-indexer` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`, PR #36 / PR #37).
- [ ] **Window check:** Current UTC time is within `2026-12-14T08:00:00Z` – `2026-12-14T09:00:00Z`. **Zero RPC calls are permitted before `08:00 UTC` or after `09:00 UTC`.**
- [ ] **Operator identity confirmed:** Executed solely by `sethoshi18` from the owner-controlled Termux workspace.

## 2. Repository & Code Revision Verification (Two-Revision Distinction)

- [ ] **Validator implementation revision (`validator_implementation_commit_sha`):** `bd0cd8df0e33f5364477286dba50df579a372b62` (exact commit containing the P1-corrected `scripts/d1/ext01_offline_validator.mjs` and `scripts/d1/ext01_offline_validator.test.mjs`).
- [ ] **Execution checkout revision (`execution_checkout_commit_sha`):** Record the actual runtime `git rev-parse HEAD` and `git branch --show-current` in `reports/manifest.json`.
- [ ] **Ancestor & validator immutability check (when checkout is later than the pinned validator implementation commit):**
  ```bash
  git merge-base --is-ancestor bd0cd8df0e33f5364477286dba50df579a372b62 HEAD
  git diff --quiet bd0cd8df0e33f5364477286dba50df579a372b62 HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
  ```
- [ ] `GraveYield/graveyield-protocol` reference baseline recorded (`main @ b7291c5ad2c101e4ef9ed23a02bace33f5a7b9fb`, PR #155).
- [ ] Confirm `git status` is clean and no evidence output directory resides inside a git-tracked path.

## 3. Target, Method & Frozen Limits Verification

- [ ] **Cluster:** Solana Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`)
- [ ] **Pool (context):** `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP` (Raydium AMM V4 `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`)
- [ ] **LP Mint:** `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`
- [ ] **Token Program:** `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (Classic SPL Token **only**; Token-2022 excluded)
- [ ] **Provider & Secret Ref:** Helius via `SNAPSHOTTER_RPC_URL` **only** (Alchemy `GY_REVALIDATION_RPC_URL` excluded)
- [ ] **Method & Commitment:** `getProgramAccountsV2`, `commitment: "finalized"`, `withContext: true`, `memcmp` at offset `0` on LP mint, **no** `dataSize` filter
- [ ] **Frozen Limits:** `limit = 1000`, `max_pages = 20` (enforced strictly as exact frozen values by the offline validator; do not alter during window)

## 4. Anchor Slot Provenance (Established at Window Start)

- [ ] **Anchor slot value:** `PENDING — ESTABLISHED AT WINDOW START`
- [ ] **Sole authoritative source:** Derived **solely** from `initial_supply.result.context.slot` of the Phase 3 initial `getTokenSupply` call on `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `commitment: "finalized"`. No independently supplied slot override is permitted.
- [ ] **Recorded provenance fields:** Record `anchor_provenance` (`method: "getTokenSupply"`, `commitment: "finalized"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `response_context_slot`, `timestamp_utc`) in the bundle and manifest, pass `anchor_slot` as `minContextSlot` on every `getProgramAccountsV2` page and the final `getTokenSupply` call, and verify every page slot and the final supply slot are `>= anchor_slot`.

## 5. Non-Secret Local Environment & Secret-Presence Check

- [ ] **Secret presence (no readback):**
  ```bash
  test -n "${SNAPSHOTTER_RPC_URL:-}" && echo "SNAPSHOTTER_RPC_URL=SET" || echo "SNAPSHOTTER_RPC_URL=UNSET"
  ```
- [ ] **Hostname check (in-memory only; never print URL/key/query):** Confirm `new URL(process.env.SNAPSHOTTER_RPC_URL).hostname` matches Helius without printing the URL.
- [ ] **Required tools:** `node -v`, `sha256sum --version | head -n 1`, `date -u +"%Y-%m-%dT%H:%M:%SZ"` verified and recorded.
- [ ] **Isolated output directory ready:** e.g. `~/ext01-evidence/2026-12-14-run/{raw,logs,reports,hashes}` created outside any git repo; sufficient disk space verified via `df -h "$HOME"`.
- [ ] **Offline validator ready (run from `GraveYield/grave-indexer` repo root):**
  ```bash
  node --test scripts/d1/ext01_offline_validator.test.mjs
  ```
  Confirm all `70/70` tests pass locally prior to the window.
- [ ] **Schema alignment prerequisite:** Operator's redacted Helius `getProgramAccountsV2` probe request/response verified against `withContext: true` and `minContextSlot` envelope before issuing Page 1.

## 6. Explicit Stop Conditions (Halt Immediately -> `BLOCKED`)

Stop immediately and classify the run as `BLOCKED` if any of the following occurs:
1. Current UTC time is before `2026-12-14T08:00:00Z` or reaches `2026-12-14T09:00:00Z`.
2. `getGenesisHash` != `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
3. Any HTTP non-200, JSON-RPC `error`, HTTP `429`, or request timeout.
4. Missing or malformed `result.context.slot`, `result.value.accounts`, or `result.value.paginationKey`.
5. Any page `result.context.slot < anchor_slot` or `final_slot < anchor_slot`, or any mismatch between `anchor_slot`, `min_context_slot`, `anchor_provenance.response_context_slot`, and `initial_supply.result.context.slot`.
6. Empty page (`accounts.length === 0`) with non-null `paginationKey`.
7. Repeated or cyclic `paginationKey`, broken cursor-chain continuity between a page's `request.paginationKey` and the previous page's returned `paginationKey`, non-null input cursor on Page 1, or `page 20` returning non-null `paginationKey`.
8. Any duplicate token-account pubkey, wrong program owner, wrong LP mint, non-165-byte layout, `uninitialized` / invalid state, or invalid raw u64 amount.
9. `sum(unique balances) != initial_supply_raw`, `sum(unique balances) != final_supply_raw`, or `initial_supply_raw != final_supply_raw`.
10. Any missing, empty, malformed, contradictory, or out-of-scope field in `config`, `anchor_provenance`, mandatory `initial_supply.request` / `final_supply.request` metadata (including `minContextSlot === anchor_slot` on `final_supply.request`), or mandatory per-page `request` metadata (including any unknown/unapproved extra key such as `dataSlice`, `encoding`, or `changedSinceSlot`, or wrong provider, method, commitment, token program, LP mint, filters, `withContext`, `minContextSlot`, `limit`, or `max_pages`).

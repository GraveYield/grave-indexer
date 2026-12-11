# D-1-FISHIN-RO-001-EXT-01 — Pre-Run Checklist

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18`  
**Execution Environment:** `owner-controlled Termux workspace` (Android ARM64)  
**Approved Execution Window:** `2026-12-14 08:00–09:00 UTC` (`16:00–17:00 PHT`) — inclusive start `2026-12-14T08:00:00Z`, exclusive hard expiration `2026-12-14T09:00:00Z`  
**Hard Expiration:** `2026-12-14T09:00:00Z`

---

## 1. Governance & Authorization Confirmation

- [ ] **Owner authorization active:** `D-1-FISHIN-RO-001-EXT-01` confirmed `APPROVED` in `GraveYield/grave-indexer` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`, PR #36 / PR #37).
- [ ] **Window check:** Current UTC time is within `[2026-12-14T08:00:00Z, 2026-12-14T09:00:00Z)`. **Zero RPC calls are permitted before `08:00 UTC` or at/after `09:00 UTC`.**
- [ ] **Operator & environment confirmed:** Executed solely by `sethoshi18` from the `owner-controlled Termux workspace`; all three (`authorization_id`, `operator`, `execution_environment`) are validated fail-closed by the offline validator.

## 2. Repository & Code Revision Verification (Two-Revision Distinction)

- [ ] **Previous validator implementation revision (`prior_validator_implementation_commit_sha`):** `bd0cd8df0e33f5364477286dba50df579a372b62` (historical pin prior to this consolidated PR #43 pass).
- [ ] **Current validator implementation revision (`validator_implementation_commit_sha`):** `2ed5989c9f793d8f91b7d58ea2d86694f930ddb7`.
- [ ] **Execution checkout revision (`execution_checkout_commit_sha`):** Record the actual runtime `git rev-parse HEAD` and `git branch --show-current` in `reports/manifest.json`.
- [ ] **Ancestor & validator immutability check (when checkout is later than the pinned validator implementation commit `2ed5989c9f793d8f91b7d58ea2d86694f930ddb7`):**
  ```bash
  git merge-base --is-ancestor 2ed5989c9f793d8f91b7d58ea2d86694f930ddb7 HEAD
  git diff --quiet 2ed5989c9f793d8f91b7d58ea2d86694f930ddb7 HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
  ```
- [ ] `GraveYield/graveyield-protocol` reference baseline recorded (`main @ b7291c5ad2c101e4ef9ed23a02bace33f5a7b9fb`, PR #155).
- [ ] Confirm `git status` is clean and no evidence output directory resides inside a git-tracked path.

## 3. Target, Provider Identity, Method & Frozen Limits Verification

- [ ] **Cluster identity:** Solana Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) — establishes cluster identity only (distinct from provider identity).
- [ ] **Pool (context):** `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP` (Raydium AMM V4 `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`)
- [ ] **LP Mint:** `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`
- [ ] **Token Program:** `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (Classic SPL Token **only**; Token-2022 excluded)
- [ ] **Provider, Secret Ref & Safe Hostname Identity:** Helius via `config.endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"` **only** (Alchemy `GY_REVALIDATION_RPC_URL` excluded), plus `provider_identity` (`provider: "helius"`, `endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`, `classification_method: "hostname_allowlist"`, `endpoint_hostname: "mainnet.helius-rpc.com"` — bare lowercase hostname only, never a URL/key/query).
- [ ] **Method, Commitment & Pinned Encoding:** `getProgramAccountsV2`, `commitment: "finalized"`, `encoding: "base64"` (strictly pinned; `jsonParsed`, `base58`, and `base64+zstd` rejected), `withContext: true`, `memcmp` at offset `0` on LP mint, **no** `dataSize` filter.
- [ ] **Canonical Request Keys Only:** Use canonical field names (`token_program`, `withContext`, `minContextSlot`, `paginationKey`, `encoding`); legacy/duplicate aliases (`programId`, `with_context`, `min_context_slot`, `pagination_key`) fail closed.
- [ ] **Frozen Limits:** `limit = 1000`, `max_pages = 20` (enforced strictly as exact frozen values by the offline validator; do not alter during window).

## 4. Anchor Slot Provenance (Established at Window Start)

- [ ] **Anchor slot value:** `PENDING — ESTABLISHED AT WINDOW START`
- [ ] **Sole authoritative source:** Derived **solely** from `initial_supply.result.context.slot` of the Phase 3 initial `getTokenSupply` call on `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `commitment: "finalized"`. No independently supplied slot override is permitted.
- [ ] **Recorded provenance fields:** Record `anchor_provenance` (`method: "getTokenSupply"`, `commitment: "finalized"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `response_context_slot`, `timestamp_utc` within `initial_supply` request/response interval) in the bundle and manifest, pass `anchor_slot` as `minContextSlot` on every `getProgramAccountsV2` page and the final `getTokenSupply` call, and verify every page slot and the final supply slot are `>= anchor_slot`.

## 5. Non-Secret Local Environment & Secret-Presence Check

- [ ] **Secret presence & safe allowlisted hostname check (in-memory only; never print URL/key/query):**
  ```bash
  node -e '
  const raw = process.env.SNAPSHOTTER_RPC_URL || "";
  if (!raw) { console.error("SNAPSHOTTER_RPC_URL=UNSET"); process.exit(1); }
  const host = new URL(raw).hostname.toLowerCase();
  if (host !== "mainnet.helius-rpc.com") { console.error("PROVIDER_HOST_BLOCKED"); process.exit(1); }
  console.log(`SNAPSHOTTER_RPC_URL=SET endpoint_hostname=${host}`);
  '
  ```
- [ ] **Required tools:** `node -v`, `sha256sum --version | head -n 1`, `date -u +"%Y-%m-%dT%H:%M:%SZ"` verified and recorded.
- [ ] **Isolated output directory ready:** e.g. `~/ext01-evidence/2026-12-14-run/{raw,logs,reports,hashes}` created outside any git repo; sufficient disk space verified via `df -h "$HOME"`.
- [ ] **Offline validator ready (run from `GraveYield/grave-indexer` repo root):**
  ```bash
  node --test scripts/d1/ext01_offline_validator.test.mjs
  ```
  Confirm all `91/91` tests pass locally prior to the window.
- [ ] **Schema alignment prerequisite:** Operator's redacted Helius `getProgramAccountsV2` probe request/response verified against `encoding: "base64"`, `withContext: true`, and `minContextSlot` envelope before issuing Page 1.
- [ ] **Post-run redaction, hashing & bound validation procedures ready:** Confirm availability of the fail-closed redaction scanner (`EXT-01-evidence-handling.md` §1.4), empty-dir-safe `SHA256SUMS` generator (§1.5), and `--evidence-dir` bound validation command (§2).

## 6. Explicit Stop Conditions (Halt Immediately -> `BLOCKED`)

Stop immediately and classify the run as `BLOCKED` if any of the following occurs:
1. Current UTC time is before `2026-12-14T08:00:00Z` or reaches `2026-12-14T09:00:00Z`, or any operation's `request_timestamp_utc` / `response_timestamp_utc` is missing, non-calendar-valid, outside `[08:00:00Z, 09:00:00Z)`, or non-monotonic.
2. `authorization_id`, `operator`, `execution_environment`, `config.endpoint_secret_ref`, or `provider_identity` (including allowlisted `endpoint_hostname`) is missing, mismatched, or contains any URL/secret string.
3. `getGenesisHash` != `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
4. Missing, non-numeric, or non-200 `httpStatus` on `initial_supply`, any page, or `final_supply`; any JSON-RPC `error`, HTTP `429`, or request timeout.
5. Missing or malformed `result.context.slot`, `result.value.accounts`, or `result.value.paginationKey`.
6. Any page `result.context.slot < anchor_slot` or `final_slot < anchor_slot`, or any mismatch between `anchor_slot`, `min_context_slot`, `anchor_provenance.response_context_slot`, and `initial_supply.result.context.slot`.
7. Empty page (`accounts.length === 0`) with non-null `paginationKey`.
8. Repeated or cyclic `paginationKey`, broken cursor-chain continuity between a page's `request.paginationKey` and the previous page's returned `paginationKey`, non-null input cursor on Page 1, or `page 20` returning non-null `paginationKey`.
9. Any duplicate token-account pubkey, wrong program owner, `account.executable !== false`, wrong LP mint, non-`base64` account payload (including `jsonParsed`, `base58`, `base64+zstd`), malformed base64, non-165-byte layout, `uninitialized` / invalid state, or invalid raw u64 amount.
10. `sum(unique balances) != initial_supply_raw`, `sum(unique balances) != final_supply_raw`, `initial_supply_raw != final_supply_raw`, invalid decimals (`< 0`, `> 255`, or non-integer), or `initial_supply.decimals != final_supply.decimals`.
11. Any missing, empty, malformed, contradictory, aliased (`programId`, `with_context`, `min_context_slot`, `pagination_key`), or out-of-scope field in `config`, `provider_identity`, `anchor_provenance`, `evidence_binding`, mandatory `initial_supply.request` / `final_supply.request` metadata (including `minContextSlot === anchor_slot` on `final_supply.request`), or mandatory per-page `request` metadata (including any unknown/unapproved extra key such as `dataSlice` or `changedSinceSlot`, or `encoding !== "base64"`).
12. Any redaction scan violation or scanner error (`EXT-01-evidence-handling.md` §1.4), missing/tampered file in `hashes/SHA256SUMS`, or raw-evidence-to-bundle payload mismatch under `--evidence-dir`.

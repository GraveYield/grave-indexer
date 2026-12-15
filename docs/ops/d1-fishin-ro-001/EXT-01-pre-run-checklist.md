# D-1-FISHIN-RO-001-EXT-01 — Pre-Run Checklist

**Authorization ID:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`)  
**Designated Operator:** `sethoshi18`  
**Execution Environment:** `owner-controlled Termux workspace` (Android ARM64)  
**Approved Execution Window (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07` — `OWNER-APPROVED` 2026-12-15 via PR #62 owner-authorization record):** `2026-12-16 02:00–05:00 UTC` (`2026-12-16 10:00–13:00 PHT` / `10:00 AM–1:00 PM PHT`, Wednesday) — single continuous 3-hour end-to-end completion window, inclusive start `2026-12-16T02:00:00Z`, exclusive hard expiration `2026-12-16T05:00:00Z`
**Hard Expiration:** `2026-12-16T05:00:00Z` *(supersedes Amendment 05 `14:00–15:00 UTC`, disposition `SUPERSEDED — NOT EXECUTED`; if any start gate is missed or this window expires, EXT-01 remains `BLOCKED`)*

---

## 1. Governance & Authorization Confirmation

- [ ] **Owner authorization active:** `D-1-FISHIN-RO-001-EXT-01` (`D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`, PR #36 / PR #37), `D-1-FISHIN-RO-001-EXT-01-next-amendment-owner-authorization-2026-12-15.md` (PR #62, `6166616d35eca98a48bf81dddfc64d485d263fd6`), and `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07` (`D-1-FISHIN-RO-001-EXT-01-amendment-07-2026-12-16.md`, **`OWNER-APPROVED`**; superseding Amendment 05 `14:00–15:00 UTC`, disposition `SUPERSEDED — NOT EXECUTED`) confirmed merged on `main`.
- [x] **Numeric pagination limits owner-approved (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`):** `limit = 1000`, `max_pages = 20` approved in `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md`; enforced via `config.pagination_limits_approval_ref: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"`.
- [x] **Exact bare Helius hostname owner-approved (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`):** `mainnet.helius-rpc.com` confirmed and approved for `SNAPSHOTTER_RPC_URL` in `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md`; enforced via `provider_identity.hostname_approval_ref: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"`.
- [ ] **Gate sequence & window reconfirmation:** Confirmed in order before `2026-12-16T02:00:00Z` (`2026-12-16 10:00 PHT`): (1) Amendment 07 (`OWNER-APPROVED` via PR #62) and aligned validator PR merged to `main` by `sethoshi18`, (2) completed Probe 02 classification (`SCHEMA_COMPATIBLE_OBSERVED`) and its limitations acknowledged (Probe 02 must not be repeated), (3) fresh local Phase 1 preflight passed on clean `main`, and (4) explicit start-of-window confirmation inside `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)` (`2026-12-16 10:00–13:00 PHT`). **Zero RPC calls are permitted before `02:00 UTC` or at/after `05:00 UTC`.** If any gate is incomplete or the window expires, EXT-01 remains `BLOCKED`.
- [ ] **Operator & environment confirmed:** Executed solely by `sethoshi18` from the `owner-controlled Termux workspace`; all three (`authorization_id`, `operator`, `execution_environment`) are validated fail-closed by the offline validator.

## 2. Repository & Code Revision Verification (Two-Revision Distinction)

- [ ] **Previous validator implementation revision (`prior_validator_implementation_commit_sha`):** `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1` (merged PR #61, enforcing superseded Amendment 05 `14:00–15:00 UTC` window; SHA-256 `d8ea0f82c13b3c19decd0b2dd93150a677cb4032ef3cba71165dd23861889276`).
- [ ] **Target validator implementation revision (`validator_implementation_commit_sha`):** Merged Amendment 07 PR commit SHA on `main` (enforcing `[2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z)`; pinned `scripts/d1/ext01_offline_validator.mjs` SHA-256 `36ddf4d15e26b31bc35c0de7371429b93888acd3e08d926ca38c2c42d1119527`); record in `reports/manifest.json`.
- [ ] **Execution checkout revision (`execution_checkout_commit_sha`):** Record the actual runtime `git rev-parse HEAD` and `git branch --show-current` in `reports/manifest.json`.
- [ ] **Ancestor & validator immutability check (using the merged Amendment 07 validator commit SHA, not `0e1047c0ece84e6ca2b1be8cf55c132ae8d36ca1`):**
  ```bash
  VALIDATOR_SHA="<MERGED_AMENDMENT_06_PR_COMMIT_SHA>"
  git merge-base --is-ancestor "$VALIDATOR_SHA" HEAD
  git diff --quiet "$VALIDATOR_SHA" HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
  sha256sum scripts/d1/ext01_offline_validator.mjs
  ```
- [ ] `GraveYield/graveyield-protocol` reference baseline recorded (`main @ b7291c5ad2c101e4ef9ed23a02bace33f5a7b9fb`, PR #155).
- [ ] Confirm `git status` is clean and no evidence output directory resides inside a git-tracked path.

## 3. Target, Provider Identity, Method & Pagination Configuration Verification

- [ ] **Cluster identity (structured genesis operation):** Solana Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) recorded as a structured `getGenesisHash` operation (`request`, `httpStatus: 200`, UTC timestamps inside window preceding `initial_supply`, `result`) — establishes cluster identity only (distinct from provider identity). Plain-string `genesis_hash` fails closed.
- [ ] **Pool (context):** `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP` (Raydium AMM V4 `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`)
- [ ] **LP Mint:** `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`
- [ ] **Token Program:** `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (Classic SPL Token **only**; Token-2022 excluded)
- [ ] **Provider, Secret Ref & Owner-Confirmed Hostname Identity:** Helius via `config.endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"` **only** (Alchemy `GY_REVALIDATION_RPC_URL` excluded), plus `provider_identity` (`provider: "helius"`, `endpoint_secret_ref: "SNAPSHOTTER_RPC_URL"`, `classification_method: "hostname_allowlist"`, bare lowercase `endpoint_hostname`, and `hostname_approval_ref` once owner-confirmed — never a URL, port, path, query, or credential).
- [ ] **Option B2 Methods, Commitment & Pinned Encoding:** Helius DAS `getTokenAccounts` (`mint = LP_MINT`, `limit = 1000`, `max_das_pages = 20`, `options.showZeroBalance = true`, hard `last_indexed_slot >= anchor_slot`) for pubkey discovery + core RPC `getMultipleAccounts` (`commitment: "finalized"`, `encoding: "base64"`, `minContextSlot: anchor_slot`, `gma_batch_size = 100`, `max_gma_batches = 200`) for authoritative 165-byte Classic SPL Token verification.
- [ ] **Canonical Request Keys Only:** Use canonical Option B2 field names (`mint`, `limit`, `cursor`, `options.showZeroBalance`, `pubkeys`, `commitment`, `encoding`, `minContextSlot`); legacy/duplicate aliases (`addresses`, `min_context_slot`) fail closed.
- [ ] **Pagination Limits (Owner-Approved via `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`):** `limit = 1000`, `max_pages = 20` (`config.pagination_limits_approval_ref: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"`). Do not alter approved values during the window.

## 4. Anchor Slot Provenance (Established at Window Start)

- [ ] **Anchor slot value:** `PENDING — ESTABLISHED AT WINDOW START`
- [ ] **Sole authoritative source:** Derived **solely** from `initial_supply.result.context.slot` of the Phase 3 initial `getTokenSupply` call on `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `commitment: "finalized"`. No independently supplied slot override is permitted.
- [ ] **Recorded provenance fields:** Record `anchor_provenance` (`method: "getTokenSupply"`, `commitment: "finalized"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `response_context_slot`, `timestamp_utc` within `initial_supply` request/response interval) in the bundle and manifest, verify `last_indexed_slot >= anchor_slot` on every DAS `getTokenAccounts` page, pass `anchor_slot` as `minContextSlot` on every `getMultipleAccounts` batch and the final `getTokenSupply` call, and verify every GMA batch slot and final supply slot are `>= anchor_slot` (with `final_supply.slot >= max_gma_slot`).

## 5. Non-Secret Local Environment & Secret-Presence Check

- [ ] **Secret presence & safe owner-confirmed hostname check (in-memory only; never print URL/key/query):**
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
- [ ] **Isolated output directory ready:** e.g. `~/ext01-evidence/2026-12-15-run/{raw,logs,reports,hashes}` created outside any git repo; sufficient disk space verified via `df -h "$HOME"`.
- [ ] **Offline validator ready (run from `GraveYield/grave-indexer` repo root):**
  ```bash
  node --test scripts/d1/ext01_offline_validator.test.mjs
  ```
  Confirm all `15/15` tests pass locally prior to the window.
- [ ] **Mandatory Schema Probe 02 prerequisite (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02`, PR #55 / PR #59):** Documented Probe 02 outcome is **`SCHEMA_COMPATIBLE_OBSERVED`**, with all limitations preserved (sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; full enumeration, supply reconciliation, and EXT-01 readiness were not established). Probe 02 is complete and does not need to be repeated; preserve its classification and limitations without overstating EXT-01 readiness.
- [ ] **Post-run redaction, hashing & bound integrity procedures ready:** Confirm availability of the fail-closed redaction scanner (`EXT-01-evidence-handling.md` §1.5), empty-dir-safe `SHA256SUMS` generator covering `reports/bundle.json` and sanitized request/response artifacts (§1.6), and `--evidence-dir` bound integrity validation command (§2). Remember that SHA-256 checks establish supplied-manifest integrity only — never provider or request authenticity.

## 6. Explicit Stop Conditions (Halt Immediately -> `BLOCKED`)

Stop immediately and classify the run as `BLOCKED` if any of the following occurs:
1. Missing canonical owner approval for numeric pagination limits (`pagination_limits_unapproved`) or exact Helius hostname (`provider_hostname_approval_missing`).
2. Current UTC time is before `2026-12-16T02:00:00Z` or reaches `2026-12-16T05:00:00Z`, or any operation's (`genesis_hash`, `initial_supply`, pages, `final_supply`) `request_timestamp_utc` / `response_timestamp_utc` is missing, non-calendar-valid, outside `[02:00:00Z, 05:00:00Z)`, or non-monotonic, or `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07` PR merge / fresh Phase 1 preflight is incomplete.
3. `authorization_id`, `operator`, `execution_environment`, `config.endpoint_secret_ref`, or `provider_identity` (including owner-confirmed `endpoint_hostname`) is missing, mismatched, or contains any URL/port/path/query/secret string.
4. `genesis_hash` is a plain string, lacks `request` / numeric `httpStatus === 200` / valid UTC timestamps, occurs after `initial_supply`, or returns != `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
5. Missing, non-numeric, or non-200 `httpStatus` on `genesis_hash`, `initial_supply`, any page, or `final_supply`; any JSON-RPC `error`, HTTP `429`, or request timeout.
6. Missing or malformed DAS `result.last_indexed_slot` / `token_accounts` (`last_indexed_slot < anchor_slot`) or GMA `result.context.slot` / `result.value` (including any `null` account).
7. Any page `result.context.slot < anchor_slot` or `final_slot < anchor_slot`, or any mismatch between `anchor_slot`, `min_context_slot`, `anchor_provenance.response_context_slot`, and `initial_supply.result.context.slot`.
8. Empty DAS page (`token_accounts.length === 0`) with non-null `cursor`.
9. Repeated or cyclic DAS `cursor`, broken cursor-chain continuity, non-null input cursor on DAS Page 1, reaching `max_das_pages = 20` with non-null `cursor`, or exceeding `max_gma_batches = 200`.
10. Any duplicate token-account pubkey, wrong program owner, `account.executable !== false`, wrong LP mint, non-`base64` account payload (including `jsonParsed`, `base58`, `base64+zstd`), malformed base64, non-165-byte layout, `uninitialized` / invalid state, or invalid raw u64 amount.
11. `sum(unique balances) != initial_supply_raw`, `sum(unique balances) != final_supply_raw`, `initial_supply_raw != final_supply_raw`, invalid decimals (`< 0`, `> 255`, or non-integer), or `initial_supply.decimals != final_supply.decimals`.
12. Any missing, empty, malformed, contradictory, aliased (`programId`, `with_context`, `min_context_slot`, `pagination_key`), or out-of-scope field in `config`, `provider_identity`, `genesis_hash`, `anchor_provenance`, `evidence_binding`, mandatory `initial_supply.request` / `final_supply.request` metadata, or mandatory per-page `request` metadata.
13. Any redaction scan violation or scanner error (`EXT-01-evidence-handling.md` §1.5), missing/tampered `reports/bundle.json` or raw/request artifact in `hashes/SHA256SUMS`, symlink/traversal violation, prohibited URL/credential in a sanitized request artifact, or payload/request-artifact mismatch under `--evidence-dir`.

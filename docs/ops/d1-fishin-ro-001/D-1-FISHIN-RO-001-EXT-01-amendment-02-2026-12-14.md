# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 02

**Rescheduled Execution Window for Full Mainnet Read-Only Enumeration (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`
- **Parent authorization:** `D-1-FISHIN-RO-001`
- **Amended decision records (execution date/window only; preserved as append-only historical records):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
- **Operational documents aligned to the rescheduled window by this amendment:**
  - `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-pre-run-checklist.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json`
- **Related records (unchanged):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-2026-12-12.md` (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01`)
  - `docs/ops/d1-fishin-ro-001/EXT-01-schema-probe-rehearsal-2026-12-13.md`
- **Repository:** `GraveYield/grave-indexer`
- **Owner / Designated Operator:** `sethoshi18`
- **Approval Date:** `2026-12-14` (14 December 2026)
- **Approval Reference:** Owner's explicit renewed authorization in the governing governance conversation (`2026-12-14`)
- **Execution Status:** `SCHEDULED — NOT YET EXECUTED` (zero EXT-01 RPC calls initiated)

---

## 1. Disposition of Expired Execution Window

- **Expired window:** December 14, 2026, `08:00–09:00 UTC` (`16:00–17:00 PHT`), hard expiration `2026-12-14T09:00:00Z`.
- **Outcome:** The December 14, `16:00–17:00 PHT` (`08:00–09:00 UTC`) window **expired without execution**.
- **Confirmation:** **No RPC requests were made** and **no enumeration evidence was generated** during that missed window.

---

## 2. Renewed Owner-Approved Execution Schedule (Superseding Date/Window Only)

This amendment supersedes **only** the expired execution date and one-hour window in `D-1-FISHIN-RO-001-EXT-01`, `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`, and the operational runbook/checklist/evidence documents listed above:

| Field | Approved Value |
| --- | --- |
| **Execution Date (PHT)** | Tuesday, December 15, 2026 |
| **Execution Date (UTC)** | Monday, December 14, 2026 |
| **Execution Window** | **02:00–03:00 PHT** (**18:00–19:00 UTC** on December 14, 2026) |
| **Window Boundary Semantics** | Inclusive start `2026-12-14T18:00:00Z` (`2026-12-15T02:00:00+08:00`); exclusive hard expiration `2026-12-14T19:00:00Z` (`2026-12-15T03:00:00+08:00`) |
| **Operator & Environment** | `sethoshi18` from `owner-controlled Termux workspace` (unchanged) |
| **Execution Status** | **NOT YET EXECUTED** (documentation-only record; zero RPC calls performed) |

---

## 3. Preserved Technical Scope, Runbook, and Constraints

All previously approved technical scope, parameters, and restrictions remain **strictly unchanged**:

- **Scope:** `D-1-FISHIN-RO-001-EXT-01` full Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) read-only enumeration for FISHIN/WSOL LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, restricted to Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded).
- **Provider & Flow:** **Helius only** (`SNAPSHOTTER_RPC_URL` secret-managed reference; exact bare lowercase hostname `mainnet.helius-rpc.com`), through the previously approved `getProgramAccountsV2` flow.
- **Request Sequence & Commitment:** Preserve the existing approved runbook (`EXT-01-operator-runbook.md`), `finalized` commitment, `encoding: "base64"`, `withContext: true`, `minContextSlot: anchor_slot`, `memcmp` at offset `0` (no `dataSize` filter), and exact sequential flow (`getGenesisHash` -> initial `getTokenSupply` -> paginated `getProgramAccountsV2` -> final `getTokenSupply`).
- **Pagination Rules:** `limit = 1000`, `max_pages = 20`, termination strictly on `paginationKey === null`, short pages not treated as completion, empty page with non-null `paginationKey` treated as fail-closed anomaly.
- **Validation, Evidence & Stop Conditions:** Preserve all account/supply validation rules, fail-closed stop conditions, local redacted evidence bundle and SHA-256 manifest requirements (`EXT-01-evidence-handling.md`), and the maximum multi-page classification ceiling of `PARTIALLY VERIFIED` (never `VERIFIED`).

---

## 4. Required Pre-Window Pinned Validator Update Procedure (Separate PR & Gate)

Because this amendment is strictly **documentation-only**, `scripts/d1/ext01_offline_validator.mjs` (currently pinned at `6c71621e3423293c2d2ff8c271aa42477e595a94`) is intentionally unmodified here and still pins `WINDOW_START_UTC: "2026-12-14T08:00:00Z"` and `WINDOW_END_UTC: "2026-12-14T09:00:00Z"`.

Before the operator initiates any RPC call in the rescheduled window (`2026-12-14T18:00:00Z`), the following **separately authorized validator alignment procedure** must be completed:

1. **Separate Validator PR (Bounded Scope):** Open a separate, reviewed PR targeting `main` that updates **only**:
   - `EXT01_CONSTANTS.WINDOW_START_UTC` to `"2026-12-14T18:00:00Z"` and `EXT01_CONSTANTS.WINDOW_END_UTC` to `"2026-12-14T19:00:00Z"` in `scripts/d1/ext01_offline_validator.mjs`, referencing `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`.
   - The corresponding window-boundary timestamps and assertions in `scripts/d1/ext01_offline_validator.test.mjs`.
   - The pinned `validator_implementation_commit_sha` / `prior_validator_implementation_commit_sha` (`6c71621e3423293c2d2ff8c271aa42477e595a94`) references in `EXT-01-operator-runbook.md` and `EXT-01-pre-run-checklist.md` (if updated post-merge, or recorded at runtime via the merged commit SHA).
2. **No Validation-Rule Drift:** The separate validator PR must **not** alter any request parameter, pagination rule, account-validation rule, supply-reconciliation rule, redaction rule, or `PARTIALLY VERIFIED` ceiling.
3. **Review, CI & Owner Merge:** The separate validator PR must pass all `106/106` offline validator tests (`node --test scripts/d1/ext01_offline_validator.test.mjs`) and repository CI, and be explicitly merged to `main` by the owner (`sethoshi18`) before `2026-12-14T18:00:00Z`.
4. **Pre-Run Pinning Gate (Phase 1):** In Phase 1 of `EXT-01-operator-runbook.md`, the operator must verify `git merge-base --is-ancestor <merged_amendment02_validator_sha> HEAD` and `git diff --quiet <merged_amendment02_validator_sha> HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs`. If the separate validator PR is not merged and pinned prior to `2026-12-14T18:00:00Z`, the run must **not** proceed (`BLOCKED`).

---

## 5. Explicit Non-Authorization Boundaries

This approval authorizes execution **only** within the new window (**December 14, 2026, 18:00–19:00 UTC / Tuesday, December 15, 2026, 02:00–03:00 PHT**) and does **not** authorize:

- Early execution before `2026-12-14T18:00:00Z` (`2026-12-15T02:00:00+08:00`).
- Any execution, continuation, or retries outside the window (at or after `2026-12-14T19:00:00Z` / `2026-12-15T03:00:00+08:00`).
- Alternate RPC methods (including standard `getProgramAccounts`) or alternate RPC providers (including Alchemy `GY_REVALIDATION_RPC_URL`).
- Any broadening of scope, parameter changes, pagination changes, validation-rule changes, or evidence-classification upgrades.
- Any transactions, signing, simulation, deployment, initialization, state change, or salvage action.
- Any external evidence-bundle upload, GitHub Release publication, `OD-6` publication, custody attribution, sink-ledger approval (`OD-3`), `OD-5` producer dispatch, or D5 operational acceptance (`OD-7`).
- Independent Mainnet RPC initiation or dispatch by any assistant/agent.

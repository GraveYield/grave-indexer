# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 03

**Rescheduled Execution Window for Full Mainnet Read-Only Enumeration (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`
- **Parent authorization:** `D-1-FISHIN-RO-001`
- **Amended decision records (execution date/window only; preserved as append-only historical records):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-02-2026-12-14.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`)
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
- **Approval Date:** `2026-12-15` (15 December 2026)
- **Approval Reference:** Owner's explicit renewed schedule authorization (`2026-12-15`)
- **Execution Status:** `SCHEDULED — NOT YET EXECUTED` (zero EXT-01 RPC calls initiated)

---

## 1. Disposition of Superseded Execution Window (Amendment 02)

- **Superseded window:** Amendment 02 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`) — Tuesday, December 15, 2026, `02:00–03:00 PHT` (`2026-12-14 18:00–19:00 UTC`; inclusive start `2026-12-14T18:00:00Z`, exclusive hard expiration `2026-12-14T19:00:00Z`).
- **Disposition:** **`BLOCKED — NOT EXECUTED`** (superseded by Amendment 03).
- **Blocking condition:** The separate validator update PR aligning `scripts/d1/ext01_offline_validator.mjs` to the Amendment 02 window was **not merged and pinned** before that window.
- **Confirmation:** **No EXT-01 RPC requests were initiated** and **no enumeration evidence was generated** during the superseded Amendment 02 window.
- **Append-only historical preservation:** `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-02-2026-12-14.md` is preserved unmodified as an append-only historical record.

---

## 2. Renewed Owner-Approved Execution Schedule (Superseding Date/Window Only)

This amendment supersedes **only** the execution date and one-hour window in `D-1-FISHIN-RO-001-EXT-01`, `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`, `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`, and the operational runbook/checklist/evidence documents listed above:

| Field | Approved Value |
| --- | --- |
| **Execution Date (PHT)** | Tuesday, December 15, 2026 |
| **Execution Date (UTC)** | Tuesday, December 15, 2026 |
| **Execution Window** | **14:00–15:00 PHT** (**06:00–07:00 UTC** on December 15, 2026) |
| **Window Boundary Semantics** | Inclusive start `2026-12-15T06:00:00Z` (`2026-12-15T14:00:00+08:00`); exclusive hard expiration `2026-12-15T07:00:00Z` (`2026-12-15T15:00:00+08:00`) |
| **Operator & Environment** | `sethoshi18` from `owner-controlled Termux workspace` (unchanged) |
| **Execution Status** | **NOT YET EXECUTED** (documentation-only record; zero RPC calls performed) |

**Hard Prerequisite Gate:** If **any** prerequisite (including merging and pinning the separate validator update PR) is incomplete at **`14:00 PHT` (`2026-12-15T06:00:00Z`)**, EXT-01 remains **`BLOCKED`** and must not proceed.

---

## 3. Preserved Technical Scope, Runbook, and Constraints

Amendment 03 changes the **schedule only**. All previously approved technical scope, parameters, and operational restrictions remain **strictly unchanged**:

- **Scope:** `D-1-FISHIN-RO-001-EXT-01` full Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) read-only enumeration for FISHIN/WSOL LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, restricted to Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded).
- **Provider & Flow:** **Helius only** (`SNAPSHOTTER_RPC_URL` secret-managed reference; exact bare lowercase hostname `mainnet.helius-rpc.com`), through the previously approved `getProgramAccountsV2` flow.
- **Request Sequence & Commitment:** Preserve the existing approved runbook (`EXT-01-operator-runbook.md`), `finalized` commitment, `encoding: "base64"`, `withContext: true`, `minContextSlot: anchor_slot`, `memcmp` at offset `0` (no `dataSize` filter), and exact sequential flow (`getGenesisHash` -> initial `getTokenSupply` -> paginated `getProgramAccountsV2` -> final `getTokenSupply`).
- **Pagination Rules:** `limit = 1000`, `max_pages = 20`, termination strictly on `paginationKey === null`, short pages not treated as completion, empty page with non-null `paginationKey` treated as fail-closed anomaly.
- **Validation, Evidence & Stop Conditions:** Preserve all account/supply validation rules, fail-closed stop conditions, local redacted evidence bundle and SHA-256 manifest requirements (`EXT-01-evidence-handling.md`), and the maximum multi-page classification ceiling of `PARTIALLY VERIFIED` (never `VERIFIED`).

---

## 4. Required Pre-Window Pinned Validator Update Procedure (Separate PR & Gate)

Because this amendment is strictly **documentation-only**, `scripts/d1/ext01_offline_validator.mjs` (still pinned at `6c71621e3423293c2d2ff8c271aa42477e595a94`) and `scripts/d1/ext01_offline_validator.test.mjs` are intentionally unmodified here, and the validator still pins `WINDOW_START_UTC: "2026-12-14T08:00:00Z"` and `WINDOW_END_UTC: "2026-12-14T09:00:00Z"`.

Before the operator initiates any RPC call in the rescheduled window (`2026-12-15T06:00:00Z` / `14:00 PHT`), the following **separately authorized validator alignment procedure** must be completed:

1. **Separate Validator PR (Strictly Bounded Scope):** Open a separate, reviewed PR targeting `main` that updates **only**:
   - The two window constants (`EXT01_CONSTANTS.WINDOW_START_UTC` / `WINDOW_START_MS` to `"2026-12-15T06:00:00Z"` and `EXT01_CONSTANTS.WINDOW_END_UTC` / `WINDOW_END_MS` to `"2026-12-15T07:00:00Z"`) in `scripts/d1/ext01_offline_validator.mjs`, referencing `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`.
   - The corresponding test boundary fixtures and assertions in `scripts/d1/ext01_offline_validator.test.mjs`.
2. **No Validation-Rule or Runtime Drift:** The separate validator PR must **not** alter RPC/runtime behavior, pagination rules, account-validation rules, supply-reconciliation rules, redaction rules, or evidence classification rules (`PARTIALLY VERIFIED` ceiling).
3. **Tests, CI & Owner Merge:** The separate validator PR must pass **106/106** offline validator tests (`node --test scripts/d1/ext01_offline_validator.test.mjs`) and repository CI, and be explicitly **owner-merged** to `main` by `sethoshi18` before `2026-12-15T06:00:00Z` (`14:00 PHT`).
4. **Merged Commit SHA Pinning & Phase 1 Verification:** The merged validator commit SHA must be pinned in the runbook and manifest workflow (`EXT-01-operator-runbook.md`, `EXT-01-pre-run-checklist.md`, and `reports/manifest.json`), and verified in Phase 1 via `git merge-base --is-ancestor <merged_amendment03_validator_sha> HEAD` and `git diff --quiet <merged_amendment03_validator_sha> HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs`. If any prerequisite is incomplete at `14:00 PHT` (`2026-12-15T06:00:00Z`), EXT-01 remains **`BLOCKED`**.

---

## 5. Supplemental Schema-Probe Rehearsal Status

- **Status:** The supplemental schema-probe rehearsal (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01`, `docs/ops/d1-fishin-ro-001/EXT-01-schema-probe-rehearsal-2026-12-13.md`) remains **`NOT STARTED`**.
- **Expired Authorization Window:** Its previous authorization window (`December 13, 2026, 08:00–08:15 UTC` / `16:00–16:15 PHT`) has **expired**.
- **No Renewed Probe Authorization:** **Amendment 03 does not authorize a new schema probe.** Separate explicit owner authorization is required before any supplemental schema-probe execution may occur.

---

## 6. Explicit Non-Authorization Boundaries

This approval authorizes execution **only** within the new window (**Tuesday, December 15, 2026, 06:00–07:00 UTC / 14:00–15:00 PHT**), strictly contingent on all prerequisites being complete by `14:00 PHT`, and does **not** authorize:

- Early execution before `2026-12-15T06:00:00Z` (`2026-12-15T14:00:00+08:00`).
- Any execution, continuation, or retries outside the window (at or after `2026-12-15T07:00:00Z` / `2026-12-15T15:00:00+08:00`).
- Execution if any prerequisite (including owner-merged and pinned validator alignment) is incomplete at `14:00 PHT` (`2026-12-15T06:00:00Z`).
- Any new supplemental schema-probe rehearsal (separate owner authorization is required).
- Alternate RPC methods (including standard `getProgramAccounts`) or alternate RPC providers (including Alchemy `GY_REVALIDATION_RPC_URL`).
- Any broadening of scope, parameter changes, pagination changes, validation-rule changes, or evidence-classification upgrades.
- Any transactions, signing, simulation, deployment, initialization, state change, or salvage action.
- Any external evidence-bundle upload, GitHub Release publication, `OD-6` publication, custody attribution, sink-ledger approval (`OD-3`), `OD-5` producer dispatch, or D5 operational acceptance (`OD-7`).
- Independent Mainnet RPC initiation or dispatch by any assistant/agent.

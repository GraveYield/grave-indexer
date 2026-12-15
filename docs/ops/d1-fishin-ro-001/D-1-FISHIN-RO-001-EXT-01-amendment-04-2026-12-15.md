# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 04 (APPROVED)

**Owner-Approved Rescheduled Execution Window for Full Mainnet Read-Only Enumeration (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04`
- **Authorization Status:** **`APPROVED BY OWNER (sethoshi18) — 2026-12-15 (PROJECT CONVERSATION)`**
- **Approval Record:** Explicitly approved by owner `sethoshi18` on December 15, 2026 in the project conversation (`“Okay, right away I approve Amendment 04.”`). No separate GitHub approval event, cryptographic signature, or unverified timestamp is claimed; merging this documentation PR to `main` by `sethoshi18` completes repository-level recording. Approval alone does **not** establish operational readiness or authorize execution without fresh local preflight and start-of-window gate confirmation.
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Amended Decision Records (execution date/window only; preserved unmodified as append-only historical records):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-02-2026-12-14.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-03-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`)
- **Operational Documents Aligned to Amendment 04:**
  - `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-pre-run-checklist.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json`
  - `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md` (updated via merged PR #59)
- **Prerequisite Supplemental Schema Probe Records (Merged via PR #55 / PR #59):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02`, renewed window `2026-12-15 08:00–09:00 UTC` / `16:00–17:00 PHT`; preparation-time status `PREPARED — NOT EXECUTED`)
  - `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md` (documented Probe 02 outcome: **`SCHEMA_COMPATIBLE_OBSERVED`** — zero accounts returned on sampled page; account layout and 165-byte SPL Token checks not observed; pagination completeness and cursor stability not tested; full enumeration, supply reconciliation, and EXT-01 readiness not established)
- **Repository:** `GraveYield/grave-indexer`
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace`
- **Execution Status:** **`BLOCKED — START GATE MISSED (NOT EXECUTED; SEPARATELY APPROVED FUTURE WINDOW REQUIRED)`** (the `2026-12-15T10:00:00Z` / `18:00 PHT` start gate was not satisfied while PR #60 remained open and pre-window local preflight was incomplete; merging PR #60 after `18:00 PHT` does **not** retroactively authorize execution during the `18:00–19:00 PHT` window; zero EXT-01 RPC calls initiated; no EXT-01 evidence collected)

---

## 1. Disposition of Superseded Execution Window (Amendment 03)

- **Superseded window:** Amendment 03 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`) — Tuesday, December 15, 2026, `14:00–15:00 PHT` (`2026-12-15 06:00–07:00 UTC`; inclusive start `2026-12-15T06:00:00Z`, exclusive hard expiration `2026-12-15T07:00:00Z`).
- **Disposition:** **`BLOCKED — NOT EXECUTED`**.
- **Blocking condition:** The prerequisite supplemental schema probe (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02`) did not execute during its initial `13:00–13:15 PHT` (`05:00–05:15 UTC`) window (halted in local preflight before one-shot guard creation because `PROBE_DIR` was not exported to Node; zero RPC requests sent; subsequently diagnosed and fixed offline via `export PROBE_DIR="..."`). PR #55 renewed Probe 02 to `16:00–17:00 PHT` (`08:00–09:00 UTC`), which occurs **after** Amendment 03's `14:00–15:00 PHT` window.
- **Confirmation:** **No EXT-01 RPC requests were initiated** and **no enumeration evidence was generated** under Amendment 03.
- **Append-only historical preservation:** `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-03-2026-12-15.md` is preserved unmodified as an append-only historical record.

---

## 2. Owner-Approved Replacement Execution Window

This amendment updates **only** the execution window for `D-1-FISHIN-RO-001-EXT-01`, explicitly approved by owner `sethoshi18` on December 15, 2026 in the project conversation:

| Field | Approved Value |
| --- | --- |
| **Authorization Status** | **`APPROVED BY OWNER (sethoshi18) — 2026-12-15 (PROJECT CONVERSATION)`** |
| **Approval Source** | Explicit owner statement in project conversation (`“Okay, right away I approve Amendment 04.”`), December 15, 2026 (repository recording completed upon owner merge of this PR to `main`) |
| **Approved Execution Date (PHT & UTC)** | Tuesday, December 15, 2026 |
| **Approved Execution Window** | **`18:00–19:00 PHT`** (**`6:00–7:00 PM PHT`** / **`10:00–11:00 UTC`**) |
| **Window Boundary Semantics** | Inclusive start `2026-12-15T10:00:00Z` (`2026-12-15T18:00:00+08:00`); exclusive hard expiration `2026-12-15T11:00:00Z` (`2026-12-15T19:00:00+08:00`) |
| **Operator & Environment** | `sethoshi18` from `owner-controlled Termux workspace` (unchanged) |
| **Execution Status** | **`BLOCKED — START GATE MISSED (NOT EXECUTED)`** (start gate at `2026-12-15T10:00:00Z` / `18:00 PHT` was not satisfied while PR #60 remained open; late merge does **not** authorize execution in this window; zero RPC calls performed; a separately approved future execution window and validator alignment are required) |

---

## 3. Mandatory Dependency, Sequencing & One-Hour Review Buffer

EXT-01 is strictly conditional on completion and offline review of `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` (renewed via merged PR #55 to `2026-12-15 16:00–17:00 PHT` / `4:00–5:00 PM PHT` / `08:00–09:00 UTC`; documented Probe 02 outcome: **`SCHEMA_COMPATIBLE_OBSERVED`**, with zero accounts returned on the sampled page, account layout and 165-byte SPL Token account checks not observed, pagination completeness and cursor stability not tested, and full enumeration, supply reconciliation, and EXT-01 readiness not established).

**Operational gate sequence (no step may be skipped, overlapped, or bypassed):**
1. **Owner Approval & Validator Alignment (Recorded & Merged):** Owner `sethoshi18` explicitly approved `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04` for `18:00–19:00 PHT` (`6:00–7:00 PM PHT` / `10:00–11:00 UTC`) on December 15, 2026 in the project conversation. Validator alignment **PR #57** is merged on `main` at **`017f013b89905af153ed9213234d6777f0c2d586`** (`scripts/d1/ext01_offline_validator.mjs` SHA-256 `3409d73fdd7ae8252fad83491e89f028c506256e648a1085c600b9841eeeb122`, `106/106` tests passing), and Probe 02 procedure alignment **PR #59** is merged on `main` at `7eb5dfcbfb5bbd10ce2f6f849fdb932e1844ad0f`.
2. **Probe 02 (`16:00–17:00 PHT` / `4:00–5:00 PM PHT` / `08:00–09:00 UTC`):** Complete `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` within its unchanged window.
3. **Offline Evidence Review Buffer (`17:00–18:00 PHT` / `5:00–6:00 PM PHT` / `09:00–10:00 UTC`):** Complete offline evidence handling, fail-closed redaction scanning, deterministic `SHA256SUMS` hashing, schema inspection, classification (`probe-summary.json` = `SCHEMA_COMPATIBLE_OBSERVED`; probe review is a prerequisite, not proof of pagination correctness, enumeration completeness, snapshot atomicity, supply reconciliation, or EXT-01 readiness), and all remaining EXT-01 Phase 1 preflight requirements.
4. **EXT-01 (`18:00–19:00 PHT` / `6:00–7:00 PM PHT` / `10:00–11:00 UTC` — `BLOCKED — START GATE MISSED`):** Because PR #60 remained open and pre-window local preflight was not completed prior to `2026-12-15T10:00:00Z` (`18:00 PHT`), this window is **`BLOCKED — NOT EXECUTED`**. Merging PR #60 late does **not** make this window usable; any EXT-01 execution requires a separately approved future execution window (new amendment + validator window alignment).

**One-Hour Offline-Review Buffer (Hard Gate):** The `17:00–18:00 PHT` (`5:00–6:00 PM PHT` / `09:00–10:00 UTC`) interval is a **readiness buffer for offline evidence review and preflight verification**, not permission to skip evidence review or begin EXT-01 early. If any prerequisite (Probe 02 completion, offline review, explicit owner approval, or updated/merged/pinned validator alignment) is incomplete at **`18:00 PHT` (`6:00 PM PHT` / `2026-12-15T10:00:00Z`)**, EXT-01 must remain **`BLOCKED`**. Never extend, overlap, or bypass approved windows.

---

## 4. Preserved Technical Scope, Runbook, and Constraints

Amendment 04 authorizes a **schedule change only**. All previously approved EXT-01 technical scope, parameters, and fail-closed operational restrictions remain **strictly unchanged**:

- **Scope:** `D-1-FISHIN-RO-001-EXT-01` full Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) read-only enumeration for FISHIN/WSOL LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, restricted to Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded).
- **Provider & Flow:** **Helius only** (`SNAPSHOTTER_RPC_URL` secret-managed reference; exact bare lowercase hostname `mainnet.helius-rpc.com`), through the approved `getProgramAccountsV2` flow.
- **Request Sequence & Commitment:** Preserve `EXT-01-operator-runbook.md`, `finalized` commitment, `encoding: "base64"`, `withContext: true`, `minContextSlot: anchor_slot`, `memcmp` at offset `0` (no `dataSize` filter), and exact sequential flow (`getGenesisHash` -> initial `getTokenSupply` -> paginated `getProgramAccountsV2` -> final `getTokenSupply`).
- **Pagination Rules:** `limit = 1000`, `max_pages = 20`, termination strictly on `paginationKey === null`, short pages not treated as completion, empty page with non-null `paginationKey` treated as fail-closed anomaly.
- **Validation, Evidence & Classification Ceiling:** Preserve all account/supply validation rules, fail-closed stop conditions, local redacted evidence bundle and deterministic `SHA256SUMS` requirements (`EXT-01-evidence-handling.md`), and the maximum multi-page classification ceiling of **`PARTIALLY VERIFIED`** (never `VERIFIED`).

---

## 5. Pinned Validator Revision (Merged via PR #57)

Validator alignment for Amendment 04 (`2026-12-15T10:00:00Z` inclusive to `2026-12-15T11:00:00Z` exclusive) was merged to `main` via **PR #57** without altering validator code or tests in this documentation PR:

- **Prior validator implementation revision (`prior_validator_implementation_commit_sha`):** `53017799432fe742c1876e0abc2ac04878118768` (merged PR #49, enforcing superseded Amendment 03 `06:00–07:00 UTC` window).
- **Amendment 04 validator implementation revision (`validator_implementation_commit_sha`):** `017f013b89905af153ed9213234d6777f0c2d586` (merged PR #57, enforcing `[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)`).
- **Pinned `scripts/d1/ext01_offline_validator.mjs` SHA-256:** `3409d73fdd7ae8252fad83491e89f028c506256e648a1085c600b9841eeeb122` (`106/106` offline validator tests passing; unchanged on `main` since `017f013b89905af153ed9213234d6777f0c2d586`).
- **Phase 1 Verification Requirement:** Confirm in a fresh local preflight on clean `main` that `017f013b89905af153ed9213234d6777f0c2d586` is an ancestor of `HEAD`, neither validator file has changed since that commit, and `sha256sum scripts/d1/ext01_offline_validator.mjs` matches before any EXT-01 RPC call.

---

## 6. Explicit Non-Authorization Boundaries

Explicit owner approval of Amendment 04 is preserved as the governance record for the `2026-12-15` `10:00–11:00 UTC` window, which is now **`BLOCKED — START GATE MISSED (NOT EXECUTED)`**. Approval and any post-`18:00 PHT` merge of PR #60 do **not** establish operational readiness, do **not** claim EXT-01 has been executed, do **not** retroactively authorize execution during `18:00–19:00 PHT`, and do **not** authorize:

- Any EXT-01 execution without a separately approved future execution window, updated/merged/pinned validator alignment for that window, fresh local preflight, and explicit start-of-window gate confirmation.
- Early execution before `2026-12-15T10:00:00Z` (`18:00 PHT` / `6:00 PM PHT`), skipping the `17:00–18:00 PHT` offline-review buffer, or continuation/retries at or after `2026-12-15T11:00:00Z` (`19:00 PHT` / `7:00 PM PHT`).
- Any modification to `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` scope or window (`16:00–17:00 PHT` / `08:00–09:00 UTC`).
- Alternate RPC methods (including standard `getProgramAccounts`) or alternate RPC providers (including Alchemy `GY_REVALIDATION_RPC_URL`).
- Any transactions, signing, simulation, deployment, initialization, state change, workflow dispatch, external evidence publication, `OD-5` dispatch, `OD-6` publication, custody attribution, or D5 acceptance (`OD-7`).

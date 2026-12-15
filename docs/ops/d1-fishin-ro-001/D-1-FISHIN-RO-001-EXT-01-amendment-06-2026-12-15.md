# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 06 (OWNER-APPROVED)

**Owner-Approved Single Continuous Replacement Execution Window for Full Mainnet Read-Only Enumeration & End-to-End Completion (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-06`
- **Authorization ID:** `D-1-FISHIN-RO-001-EXT-01`
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Authorization Status:** **`OWNER-APPROVED`**
- **Approval Record:** Owner-authorization requirement for this next amendment following Amendment 05 is already satisfied by the merged repository record `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-next-amendment-owner-authorization-2026-12-15.md` (PR #62, merged at `6166616d35eca98a48bf81dddfc64d485d263fd6`), together with owner `sethoshi18`'s explicit selection of the single continuous four-hour completion window in the December 15, 2026 project conversation. No separate GitHub approval event, cryptographic signature, or unverified timestamp is claimed; merging this PR to `main` by `sethoshi18` completes repository-level recording.
- **Amended Decision Records (execution date/window only; preserved unmodified as append-only historical records):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-02-2026-12-14.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-03-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-04-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04`, disposition `BLOCKED — START GATE MISSED (NOT EXECUTED)`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-05-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-05`, merged via PR #61 at `1e8c88aedcc46a57e00ee5861da444bf5e0bf3b0`, disposition `SUPERSEDED — NOT EXECUTED`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-next-amendment-owner-authorization-2026-12-15.md` (PR #62, merged at `6166616d35eca98a48bf81dddfc64d485d263fd6`, satisfied by this amendment)
- **Aligned Operational Documents & Validator Files (Updated Together in This PR):**
  - `scripts/d1/ext01_offline_validator.mjs`
  - `scripts/d1/ext01_offline_validator.test.mjs`
  - `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-pre-run-checklist.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-operator-execution-runbook.md` (non-operative historical draft banner added only; draft body preserved unmodified)
- **Completed Prerequisite Probe Record (Preserved; Do Not Repeat):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` & `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md` — documented Probe 02 outcome: **`SCHEMA_COMPATIBLE_OBSERVED`**, preserving all limitations (sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; full enumeration, supply reconciliation, and EXT-01 readiness were not established).
- **Repository:** `GraveYield/grave-indexer`
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace`
- **Execution Status:** **`OWNER-APPROVED — NOT EXECUTED (FRESH PREFLIGHT & START-OF-WINDOW GATES REQUIRED)`** (zero EXT-01 RPC calls initiated under Amendment 06; no EXT-01 evidence collected under Amendment 06)

---

## 1. Disposition of Superseded Execution Window (Amendment 05)

- **Superseded window:** Amendment 05 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-05`, PR #61 merge `1e8c88aedcc46a57e00ee5861da444bf5e0bf3b0`) — Tuesday, December 15, 2026, `22:00–23:00 PHT` (`10:00 PM–11:00 PM PHT` / `14:00–15:00 UTC`; inclusive start `2026-12-15T14:00:00Z`, exclusive hard expiration `2026-12-15T15:00:00Z`).
- **Disposition:** **`SUPERSEDED — NOT EXECUTED`**.
- **Confirmation:** Amendment 05's one-hour window was superseded in favor of a single continuous four-hour end-to-end completion window. **Zero EXT-01 RPC requests were initiated** and **no enumeration evidence was generated** under Amendment 05.
- **Append-only historical preservation:** `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-05-2026-12-15.md` is preserved unmodified as the historical record of Amendment 05.

---

## 2. Owner-Approved Single Continuous Replacement Execution Window

Amendment 06 updates **only** the execution window for `D-1-FISHIN-RO-001-EXT-01`. Per explicit owner direction, this single continuous four-hour window covers **all necessary work for EXT-01 completion end-to-end** (final local preflight verification, authorized sequential read-only Mainnet-Beta RPC enumeration, evidence capture, redaction scan, offline validation, supply reconciliation, deterministic SHA-256 manifest generation/verification, and final completion record) — with **no staged run cycles (no 1st run / 2nd run / 3rd run)** and **no separate or repeated schema probes**.

| Field | Approved Value |
| --- | --- |
| **Authorization Status** | **`OWNER-APPROVED`** |
| **Approval Source** | Merged next-amendment owner-authorization record (`D-1-FISHIN-RO-001-EXT-01-next-amendment-owner-authorization-2026-12-15.md`, PR #62 `6166616d35eca98a48bf81dddfc64d485d263fd6`) + explicit window selection by `sethoshi18` in the December 15, 2026 project conversation (repository recording completed upon owner merge of this PR to `main`) |
| **Approved Execution Window (PHT)** | **Wednesday, December 16, 2026, `02:00–06:00 PHT`** (**`2:00 AM–6:00 AM PHT`**) |
| **Approved Execution Window (UTC)** | **Tuesday, December 15, 2026, `18:00–22:00 UTC`** |
| **Duration & Structure** | **Four (4) continuous hours — single end-to-end completion window** (no separately staged runs or repeated probes) |
| **Validator Interval** | **`[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)`** — inclusive start `2026-12-15T18:00:00Z`, exclusive hard expiration `2026-12-15T22:00:00Z` |
| **Operator & Environment** | `sethoshi18` from `owner-controlled Termux workspace` (unchanged) |
| **Execution Status** | **`OWNER-APPROVED — NOT EXECUTED`** (zero RPC calls performed; fresh local preflight and start-of-window gate confirmation required) |

---

## 3. Preserved Technical Scope, Probe 02 Classification & Validator Pin

Amendment 06 is a **schedule-only amendment**. All previously approved EXT-01 technical scope, parameters, and fail-closed operational restrictions remain **strictly unchanged**:

- **Target & Scope:** Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) read-only enumeration for FISHIN/WSOL LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded).
- **Provider & Parameters:** **Helius only** (`SNAPSHOTTER_RPC_URL`; exact bare lowercase hostname `mainnet.helius-rpc.com`; Alchemy `GY_REVALIDATION_RPC_URL` excluded), `getProgramAccountsV2`, `commitment: "finalized"`, `encoding: "base64"`, `withContext: true`, `minContextSlot: anchor_slot`, `memcmp` at offset `0` (no `dataSize` filter), `limit = 1000`, `max_pages = 20`, termination strictly on `paginationKey === null`, classification ceiling **`PARTIALLY VERIFIED`** (never `VERIFIED`).
- **Completed Probe 02 Prerequisite (`SCHEMA_COMPATIBLE_OBSERVED`):** Probe 02 is complete and must not be repeated. Its documented limitations remain preserved: the sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; and full enumeration, supply reconciliation, and EXT-01 readiness were not established.
- **Validator Revision Pin:**
  - **Prior validator implementation revision (`prior_validator_implementation_commit_sha`):** `1e8c88aedcc46a57e00ee5861da444bf5e0bf3b0` (merged PR #61, enforcing superseded Amendment 05 `[2026-12-15T14:00:00Z, 2026-12-15T15:00:00Z)` window; SHA-256 `d8ea0f82c13b3c19decd0b2dd93150a677cb4032ef3cba71165dd23861889276`).
  - **Amendment 06 validator `scripts/d1/ext01_offline_validator.mjs` SHA-256:** `fc087c587a2a39f57aad58d0f6c3e3209136dd80161da54471f99d54cced7f11` (`106/106` offline validator tests passing, enforcing `[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)`).
  - **Amendment 06 merged validator commit SHA (`validator_implementation_commit_sha`):** Merge commit of this PR on `main` (verified in Phase 1 before any RPC call via `git merge-base --is-ancestor`, `git diff --quiet`, and `sha256sum`).

---

## 4. Explicit Non-Authorization & Operational Boundaries

Repository alignment and the merged PR #62 owner-authorization record do **not** by themselves authorize an RPC call, do **not** establish that operational prerequisites or the start gate have passed, and do **not** claim EXT-01 has been executed. Before any EXT-01 RPC request may occur inside `[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)` (`2026-12-16 02:00–06:00 PHT`):

1. This PR must be owner-merged to `main` by `sethoshi18` before `2026-12-15T18:00:00Z` (`2026-12-16 02:00 PHT`).
2. Fresh local Phase 1 preflight must pass on clean `main` inside the `owner-controlled Termux workspace` before `2026-12-15T18:00:00Z`.
3. `sethoshi18` must explicitly confirm start-of-window authorization and window validity strictly inside `[2026-12-15T18:00:00Z, 2026-12-15T22:00:00Z)`. If any gate is incomplete or the window expires, EXT-01 remains **`BLOCKED`**.

# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 05 (OWNER-APPROVED)

**Owner-Approved Replacement Execution Window for Full Mainnet Read-Only Enumeration (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-05`
- **Authorization ID:** `D-1-FISHIN-RO-001-EXT-01`
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Authorization Status:** **`OWNER-APPROVED`**
- **Approval Record:** Explicitly approved by owner `sethoshi18` on December 15, 2026 in the project conversation. No separate GitHub approval event, cryptographic signature, or unverified timestamp is claimed; merging this PR to `main` by `sethoshi18` completes repository-level recording.
- **Amended Decision Records (execution date/window only; preserved unmodified as append-only historical records):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-02-2026-12-14.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-02`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-03-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-04-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04`, disposition `BLOCKED — START GATE MISSED (NOT EXECUTED)`)
- **Aligned Operational Documents & Validator Files (Updated Together in This PR):**
  - `scripts/d1/ext01_offline_validator.mjs`
  - `scripts/d1/ext01_offline_validator.test.mjs`
  - `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-pre-run-checklist.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-manifest.template.json`
  - `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md`
  - `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md`
- **Completed Prerequisite Probe Record (Preserved; Do Not Repeat):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md` & `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md` — documented Probe 02 outcome: **`SCHEMA_COMPATIBLE_OBSERVED`**, preserving all limitations (sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; full enumeration, supply reconciliation, and EXT-01 readiness were not established).
- **Repository:** `GraveYield/grave-indexer`
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace`
- **Execution Status:** **`OWNER-APPROVED — NOT EXECUTED (FRESH PREFLIGHT & START-OF-WINDOW GATES REQUIRED)`** (zero EXT-01 RPC calls initiated; no EXT-01 evidence collected)

---

## 1. Disposition of Superseded Execution Window (Amendment 04)

- **Superseded window:** Amendment 04 (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04`) — Tuesday, December 15, 2026, `18:00–19:00 PHT` (`6:00–7:00 PM PHT` / `10:00–11:00 UTC`; inclusive start `2026-12-15T10:00:00Z`, exclusive hard expiration `2026-12-15T11:00:00Z`).
- **Disposition:** **`BLOCKED — START GATE MISSED (NOT EXECUTED)`**.
- **Confirmation:** PR #60 remained open and pre-window local preflight was incomplete at `2026-12-15T10:00:00Z` (`18:00 PHT`). **Zero EXT-01 RPC requests were initiated** and **no enumeration evidence was generated** under Amendment 04.
- **Append-only historical preservation:** `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-04-2026-12-15.md` is preserved unmodified as the historical record of its missed start gate.

---

## 2. Owner-Approved Replacement Execution Window

Amendment 05 updates **only** the execution window for `D-1-FISHIN-RO-001-EXT-01`:

| Field | Approved Value |
| --- | --- |
| **Authorization Status** | **`OWNER-APPROVED`** |
| **Approval Source** | Explicit owner decision by `sethoshi18` in the project conversation, December 15, 2026 (repository recording completed upon owner merge of this PR to `main`) |
| **Approved Execution Date (PHT & UTC)** | Tuesday, December 15, 2026 |
| **Approved Execution Window (PHT)** | **`10:00 PM–11:00 PM PHT`** (**`22:00–23:00 PHT`**) |
| **Approved Execution Window (UTC)** | **`14:00–15:00 UTC`** |
| **Validator Interval** | **`[2026-12-15T14:00:00Z, 2026-12-15T15:00:00Z)`** — inclusive start `2026-12-15T14:00:00Z`, exclusive hard expiration `2026-12-15T15:00:00Z` |
| **Operator & Environment** | `sethoshi18` from `owner-controlled Termux workspace` (unchanged) |
| **Execution Status** | **`OWNER-APPROVED — NOT EXECUTED`** (zero RPC calls performed; fresh local preflight and start-of-window gate confirmation required) |

---

## 3. Preserved Technical Scope, Probe 02 Classification & Validator Pin

Amendment 05 is a **schedule-only amendment**. All previously approved EXT-01 technical scope, parameters, and fail-closed operational restrictions remain **strictly unchanged**:

- **Target & Scope:** Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) read-only enumeration for FISHIN/WSOL LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, Classic SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only (Token-2022 excluded).
- **Provider & Parameters:** **Helius only** (`SNAPSHOTTER_RPC_URL`; exact bare lowercase hostname `mainnet.helius-rpc.com`), `getProgramAccountsV2`, `commitment: "finalized"`, `encoding: "base64"`, `withContext: true`, `minContextSlot: anchor_slot`, `memcmp` at offset `0` (no `dataSize` filter), `limit = 1000`, `max_pages = 20`, termination strictly on `paginationKey === null`, classification ceiling **`PARTIALLY VERIFIED`** (never `VERIFIED`).
- **Completed Probe 02 Prerequisite (`SCHEMA_COMPATIBLE_OBSERVED`):** Probe 02 is complete and does not need to be repeated. Its documented limitations remain preserved: the sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; and full enumeration, supply reconciliation, and EXT-01 readiness were not established.
- **Validator Revision Pin:**
  - **Prior validator implementation revision (`prior_validator_implementation_commit_sha`):** `017f013b89905af153ed9213234d6777f0c2d586` (merged PR #57, enforcing superseded Amendment 04 `[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)` window; historical Amendment 03 SHA `53017799432fe742c1876e0abc2ac04878118768`).
  - **Amendment 05 validator `scripts/d1/ext01_offline_validator.mjs` SHA-256:** `d8ea0f82c13b3c19decd0b2dd93150a677cb4032ef3cba71165dd23861889276` (`106/106` offline validator tests passing, enforcing `[2026-12-15T14:00:00Z, 2026-12-15T15:00:00Z)`).
  - **Amendment 05 merged validator commit SHA (`validator_implementation_commit_sha`):** Merge commit of this PR on `main` (verified in Phase 1 before any RPC call via `git merge-base --is-ancestor`, `git diff --quiet`, and `sha256sum`).

---

## 4. Explicit Non-Authorization & Operational Boundaries

Repository alignment and explicit owner approval of Amendment 05 do **not** by themselves authorize an RPC call, do **not** establish that operational prerequisites or the start gate have passed, and do **not** claim EXT-01 has been executed. Before any EXT-01 RPC request may occur inside `[2026-12-15T14:00:00Z, 2026-12-15T15:00:00Z)` (`10:00 PM–11:00 PM PHT`):

1. This PR must be owner-merged to `main` by `sethoshi18` before `2026-12-15T14:00:00Z` (`10:00 PM PHT`).
2. Fresh local Phase 1 preflight must pass on clean `main` inside the `owner-controlled Termux workspace` before `2026-12-15T14:00:00Z`.
3. `sethoshi18` must explicitly confirm start-of-window authorization and window validity strictly inside `[2026-12-15T14:00:00Z, 2026-12-15T15:00:00Z)`. If any gate is incomplete at `2026-12-15T14:00:00Z` (`10:00 PM PHT`) or the window expires, EXT-01 remains **`BLOCKED`**.

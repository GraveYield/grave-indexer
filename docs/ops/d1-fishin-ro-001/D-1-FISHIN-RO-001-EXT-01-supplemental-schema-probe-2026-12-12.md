# D-1-FISHIN-RO-001-EXT-01 — Owner Decision: Supplemental Helius V2 Schema-Compatibility Probe

**Append-Only Governance Decision Record (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Decision ID:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01`
- **Parent authorization:** `D-1-FISHIN-RO-001`
- **Related authorization records:**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`D-1-FISHIN-RO-001-EXT-01`, unchanged)
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`, unchanged)
- **Repository:** `GraveYield/grave-indexer`
- **Owner:** `sethoshi18`
- **Owner Approval Date:** `2026-12-12` (12 December 2026)
- **Scope Approval:** **APPROVED**
- **Execution Window:** **APPROVED — December 13, 2026, 08:00–08:15 UTC / 16:00–16:15 PHT**
- **Execution Authorization:** **COMPLETE** (for this specifically defined scope and window)
- **Execution Status:** **NOT STARTED** (no RPC calls have been initiated under this supplemental approval)

---

## 1. Authorization Status & Execution-Window Boundary

| Field | Recorded Status |
| --- | --- |
| **Scope Approval** | **APPROVED** (2026-12-12 — owner explicitly approved the narrow supplemental schema-probe scope) |
| **Execution Window** | **APPROVED — December 13, 2026, 08:00–08:15 UTC / 16:00–16:15 PHT** (inclusive start `2026-12-13T08:00:00Z`, hard expiration `2026-12-13T08:15:00Z`) |
| **Execution Authorization** | **COMPLETE** for this specifically defined scope and window only |
| **Execution Status** | **NOT STARTED** (zero RPC calls have been initiated under this supplemental approval) |

**Strict window separation:**
- The approved supplemental-probe window is **December 13, 2026, 08:00–08:15 UTC (16:00–16:15 PHT)**, scheduled early enough to permit offline evidence review before the existing EXT-01 window.
- The existing `D-1-FISHIN-RO-001-EXT-01` execution window remains **separate and unchanged**: **December 14, 2026, 08:00–09:00 UTC (16:00–17:00 PHT)**.
- This decision record is append-only. Do **not** combine the two authorizations, extend either window, or alter `D-1-FISHIN-RO-001-EXT-01` or `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`.
- No execution has occurred as of this documentation record.

---

## 2. Approved Narrow Probe Scope (Up to Three Sequential Requests)

Under the owner-approved scope and execution window above, this decision approves **up to three sequential read-only JSON-RPC requests, subject to the fail-closed stop rule below**:

1. **One `getGenesisHash` request:** Verify cluster identity against the expected Solana Mainnet-Beta genesis hash `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`. The returned genesis hash **must** match this exact value; a mismatch **blocks** the probe (`BLOCKED`) and halts immediately.
2. **One initial `getTokenSupply` request:** Target the approved FISHIN LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `"finalized"` commitment. Its returned context slot supplies the `minContextSlot` value for the single `getProgramAccountsV2` request below.
3. **Exactly one `getProgramAccountsV2` page request:** Issue a single page request using the approved parameters below.

**Unverified schema status & probe purpose:**
- The exact Helius `getProgramAccountsV2` parameter envelope and response structure remain **unverified**.
- The sole purpose of this probe is to test the approved request shape and observe the actual returned structure — **not** to assume that the existing EXT-01 runbook's response schema is correct.

### Approved Target & Request Parameters

| Parameter | Approved Value |
| --- | --- |
| **Provider** | Helius only, using `SNAPSHOTTER_RPC_URL` (non-secret reference only) |
| **Required Hostname** | `mainnet.helius-rpc.com` |
| **Cluster** | Solana Mainnet-Beta |
| **Expected Genesis Hash** | `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d` (mismatch blocks the probe) |
| **Commitment** | `"finalized"` (for both `getTokenSupply` and `getProgramAccountsV2`) |
| **Program** | SPL Token program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) |
| **LP Mint** | `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` (target of `getTokenSupply` and `memcmp` filter) |
| **Encoding** | `"base64"` |
| **`withContext`** | `true` |
| **`minContextSlot`** | The context slot returned by the single initial `getTokenSupply` request |
| **Filter** | LP mint `memcmp` at offset `0` |
| **`dataSize` Filter** | **None** (no `dataSize` filter) |
| **`limit`** | `1` |
| **Initial Pagination Cursor** | Omitted from the request (do not send an explicit `null` or alternate shape; if provider evidence indicates `null` is required, stop and seek clarification) |

### Fail-Closed Stop Rule

- **No alternate request shape, retry, or second `getProgramAccountsV2` request is permitted.**
- If `getGenesisHash` mismatches `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`, or if any approved request fails, is rejected, or returns a malformed or unexpected response, record the result as **`BLOCKED`** or **`INCONCLUSIVE`** and **stop**.

---

## 3. Explicit Exclusions

This approval does **not** authorize:

- A second `getProgramAccountsV2` request or any additional page.
- A final `getTokenSupply` request.
- Alchemy (`GY_REVALIDATION_RPC_URL`) or any other provider.
- Standard `getProgramAccounts`.
- `getSlot` or any other RPC method.
- Retries, alternate request shapes, or expanded parameters.
- Transactions, simulations, deployment, initialization, or lifecycle execution.
- Devnet or Testnet activity.
- D5 producer dispatch, publication, or acceptance.
- Repository runtime/code changes or workflow dispatch.
- External evidence archive uploads or publication.
- Custody approval, salvage, or changes to project economics or governance.

---

## 4. Evidence Handling & Redaction Boundary

- All collected probe evidence must remain **local and redacted**.
- Endpoint URLs, API keys, query credentials, and authorization headers must never be exposed, logged, committed, or published.

---

## 5. Interpretation Limitations

A successful one-page probe can establish **only** that the tested request was accepted by the provider and reveal the observed response structure.

A successful one-page probe **cannot** establish and must never be described as proving:

- Multi-page pagination correctness.
- Pagination cursor stability.
- Enumeration completeness.
- Absence of gaps or duplicates.
- Atomic or consistent snapshot semantics.
- LP supply reconciliation.
- Full EXT-01 readiness.

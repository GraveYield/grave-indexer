# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 01

**Pagination Limits, Helius Hostname Confirmation, and PR #43 Commit-Signature Waiver**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`
- **Parent authorization:** `D-1-FISHIN-RO-001`
- **Authorization being amended:** `D-1-FISHIN-RO-001-EXT-01` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`)
- **Repository:** `GraveYield/grave-indexer` (PR #43)
- **Owner:** `sethoshi18`
- **Approval Date:** `2026-12-11` UTC (`2026-12-12` PHT)
- **Approval Reference:** Owner's explicit approvals in the governing governance conversation (`2026-12-11` UTC / `2026-12-12` PHT)
- **Overall Status:** **OWNER-APPROVED** (Pagination limits `1000` / `20`, exact bare Helius hostname `mainnet.helius-rpc.com`, and narrow PR #43 unsigned-commit waiver all explicitly approved by `sethoshi18`)

---

## 1. Decision A — Pagination Limits (`APPROVED`)

The controlling authorization (`D-1-FISHIN-RO-001-EXT-01`) requires a fixed deterministic page `limit`, an explicit safety page cap, and fail-closed handling if the cap is reached before `paginationKey === null`, without specifying numeric values.

| Parameter | Owner-Approved Value | Status |
| --- | --- | --- |
| `limit` | `1000` accounts per page | **OWNER-APPROVED** (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`) |
| `max_pages` | `20` page requests | **OWNER-APPROVED** (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`) |

- **Nominal capacity bound:** `20,000` account records (`1000 × 20`). This bound does not guarantee provider performance or establish the actual number of FISHIN LP token accounts.
- **Immutability & fail-closed rule:** The operator must use `limit = 1000` and `max_pages = 20` without modification during the December 14, 2026 window. Reaching page 20 while `paginationKey` remains non-null requires immediate fail-closed classification as incomplete pagination (`BLOCKED`). No automatic limit increase, cap increase, provider switch, or alternate enumeration method is authorized.

---

## 2. Decision B — Helius Provider, Endpoint Reference, and Exact Hostname (`APPROVED`)

- **Provider:** **Helius** — confirmed by owner (`sethoshi18`).
- **Endpoint:** Existing **`SNAPSHOTTER_RPC_URL`** configuration — confirmed by owner (`sethoshi18`); no secret URL, API key, or credentials are exposed or modified.
- **Confirmed exact bare lowercase hostname:** **`mainnet.helius-rpc.com`** — explicitly confirmed and approved by owner (`sethoshi18`) solely for the `D-1-FISHIN-RO-001-EXT-01` operation.
- **Validator enforcement:** Pinned in `EXT01_CONSTANTS.APPROVED_HELIUS_HOSTNAMES = ["mainnet.helius-rpc.com"]` with `EXT01_CONSTANTS.APPROVED_HOSTNAME_REF = "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"`. The validator accepts only this exact bare lowercase hostname with `provider_identity.hostname_approval_ref === "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01"` and rejects any URL scheme, port, path, query string, credential, uppercase string, or alternate hostname fail-closed.
- **Boundary preserved:** This hostname confirmation does **not** establish cryptographic provider/source authenticity or infrastructure independence. Cluster identity remains separately verified through structured `getGenesisHash` (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`).

---

## 3. Decision C — Narrow Owner Waiver for PR #43 Unsigned Commits (`APPROVED`)

- **Decision:** Existing unsigned commits on `GraveYield/grave-indexer` PR #43 (`prep/ext01-operator-package`) are **accepted under a narrow owner waiver**.
- **Policy alignment:** Verified against live GitHub repository configuration (`GET /repos/GraveYield/grave-indexer/branches/main/protection` → `404`; active ruleset `indexer-guard` ID `28135855` enforces `deletion`, `required_status_checks`, and `code_quality`, and does not enforce `required_signatures`).
- **Scope of waiver:** Applies strictly to PR #43 (`prep/ext01-operator-package`) without history rewriting or force-pushing. Does not claim that unsigned commits are cryptographically verified.

---

## 4. Unchanged Scope and Non-Authorization Boundaries

All other provisions of `D-1-FISHIN-RO-001-EXT-01` remain unchanged, including:
- Designated operator: `sethoshi18`; execution environment: `owner-controlled Termux workspace`.
- Approved window: December 14, 2026, `08:00–09:00 UTC` (`16:00–17:00 PHT`); exclusive hard expiration `2026-12-14T09:00:00Z`.
- Helius primary (`SNAPSHOTTER_RPC_URL`) only; `getProgramAccountsV2` for LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`; classic SPL Token program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) only; `finalized` commitment; `encoding: "base64"`.
- Maximum multi-page classification remains `PARTIALLY VERIFIED` (never `VERIFIED`), with fail-closed `BLOCKED` on any error, anomaly, incomplete pagination, or mismatch.
- Does **not** authorize any additional RPC method, Alchemy enumeration, Token-2022 check, transaction, simulation, deployment, state change, custody attribution, UNCX screening, sink exclusion, publication, archive upload, salvage, D5 acceptance, or independent Mainnet RPC initiation by Gemini.

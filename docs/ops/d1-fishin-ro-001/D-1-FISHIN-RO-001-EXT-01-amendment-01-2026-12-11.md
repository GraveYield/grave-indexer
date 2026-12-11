# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Amendment 01

**Pagination Limits, Helius Provider/Endpoint Confirmation, and PR #43 Commit-Signature Waiver**

- **Amendment ID:** `D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01`
- **Parent authorization:** `D-1-FISHIN-RO-001`
- **Authorization being amended:** `D-1-FISHIN-RO-001-EXT-01` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md`)
- **Repository:** `GraveYield/grave-indexer` (PR #43)
- **Owner:** `sethoshi18`
- **Approval Date:** `2026-12-11` UTC (`2026-12-12` PHT)
- **Approval Reference:** Owner's explicit decision in the governing governance conversation (`2026-12-11` UTC / `2026-12-12` PHT)
- **Overall Status:** **PARTIALLY APPROVED — Pagination limits (`1000` / `20`) and PR #43 unsigned-commit waiver APPROVED; exact bare Helius hostname string STILL PENDING explicit owner entry**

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

## 2. Decision B — Helius Provider, Endpoint Reference, and Hostname Confirmation (`PROVIDER/ENDPOINT CONFIRMED; EXACT BARE HOSTNAME STRING PENDING`)

- **Provider:** **Helius** — confirmed by owner (`sethoshi18`).
- **Endpoint:** Existing **`SNAPSHOTTER_RPC_URL`** configuration — confirmed by owner (`sethoshi18`); no secret URL, API key, or credentials are exposed or modified.
- **Hostname approval status:** Owner confirmed hostname approval in principle without exposing any secret URL or credentials, **but did not yet specify the exact bare lowercase hostname string** (e.g., whether `SNAPSHOTTER_RPC_URL` resolves to `mainnet.helius-rpc.com` or a tenant-specific Helius subdomain).
- **Fail-closed enforcement preserved:** Per PR #43 Finding 5 and Amendment 01 §2, `mainnet.helius-rpc.com` is **not** inferred or assumed merely because it appeared in earlier preparation code. `EXT01_CONSTANTS.APPROVED_HELIUS_HOSTNAMES` remains empty (`[]`) and `EXT01_CONSTANTS.APPROVED_HOSTNAME_REF` remains `null` until the owner enters the exact bare lowercase hostname string (no `https://`, port, path, query string, or API key). Operational hostname validation remains **BLOCKED** (`provider_hostname_approval_missing`) until that exact string is recorded.
- Cluster identity remains separately verified through structured `getGenesisHash` (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`), and hostname confirmation does not establish cryptographic provider authenticity or infrastructure independence.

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

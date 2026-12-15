# D-1-FISHIN-RO-001-EXT-01 — Owner Decision Record: Supplemental Helius V2 Schema-Compatibility Probe (02)

**Standalone Owner Authorization (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Decision ID:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02`
- **Parent Authorization:** `D-1-FISHIN-RO-001`
- **Authorization Status:** **`APPROVED BY OWNER (sethoshi18)`** (explicitly approved for the narrow scope and execution window below)
- **Probe Execution Status:** **`PREPARED — NOT EXECUTED`** (authorization is approved, but the probe has not been executed and zero RPC calls have been initiated)
- **Prior Expired Probe Records (Preserved Unchanged as Append-Only History):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-2026-12-12.md` (`D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01`; December 13 window expired)
  - `docs/ops/d1-fishin-ro-001/EXT-01-schema-probe-rehearsal-2026-12-13.md` (disposition `BLOCKED — PRE-RPC LOCAL PREFLIGHT INCOMPLETE`; 0 RPC requests sent)
- **Related EXT-01 Records (Separate and Unchanged):**
  - `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-03-2026-12-15.md` (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-03`)
  - `docs/ops/d1-fishin-ro-001/EXT-01-supplemental-schema-probe-02-procedure-2026-12-15.md` (Companion Operator Procedure)
- **Repository:** `GraveYield/grave-indexer`
- **Owner / Designated Operator:** `sethoshi18`
- **Execution Environment:** `owner-controlled Termux workspace`

---

## 1. Approval Status & Approved Execution Window

| Field | Status / Approved Value |
| --- | --- |
| **Authorization Status** | **`APPROVED BY OWNER (sethoshi18)`** |
| **Probe Execution Status** | **`PREPARED — NOT EXECUTED`** (approved for execution only inside the window below; zero RPC calls initiated) |
| **Approved Execution Date** | Tuesday, December 15, 2026 |
| **Approved Probe Window** | **`05:00–05:15 UTC`** (**`13:00–13:15 PHT`** / **`1:00–1:15 PM PHT`**) — inclusive start `2026-12-15T05:00:00Z`, exclusive hard expiration `2026-12-15T05:15:00Z` |
| **Offline Evidence Review Window** | **`05:15–06:00 UTC`** (**`13:15–14:00 PHT`** / **`1:15–2:00 PM PHT`**) — offline evidence handling, redaction, hashing, validation, and review after probe requests stop |
| **Conditional EXT-01 Window (Separate Authorization)** | **`06:00–07:00 UTC`** (**`14:00–15:00 PHT`** / **`2:00–3:00 PM PHT`**) — inclusive `2026-12-15T06:00:00Z`, exclusive `2026-12-15T07:00:00Z` (Amendment 03 / PR #49); **conditional** on completed offline probe review and all applicable execution gates |

**Distinction between approval and execution:** Owner approval of `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` authorizes **only** the narrow three-request read-only probe inside the approved window above. The probe remains **`PREPARED — NOT EXECUTED`**; no RPC request has been sent, and this record must not be cited as execution evidence or completion.

**Settled Operational Sequence & Conditional EXT-01 Gate:**
1. The supplemental schema probe is authorized strictly for `05:00–05:15 UTC` (`1:00–1:15 PM PHT`) within its bounded read-only scope; no later than `2026-12-15T05:15:00Z` (`1:15 PM PHT`), the operator must stop issuing probe requests.
2. From `05:15–06:00 UTC` (`1:15–2:00 PM PHT`), the operator performs offline evidence handling, validation, and review.
3. EXT-01 may proceed during `06:00–07:00 UTC` (`2:00–3:00 PM PHT`) **only if** the probe evidence has been reviewed and all applicable acceptance conditions and execution gates are satisfied.
4. If the probe is `INCONCLUSIVE`, `BLOCKED`, fails its checks, or offline review is incomplete, **EXT-01 must remain on hold (`BLOCKED`)**. The Amendment 03 EXT-01 window must **not** be treated as automatic or unconditional permission to proceed regardless of probe results, and probe completion/review is a prerequisite rather than a substitute for any other required authorization or execution gate.

---

## 2. Exact Purpose and Narrow Scope (Up to Three Sequential Read-Only Requests)

- **Purpose:** Verify Helius acceptance of the exact `getProgramAccountsV2` JSON-RPC parameter structure (`commitment`, `encoding`, `withContext`, `minContextSlot`, `filters`, `limit: 1`, omitted `paginationKey`) and observe the live JSON-RPC response structure (`result.context.slot`, `result.value.accounts`, `result.value.paginationKey`, and nested `entry.account` fields) before the Amendment 03 EXT-01 window.
- **Scope:** Strictly **up to three sequential read-only JSON-RPC requests** (Category B-RO), subject to the fail-closed stop conditions in §6:
  1. **Request 1 — `getGenesisHash`:** Verify Solana Mainnet-Beta cluster identity (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`). Any mismatch halts immediately (`BLOCKED`).
  2. **Request 2 — `getTokenSupply` (`finalized`):** Read supply context for FISHIN/WSOL LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `commitment: "finalized"`. Extract `anchor_slot = response_body.result.context.slot` to supply `minContextSlot` for Request 3.
  3. **Request 3 — Single `getProgramAccountsV2` (`limit: 1`, cursor omitted):** Issue exactly one `getProgramAccountsV2` request using the exact two-element `params` array defined in §4.

---

## 3. Exact Provider and Mainnet-Beta Constraints

| Constraint | Required Value |
| --- | --- |
| **Provider** | Helius only, referenced solely via secret name `SNAPSHOTTER_RPC_URL` |
| **Required Hostname** | Exact bare lowercase hostname `mainnet.helius-rpc.com` (Alchemy `GY_REVALIDATION_RPC_URL` and all other providers excluded) |
| **Cluster** | Solana Mainnet-Beta (`solana:mainnet-beta`) |
| **Expected Genesis Hash** | `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d` (exact match required) |
| **Program ID** | Classic SPL Token program `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` only (Token-2022 excluded) |
| **LP Mint** | `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` |
| **Method Restriction** | `getGenesisHash`, `getTokenSupply`, and one `getProgramAccountsV2` only (standard `getProgramAccounts`, `getSlot`, and all other methods excluded) |

---

## 4. Exact JSON-RPC Request Parameters & Expected Response Structure

### 4.1 Exact `getProgramAccountsV2` JSON-RPC `params` Array

The `getProgramAccountsV2` JSON-RPC request body must pass an exact **two-element `params` array**:

- **Element 1 (`params[0]`):** Classic SPL Token program ID string `"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`.
- **Element 2 (`params[1]`):** Configuration object containing **only** the approved fields:
  - `"commitment": "finalized"`
  - `"encoding": "base64"`
  - `"withContext": true`
  - `"minContextSlot"`: integer slot obtained dynamically from the preceding `getTokenSupply` response (`response_body.result.context.slot`)
  - `"filters"`: single-element array containing one `memcmp` filter at `offset: 0` with `bytes: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"` (no `dataSize` filter)
  - `"limit": 1`
- **Omitted initial cursor:** The initial request **must omit `paginationKey` entirely** from `params[1]`. Do **not** pass `null`, an empty string `""`, or a fabricated cursor.

**Illustrative `params` array (the slot `123456789` below is illustrative only — do not hardcode it; supply the live `result.context.slot` from Request 2 at execution time):**

```json
[
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  {
    "commitment": "finalized",
    "encoding": "base64",
    "withContext": true,
    "minContextSlot": 123456789,
    "filters": [
      {
        "memcmp": {
          "offset": 0,
          "bytes": "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"
        }
      }
    ],
    "limit": 1
  }
]
```

### 4.2 Expected JSON-RPC Response Body Structure (`getProgramAccountsV2`)

Inside the raw JSON-RPC response body (`response_body`), the expected top-level result paths are:

- `result.context.slot` (integer slot; expected `>= minContextSlot`)
- `result.value.accounts` (array of account entries; expected `length <= 1` for `limit: 1`)
- `result.value.paginationKey` (`string` or `null`)

Each `entry` in `result.value.accounts` is expected to contain:

- `entry.pubkey` (Base58 public key string)
- `entry.account.lamports` (unsigned integer)
- `entry.account.owner` (expected `"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`)
- `entry.account.data` (expected `[base64String, "base64"]` tuple decoding to 165 bytes)
- `entry.account.executable` (expected boolean `false`)
- `entry.account.rentEpoch` (unsigned integer / numeric string)

`owner`, `executable`, and `data` are nested under `entry.account`, **never** direct properties of `entry`.

**Empty-array classification rule:** If `result.value.accounts` is an empty array (`length === 0`), record all account-layout and 165-byte SPL Token account checks explicitly as **`NOT OBSERVED`**. Do **not** report those checks as passed.

---

## 5. Evidence Capture, Transport Metadata Separation, Redaction & Hashing

HTTP status codes and request/response timestamps are **HTTP transport metadata** — they are **not** fields inside the JSON-RPC response body or `result`.

Every probe request must be preserved locally in a structured evidence record that keeps transport metadata strictly separate from the JSON-RPC request and response bodies:

- `transport.http_status` (numeric HTTP status, e.g. `200`)
- `transport.request_timestamp_utc` (strict Gregorian UTC ISO-8601 `...Z`)
- `transport.response_timestamp_utc` (strict Gregorian UTC ISO-8601 `...Z`)
- `request_body` (redacted JSON-RPC request body: `jsonrpc`, `id`, `method`, `params`)
- `response_body` (redacted JSON-RPC response body: `jsonrpc`, `id`, `result` or `error`)

**Preservation, Redaction & Hashing Rules:**
- Store all outputs locally in a fresh isolated directory outside any git repo (`$HOME/ext01-evidence/D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02-<UTC_STAMP>/{raw,logs,reports,hashes}`). Never commit raw evidence or upload externally.
- Strip all endpoint URLs, API keys, query strings, bearer tokens, and authorization headers before writing to disk.
- Run the fail-closed Node redaction scanner (`docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.5) and confirm `REDACTION_CLEAN`.
- Generate and verify `hashes/SHA256SUMS` using the deterministic empty-dir-safe procedure (`docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.6) plus `sha256sum -c hashes/SHA256SUMS`.

---

## 6. Explicit Stop Conditions (Halt Immediately -> `BLOCKED` or `INCONCLUSIVE`; Zero Retries)

Halt immediately with **zero retries or fallback requests** if any of the following occurs:

1. Explicit owner approval of `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` or its execution window is withdrawn or superseded.
2. Current UTC time is outside the owner-approved window (`< start` or `>= expiration`).
3. Local preflight is incomplete (dirty repo, validator SHA mismatch, missing `logs/env-versions.txt`, Termux session reset, or pre-existing one-shot guard).
4. `SNAPSHOTTER_RPC_URL` is unset or its bare lowercase hostname is not `mainnet.helius-rpc.com`.
5. `getGenesisHash` returns anything other than `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
6. Any request returns a non-`200` `transport.http_status`, a JSON-RPC `response_body.error`, HTTP `429`, or a network timeout.
7. `getProgramAccountsV2` returns a malformed or unexpected schema (e.g., missing `result.context.slot`, missing `result.value.accounts`, missing `result.value.paginationKey`, or provider rejection of the omitted cursor).
8. Any redaction scan violation or `SHA256SUMS` verification error occurs.

---

## 7. Explicit Non-Authorization Confirmation & Interpretation Ceiling

This authorization **does not authorize**:

- **EXT-01 full enumeration (`limit: 1000`, `max_pages: 20`) or EXT-01 Page 1.**
- A second `getProgramAccountsV2` request or any additional pagination page.
- A final `getTokenSupply` request.
- Retries, alternate request shapes, or fallback requests.
- Standard `getProgramAccounts`, `getSlot`, or any other RPC method.
- Alchemy (`GY_REVALIDATION_RPC_URL`) or any alternate RPC provider.
- Transactions, signing, simulations, deployments, initialization, or state-changing operations.
- Devnet or Testnet activity, repository code/workflow changes, external uploads, `OD-5` dispatch, `OD-6` publication, or `OD-7` acceptance.

**Maximum Interpretation Ceiling:** A successful probe establishes **only** that Helius accepted the tested `getProgramAccountsV2` request and reveals the observed response shape. It must **never** be represented as proof of multi-page pagination correctness, cursor stability, enumeration completeness, absence of gaps/duplicates, atomic snapshot semantics, LP supply reconciliation, or EXT-01 readiness.

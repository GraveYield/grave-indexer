# D-1-FISHIN-RO-001-EXT-01 — Operator Execution Runbook

> **HISTORICAL / NON-OPERATIVE DRAFT NOTICE:** This file is a superseded December 14, 2026 draft review artifact retained for historical reference only. It is **not** the canonical operator runbook and does **not** authorize execution. Use `docs/ops/d1-fishin-ro-001/EXT-01-operator-runbook.md` and `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-06-2026-12-15.md` as the operative runbook and schedule.

**Status:** `HISTORICAL DRAFT — Non-Operative Review Artifact Only` (not an execution authorization; does not amend `D-1-FISHIN-RO-001-EXT-01`)  
**Authorization Record:** `D-1-FISHIN-RO-001-EXT-01` (Parent: `D-1-FISHIN-RO-001`, Category B-RO — Public Mainnet-Beta Read-Only)  
**Scheduled Execution Window:** December 14, 2026, **08:00–09:00 UTC** (**16:00–17:00 PHT**)  
**Designated Operator:** `sethoshi18`  
**Execution Environment:** Owner-controlled Termux workspace  

> **Pre-Window Readiness Status:**
> - **Frozen Execution Limits (Owner-Approved):** `limit = 1,000` accounts per page and `max_pages = 20` page requests (maximum nominal capacity bound of `20,000` account records; not a Helius performance guarantee or live-tested FISHIN inventory requirement). Both values are frozen and must not change during the execution window.
> - **Open Pre-Window Prerequisite (1 item remaining):** Redacted request and response example from the operator's earlier successful local Helius `getProgramAccountsV2` probe (no endpoint URLs, API keys, or credentials). No runnable script is finalized or claimed tested until aligned to that schema before `2026-12-14T08:00:00Z`.

---

## 1. Purpose, Scope, and Authorization Reference

This runbook defines the operational procedure, validation checks, reconciliation rules, fail-closed stop conditions, and local evidence-preservation requirements for executing the owner-approved **`D-1-FISHIN-RO-001-EXT-01`** enumeration of SPL Token LP accounts for the FISHIN/WSOL liquidity pool LP mint.

### 1.1 Controlling Authorization & Supporting Records

| Record | Repository Path / Reference | Merge Commit / Status |
| --- | --- | --- |
| **Governing Authorization** | `docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-authorization-2026-12-10.md` (`GraveYield/grave-indexer` PR #37) | Merged at `dd952f2a032eb3c3455ae6777823742dee1988b4` |
| **RPC Endpoint Verification** | `docs/ops/d1-fishin-ro-001/rpc-endpoint-verification-2026-12-10.md` (`GraveYield/grave-indexer` PR #35) | Merged at `6bf8f3d430a0faac4ae8ab8b6c91d614a25d496c` |
| **This Runbook** | `docs/ops/d1-fishin-ro-001/EXT-01-operator-execution-runbook.md` | Draft PR (review artifact only) |

### 1.2 Authorized Target & Method Scope

| Parameter | Authorized Value |
| --- | --- |
| **Cluster** | Solana Mainnet-Beta |
| **Expected Genesis Hash** | `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d` |
| **Target Pool (context only)** | `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP` (Raydium AMM V4 `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`) |
| **Target LP Mint** | `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` |
| **Token Program (Dec 14 window)** | SPL Token Program **only**: `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` |
| **RPC Provider / Endpoint Ref** | Helius primary endpoint (`SNAPSHOTTER_RPC_URL` — secret-managed reference only) |
| **Commitment** | `finalized` |
| **Permitted JSON-RPC Methods** | `getGenesisHash`, `getTokenSupply` (pre- and post-enumeration), `getProgramAccountsV2` |

### 1.3 Project-Status Boundary

- This enumeration is a bounded **inventory input only**. It does **not** close `OD-3`, establish custody attribution, or certify a sink ledger.
- **D5 Operational Acceptance remains `0/9` gates passed**, genuine D5 producer execution has not occurred, `OD-1` remains partially verified (independent review of the complete D5 evidence bundle is incomplete), and `OD-2` remains open/unverified (provider infrastructure-independence attestations have not been received). Track A engineering defects (`DEF-1`, `DEF-2`, `DEF-6`) are closed without closing D5.
- Protocol economics and rights are unchanged and outside the scope of this runbook (40% Salvor / 40% original LP holders / 20% protocol; non-expiring LP-holder claims; Salvor-attributable LP-holder leaves remain stranded; no governance token, NFTs, points, staking, or airdrop).

---

## 2. Operator, Execution Window, Endpoint Handling, and Safety Boundaries

### 2.1 Operator & Execution Window

- **Sole Approved Operator:** `sethoshi18`
- **Execution Environment:** Owner-controlled Termux workspace (Android ARM64).
- **Approved Date:** December 14, 2026.
- **Approved Window:** **08:00–09:00 UTC** (**16:00–17:00 PHT**).
- **Hard Expiration:** `2026-12-14T09:00:00Z`. Do not initiate any EXT-01 RPC call before `2026-12-14T08:00:00Z` and do not issue any new RPC request after `2026-12-14T09:00:00Z`.

### 2.2 Role & Initiation Boundary

- **`sethoshi18` initiates all authorized Mainnet RPC requests** directly from the owner-controlled Termux workspace.
- **Gemini may prepare and review commands, scripts, and outputs only.** Gemini must never independently initiate, dispatch, or test Mainnet RPC requests.
- This runbook and its Draft PR are preparation and review artifacts only. No public-cluster activity is permitted during preparation.

### 2.3 Endpoint & Credential Hygiene

- Reference the authorized Helius endpoint **only** via the configured environment variable name `SNAPSHOTTER_RPC_URL`.
- **Never** print, echo, log, commit, paste into chat, or store in evidence files any endpoint URL, API key, query string, bearer token, or secret environment-variable value.
- All raw request/response captures must have the endpoint URL and any authorization headers/query parameters redacted before being written to disk or shared for review.
- The secondary endpoint (`GY_REVALIDATION_RPC_URL` / Alchemy) is unchanged and **not** authorized for enumeration during this window.

### 2.4 Safety Boundaries

- **Strictly read-only:** Zero transactions, signing, simulations, deployments, account creations, token transfers, or state-changing calls.
- **Strictly sequential:** Issue one RPC request at a time; never fan out concurrent page requests.
- **Fail closed:** Any unexpected error, missing field, anomaly, or mismatch halts completeness claims and classifies the run as `BLOCKED`.

---

## 3. Pre-Window Local-Only Preparation

Complete all items below **locally** before `2026-12-14T08:00:00Z`. Do **not** execute Mainnet RPC calls, probe `SNAPSHOTTER_RPC_URL`, or perform any public-cluster activity during preparation.

### 3.1 Execution-Readiness Decision Table & Frozen Limits

| Prerequisite / Parameter | Current State | Governance & Pre-Window Requirement |
| --- | --- | --- |
| **Helius V2 Tested Request/Response Schema** | **OPEN / MISSING** | Operator provides a **redacted** request and response example from the earlier successful local Helius `getProgramAccountsV2` probe (`rpc-endpoint-verification-2026-12-10.md` §5.3) with all URLs, API keys, and credentials removed. Align the final command/script strictly to that tested schema rather than guessing undocumented fields. |
| **Page Size (`limit`)** | **FROZEN: 1,000** | Owner-approved, operator-selected deterministic page size (`1,000` accounts per page), supplied in every `getProgramAccountsV2` request. Must remain unchanged throughout the execution window. |
| **Safety Page Cap (`max_pages`)** | **FROZEN: 20** | Owner-approved, operator-selected local/client-side safety cap (`20` page requests; not a Helius RPC parameter), enforced by the operator's runner. Must remain unchanged throughout the execution window. |

**Scope and Meaning of Frozen Execution Limits:**
- **Nominal account capacity bound:** `1,000` accounts per page × `20` page requests = **`20,000` account records** maximum nominal capacity.
- **Not a guarantee or inventory estimate:** These limits are **not** Helius performance guarantees and are **not** live-tested FISHIN inventory requirements. They do **not** imply that the actual FISHIN LP token-account count is known or guaranteed to fit within `20,000` records.
- **Immutability during execution:** Neither `limit` nor `max_pages` may be altered during the December 14, 2026 window. Any revised limit requires a separate owner-approved pre-window update.

> **Script Readiness Rule:** Because the redacted Helius V2 probe schema is not yet available, this Draft PR intentionally does **not** include or claim a tested executable script. Finalize and locally fixture-test the runner script only after the redacted probe schema is supplied and aligned.

### 3.2 Local Workspace & Offline Harness Preparation

1. **Create an isolated local evidence directory** outside any git-tracked path (for example, `~/ext01-evidence/2026-12-14-run/`), with subdirectories:
   - `raw/` (redacted request and response JSON files)
   - `logs/` (pagination log, validation log, error/stop log)
   - `reports/` (reconciliation summary, outcome classification, tool-version record)
   - `hashes/` (`SHA256SUMS` and bundle manifest)
2. **Verify git cleanliness:** Confirm no evidence files will be placed inside a git repository working tree that could be accidentally committed or pushed.
3. **Offline logic verification (zero network calls):** Once the runner script is aligned to the operator's redacted probe schema with frozen `limit = 1,000` and local `max_pages = 20`, test all local parsing, SPL Token decoding, duplicate-pubkey detection, cycle detection, empty-page anomaly detection, page-20 non-null-cursor stop handling, `minContextSlot` enforcement, and `BigInt` supply reconciliation against synthetic offline JSON fixtures only.

---

## 4. Required Tools and Local Environment Checks

Run these checks locally in Termux before the window opens. None of these checks contact any RPC endpoint.

### 4.1 Required Tools & Version Capture

Verify each tool is installed and record its version in `reports/env-versions.txt`:

- **Node.js (`node`)** — primary local runner runtime (matching the Termux ARM64 setup used in `rpc-endpoint-verification-2026-12-10.md` §10). Record `node -v`.
- **`sha256sum`** (`coreutils`) — detached SHA-256 digest generation for all preserved evidence files. Record `sha256sum --version | head -n 1`.
- **`date`** — UTC timestamp recording (`date -u +"%Y-%m-%dT%H:%M:%SZ"`). Confirm Termux system clock is synchronized to UTC/PHT before the window opens.
- **`jq`** (optional, recommended for offline JSON inspection and redaction verification). Record `jq --version` if installed.
- **`git`** (optional, for recording the local `grave-indexer` commit SHA if referencing repository documentation). Record `git rev-parse HEAD` if inside a local checkout.

### 4.2 Non-Secret Local Environment Checks

1. **Confirm `SNAPSHOTTER_RPC_URL` is populated without printing it:**
   ```bash
   test -n "${SNAPSHOTTER_RPC_URL:-}" && echo "SNAPSHOTTER_RPC_URL=SET" || echo "SNAPSHOTTER_RPC_URL=UNSET"
   ```
2. **Confirm expected provider hostname locally (without printing the URL, path, or query string):** Use an in-memory URL parser (e.g., `new URL(process.env.SNAPSHOTTER_RPC_URL).hostname`) that outputs only a boolean match against the expected Helius hostname pattern and never prints the full URL or credentials.
3. **Confirm local disk space:** Run `df -h "$HOME"` to verify ample storage for full raw multi-page JSON responses and manifests.

---

## 5. Request Configuration and Pagination Procedure

### 5.1 Frozen Request Parameters

Every `getProgramAccountsV2` request during the window must use identical, immutable filter and context parameters:

| Parameter | Required Value |
| --- | --- |
| **Endpoint** | `SNAPSHOTTER_RPC_URL` (Helius primary only) |
| **Method** | `getProgramAccountsV2` |
| **Program ID** | `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (SPL Token Program only) |
| **Commitment** | `"finalized"` |
| **Mint Filter** | `memcmp` at offset `0` matching `"CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"` |
| **Account Data-Size Filter** | **None** — do **not** impose a fixed `dataSize` filter (e.g., do not filter to `165` bytes at the RPC layer) |
| **Context Wrapping** | `withContext: true` |
| **Minimum Context Slot** | `minContextSlot: <anchor_slot>` (integer slot from Step 2 `getTokenSupply`) |
| **Page Size (`limit`)** | `1,000 accounts per page — FROZEN` (owner-approved, operator-selected deterministic page size; sent in every `getProgramAccountsV2` request) |
| **Safety Page Cap (`max_pages`)** | `20 page requests — FROZEN` (owner-approved, operator-selected local/client-side safety cap enforced by the operator's runner; not a Helius RPC parameter; nominal capacity bound of `20,000` account records) |
| **Request Envelope & Cursor Field Placement** | `<OPEN PREREQUISITE — MUST MATCH OPERATOR'S REDACTED LOCAL PROBE SCHEMA>` |

> **Capacity Bound Qualification:** `limit = 1,000` × `max_pages = 20` defines a maximum nominal account capacity bound of `20,000` account records. This bound is **not** a Helius performance guarantee, is **not** a live-tested FISHIN inventory requirement, and does **not** imply that the actual FISHIN LP account count is known or guaranteed to fit within `20,000` records.

> **Schema Alignment Warning:** The earlier one-account Helius V2 probe (`rpc-endpoint-verification-2026-12-10.md` §5.3) exposed top-level `accounts`, `paginationKey`, and `count` without verifying `withContext: true`, `minContextSlot`, cursor placement, or complete pagination behavior. Do **not** invent undocumented JSON-RPC parameter names or nesting. Confirm exact parameter placement against the operator's redacted local probe before execution; if Helius rejects `withContext: true` or `minContextSlot` or omits `result.context.slot`, fail closed immediately under Section 8.

### 5.2 Authorized Enumeration Sequence (Execute Strictly in Order)

Execute all steps sequentially inside `2026-12-14 08:00–09:00 UTC` (`16:00–17:00 PHT`). Record UTC start and end timestamps for the full run and for every request.

1. **Step 1 — Confirm Mainnet Genesis Hash**
   - Call `getGenesisHash` on `SNAPSHOTTER_RPC_URL`.
   - Verify the returned hash equals `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d` exactly.
   - Save redacted request/response. Abort immediately (`BLOCKED`) on any mismatch or error.

2. **Step 2 — Read Initial LP Mint Supply and Establish Anchor Context**
   - Call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"`.
   - Extract and record:
     - `initial_supply_raw` (raw integer string / `BigInt` from `result.value.amount`)
     - `decimals` (`result.value.decimals`)
     - `anchor_slot` (`result.context.slot`)
     - UTC request/response timestamps
   - Save redacted request/response. Abort immediately (`BLOCKED`) if any field is missing, non-numeric, or malformed.

3. **Step 3 — Request Page 1 of `getProgramAccountsV2`**
   - Issue Page 1 sequentially using the verified probe request envelope with:
     - Program ID `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`
     - `commitment: "finalized"`
     - `memcmp` filter on `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at offset `0` (no fixed `dataSize` filter)
     - Frozen `limit = 1,000` (sent on page 1 and unchanged on every subsequent page)
     - `withContext: true`
     - `minContextSlot: anchor_slot`
     - Initial cursor omitted or `null` per the verified probe schema (record `input_paginationKey: null` in the pagination log).

4. **Step 4 — Validate Response Structure and Traverse Pages Sequentially**
   - On **every** page `p` (`1 <= p <= 20`, enforced locally by the operator's runner via `max_pages = 20`):
     - Confirm HTTP `200` and absence of a JSON-RPC `error` field.
     - Validate required contextual response paths from `D-1-FISHIN-RO-001-EXT-01`:
       - `result.context.slot` — must be present, a finite integer, and `>= anchor_slot`.
       - `result.value.accounts` — must be an array.
       - `result.value.paginationKey` — key must exist and value must be either a non-empty string cursor or exact JSON `null`.
     - Capture optional count metadata only when present:
       - Record `totalResults` if returned by Helius.
       - Record `count` **only** if actually present in the response.
       - Do **not** assume either `totalResults` or `count` is guaranteed.
     - Save the redacted raw request and response body for page `p`, and append a row to the pagination log (`page_index`, `input_paginationKey`, `returned_paginationKey`, `accounts_length`, `totalResults` if present, `count` if present, `context_slot`, `http_status`, `utc_start`, `utc_end`).
     - Check pagination invariants:
       - **Empty-page anomaly:** If `accounts.length === 0` and `paginationKey !== null`, **fail closed immediately** (`BLOCKED`). Do not silently terminate or treat the run as complete.
       - **Cycle detection:** If `paginationKey !== null` and `paginationKey` already exists in the set of previously seen cursors, **fail closed immediately** (`BLOCKED`).
       - **Short-page rule:** If `accounts.length < 1,000` (`limit`) and `paginationKey !== null`, do **not** stop. A short page does **not** prove pagination is complete.
     - Add any non-null `paginationKey` to the seen-cursor set.

5. **Step 5 — Validate Each Returned Token Account**
   - Validate every account in `result.value.accounts` against all rules in Section 6 (program ownership, SPL Token layout, mint binding, valid state, and global duplicate-pubkey detection).
   - If any account fails validation or duplicates a previously seen pubkey, record the exact page, pubkey, and failure reason, and **fail closed immediately** (`BLOCKED`).

6. **Step 6 — Continue Until `paginationKey === null` (Enforcing Page-20 Local Cap)**
   - If `result.value.paginationKey === null`: pagination has terminated cleanly. Proceed to Step 7.
   - If `result.value.paginationKey !== null`:
     - **Page-20 safety-cap stop rule (fail closed):** If `p >= 20` (i.e., page 20 returns a non-null `paginationKey`), **stop immediately** and classify the enumeration as **`BLOCKED`** due to the local safety cap (`max_pages = 20`) being reached before pagination terminated. Preserve all available evidence collected through page 20 and report the result as incomplete/`BLOCKED`. Do **not** increase `max_pages`, change `limit`, continue beyond page 20, or treat the incomplete enumeration as reconciled; any revised cap requires a separate owner-approved pre-window update.
     - Check that current UTC time is still before `2026-12-14T09:00:00Z`. If the window has expired, stop and classify `BLOCKED`.
     - Issue page `p + 1` sequentially with the **exact same** filter, commitment, `limit = 1,000`, `withContext`, and `minContextSlot` parameters and the returned `paginationKey`.

7. **Step 7 — Read Final LP Mint Supply**
   - Immediately after pagination terminates (`paginationKey === null`), call `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` with `commitment: "finalized"` and `minContextSlot: anchor_slot`.
   - Record `final_supply_raw`, `final_slot` (`result.context.slot`), and UTC timestamps.
   - Verify `final_slot >= anchor_slot`. Save redacted request/response.

8. **Step 8 — Reconcile Enumerated Balances Against Both Supply Observations**
   - Execute raw-integer reconciliation per Section 7.

9. **Step 9 — Preserve Evidence and Compute SHA-256 Digests**
   - Finalize all logs, reports, SHA-256 digests, and the local bundle manifest per Section 9.

---

## 6. Account-Record Validation

Validate **every** returned account record before including its balance in the reconciliation sum:

| Check | Requirement | Failure Handling |
| --- | --- | --- |
| **Owning Program** | `account.owner === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"` | Fail closed (`BLOCKED`); log rejected record |
| **Layout Conformance** | Decodes cleanly as a valid SPL Token account binary layout (165-byte SPL Token account structure; validated locally because no RPC `dataSize` filter is used) | Fail closed (`BLOCKED`); log rejected record |
| **Decoded Mint** | Decoded `mint === "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"` | Fail closed (`BLOCKED`); log rejected record |
| **Account State** | **`initialized`** (`1`) and **`frozen`** (`2`) are **both valid and must be included**. Record exact state per account. **`uninitialized`** (`0`) or any unknown state is invalid. | Fail closed (`BLOCKED`) on any `uninitialized` or malformed state |
| **Duplicate Pubkey Check** | Token-account pubkey must be globally unique across all pages (and within each page) | Fail closed (`BLOCKED`); **never** silently deduplicate cross-page duplicates |
| **Balance Decoding** | Parse `amount` as exact unsigned 64-bit integer (`BigInt` / base-10 integer string); never use floating-point math | Fail closed (`BLOCKED`) on parse failure |

Record summary counts separately for:
- Total unique validated accounts
- `initialized` account count and raw-integer balance subtotal
- `frozen` account count and raw-integer balance subtotal
- Rejected-record count and full details of any rejected record

---

## 7. Pre- and Post-Enumeration Supply Reconciliation

### 7.1 Required Raw-Integer Equality

Reconcile strictly in **raw integer units** (using exact integer arithmetic such as `BigInt`). Report decimals-adjusted UI amounts separately for readability only.

```text
sum(unique enumerated LP-token account balances) == initial_supply_raw == final_supply_raw
```

Also verify context-slot monotonicity:
- Every page `result.context.slot >= anchor_slot`
- `final_slot >= anchor_slot`

### 7.2 Mandatory Non-Atomicity Limitation & Consistency Ceiling

- **Multi-page enumeration is not an atomic snapshot.** Each page is served at its own RPC context slot (`result.context.slot`), and state can advance between sequential page requests.
- **Equal pre- and post-enumeration supply does not prove atomicity.** Even if every page reports the exact same `result.context.slot` **and** `sum(unique enumerated balances) == initial_supply_raw == final_supply_raw`, transfers between token accounts preserve total supply and could still occur across pages without changing `getTokenSupply`.
- **Consistency ceiling:** Because non-atomic multi-page traversal cannot guarantee an atomic point-in-time holder snapshot, the **maximum defensible classification is `PARTIALLY VERIFIED`** — **never `VERIFIED`**.

---

## 8. Failure Conditions and Stop Rules

Triggering **any** condition below halts completeness claims immediately, requires recording the exact failure state (with secrets redacted), and forces final classification to **`BLOCKED`**:

1. **Genesis mismatch:** `getGenesisHash` does not equal `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`, or endpoint/cluster identity verification fails.
2. **RPC, HTTP, rate-limit, or timeout error:** Any non-200 HTTP status, JSON-RPC `error` payload (including `-32600` query-limit errors), HTTP `429` throttling, transport error, or request timeout.
3. **Malformed or missing response fields:** Missing or invalid `result.context`, `result.context.slot`, `result.value`, `result.value.accounts`, or `result.value.paginationKey`.
4. **Missing context or context below anchor:** Server omits `result.context.slot` despite `withContext: true`, any page has `result.context.slot < anchor_slot`, or post-enumeration `final_slot < anchor_slot`.
5. **Incomplete, cyclic, or capped pagination:**
   - **Page-20 safety cap reached:** Page `20` (`max_pages = 20`) returns a non-null `paginationKey`. Stop immediately and classify as **`BLOCKED`** due to the local safety cap being reached before pagination terminated (`paginationKey === null`).
   - Any non-null `paginationKey` repeated (pagination cycle).
   - Empty page (`accounts.length === 0`) paired with a non-null `paginationKey`.
6. **Duplicate pubkeys:** Any token-account pubkey appears more than once within or across pages.
7. **Invalid account records:** Any account failing owner, mint, SPL Token layout, or valid-state (`initialized`/`frozen`) validation, including any `uninitialized` account.
8. **Supply mismatch or supply drift:** `sum(unique enumerated balances) != initial_supply_raw`, `sum(unique enumerated balances) != final_supply_raw`, or `initial_supply_raw != final_supply_raw`.
9. **Window expiration:** UTC time reaches `2026-12-14T09:00:00Z` before pagination terminates with `paginationKey === null` and final supply is read.

### 8.1 Prohibited Operator Overrides on Limits and Termination

Clean pagination termination strictly requires `result.value.paginationKey === null` within `max_pages = 20`. The operator must **not**:
- Increase `max_pages` (above `20`) during the execution window.
- Change `limit` (from `1,000`) during the execution window.
- Silently continue beyond page 20.
- Treat reaching the page-20 cap as successful completion.
- Treat a short page (`accounts.length < 1,000`) as proof of pagination completion.
- Treat an incomplete enumeration as reconciled.

If the page-20 cap is reached with a non-null `paginationKey`, preserve all available local evidence and report the run as incomplete/`BLOCKED`. Any revised cap requires a separate owner-approved pre-window update.

---

## 9. Evidence Capture and Preservation

### 9.1 Local-Only Preservation & Redaction Rules

- **Keep all evidence strictly local** inside the owner-controlled Termux workspace. Do **not** upload, commit to git, publish as a GitHub Release, or transfer to an external archive unless a separate publication or archive authorization is explicitly granted.
- **Redact before saving:** Strip all endpoint URLs, API keys, query strings, and secret headers from every raw request/response file and log. Identify the endpoint solely as `SNAPSHOTTER_RPC_URL`.

### 9.2 Required Evidence Bundle Contents

Preserve every item below in the local run directory:

1. **Redacted raw request and response bodies** for `getGenesisHash`, initial `getTokenSupply`, every `getProgramAccountsV2` page, and final `getTokenSupply`.
2. **Frozen request parameters:** `commitment`, `filters`, `limit = 1,000`, local `max_pages = 20`, `withContext: true`, `minContextSlot`, and the aligned request-envelope version.
3. **Per-page pagination log:** page index, input `paginationKey` (`null` on page 1), returned `result.value.paginationKey`, per-page account count, `totalResults` (if returned), `count` (only if actually present), `result.context.slot`, HTTP status, and UTC start/end timestamps.
4. **Initial and final supply observations:** `initial_supply_raw`, `final_supply_raw`, `decimals`, `anchor_slot`, `final_slot`, and UTC timestamps.
5. **Account validation results:** total accounts checked, `initialized` vs. `frozen` breakdown (counts and raw-integer subtotals), duplicate-pubkey check result, and full rejected-record details (if any).
6. **Unique account count and raw-balance reconciliation:** exact `BigInt` sum vs. `initial_supply_raw` vs. `final_supply_raw`, plus separately labeled decimals-adjusted values and explicit termination proof (`paginationKey === null` or exact stop condition).
7. **Execution metadata:** run UTC start/end timestamps, operator identifier (`sethoshi18`), Termux environment info, and tool/runtime versions (`node`, `sha256sum`, `jq`, `git` if applicable).
8. **Errors, retries, anomalies, stop conditions, and final classification:** complete record of any error or stop rule encountered and the resulting classification (`PARTIALLY VERIFIED` or `BLOCKED`).
9. **Detached SHA-256 hashes and bundle manifest:** Generate SHA-256 checksums for every preserved evidence file (e.g., `sha256sum raw/* logs/* reports/* > hashes/SHA256SUMS`) plus a manifest suitable for fresh-context independent review by Gemini Agent (`GY-D5-AGENT-REVIEW-001.md` rev 2, §5).

---

## 10. Outcome Classification and Handoff

### 10.1 Allowed Outcome Classifications

| Classification | Criteria |
| --- | --- |
| **`PARTIALLY VERIFIED`** *(Maximum defensible result)* | Executed strictly within `2026-12-14 08:00–09:00 UTC`; genesis hash matched; every page returned valid `result.context.slot >= anchor_slot`; pagination terminated with `paginationKey === null` within `max_pages = 20` (`limit = 1,000`); zero anomalies; zero duplicate pubkeys; 100% of accounts passed validation (`initialized`/`frozen` only); `sum(unique balances) == initial_supply_raw == final_supply_raw`; and complete redacted evidence bundle + SHA-256 digests preserved locally. Still capped at `PARTIALLY VERIFIED` due to non-atomic multi-page traversal. |
| **`BLOCKED`** | Any Section 8 fail-closed stop condition triggered (including page 20 returning a non-null `paginationKey`), or execution did not complete within the authorized window. |
| **`VERIFIED`** | **PROHIBITED** for multi-page `getProgramAccountsV2` enumeration. |

### 10.2 Post-Window Review Handoff

1. Run a local redaction scan across the evidence bundle to confirm zero endpoint URLs, API keys, or secret values appear in any file.
2. Verify `sha256sum -c hashes/SHA256SUMS` passes locally.
3. Share only redacted summary artifacts, pagination/reconciliation outputs, and SHA-256 digests for independent review; keep raw local evidence unpublished unless a separate publication or archive authorization is granted.
4. Record clearly in any handoff note that EXT-01 is an inventory input only and does not advance D5 gate counts (`0/9`), close `OD-3`, or certify custody.

---

## 11. Explicit Exclusions and Separate Future Workstreams

### 11.1 Explicit Exclusions (Not Authorized in This Window or by This Draft PR)

The December 14, 2026 EXT-01 window and this runbook Draft PR do **not** authorize:

- **Token-2022 cross-program enumeration** (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` is excluded from the December 14 window and requires separate authorization).
- **Alchemy enumeration** (`GY_REVALIDATION_RPC_URL`), additional Alchemy RPC methods, provider switches, or RPC plan upgrades.
- **Additional RPC methods** beyond `getGenesisHash`, `getTokenSupply`, and `getProgramAccountsV2`.
- **Transactions, signing, simulations, deployments, initializations, or lifecycle execution.**
- **Custody attribution or beneficial-ownership conclusions.**
- **UNCX locker or custody screening** (`GY-OPS-RB-05` R0–R8).
- **Sink-exclusion approval, empty `gy.sink-ledger.v1` certification, or `OD-3` closure.**
- **D5 operational acceptance** (`0/9` gates passed), `OD-5` producer dispatch, `OD-6` publication, or `OD-7` acceptance.
- **Artifact publication or external archive upload.**
- **Salvage or any other state-changing activity.**
- **Production producer modifications:** `grave-snapshotter` (`graveyield-protocol/snapshotter/src/rpc.rs`) uses standard unpaginated `getProgramAccounts` and is not modified by EXT-01.
- **Changes to protocol economics or governance invariants** (40/40/20 split, non-expiring LP-holder claims, stranded Salvor-attributable leaves, no governance token/NFTs/points/staking/airdrop).

### 11.2 Separate Future Workstreams

The following remain independent workstreams requiring their own review and explicit owner authorization:

1. **Provider-independence attestation (`OD-2` / `BL-02`)** and **independent review of the complete D5 evidence bundle (`OD-1`)**.
2. **Alchemy enumeration resolution** (addressing HTTP 429 compute-unit throttling separately from EXT-01).
3. **Custody attribution, UNCX locker screening, and sink-ledger approval (`OD-3`)** using the EXT-01 inventory strictly as one uncertified input.
4. **Production `grave-snapshotter` pagination evaluation** (separate engineering review and owner authorization before any Rust producer change).
5. **D5 genuine producer execution (`OD-5`), immutable publication (`OD-6`), and formal operational acceptance (`OD-7`)**.

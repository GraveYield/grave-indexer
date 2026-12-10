# D-1-FISHIN-RO-001-EXT-01 — Helius `getProgramAccountsV2` Paginated Enumeration for FISHIN LP Mint

**Owner-Approved Narrow Authorization Extension (Category B-RO — Public Mainnet-Beta Read-Only)**

- **Record ID:** `D-1-FISHIN-RO-001-EXT-01`
- **Parent authorization:** `D-1-FISHIN-RO-001`
- **Merged reference:** `GraveYield/grave-indexer` PR #35 — PR head commit `fb8d4864cfb9d4ade116728fe937d95050882e9a`, merge commit `6bf8f3d430a0faac4ae8ab8b6c91d614a25d496c` (`docs/ops/d1-fishin-ro-001/rpc-endpoint-verification-2026-12-10.md`)
- **Owner decision:** `APPROVED` (10 December 2026)
- **Execution status:** `SCHEDULED — NOT YET EXECUTED` (owner-approved operator `sethoshi18`, controlled Termux workspace, and one-hour window **December 14, 2026, 08:00–09:00 UTC / 16:00–17:00 PHT**; no EXT-01 RPC execution has been initiated as of this documentation update)
- **Commitment:** `finalized`
- **Authorized endpoint:** Existing Helius primary endpoint (`SNAPSHOTTER_RPC_URL` — secret-managed reference only; no URL or credential change)
- **Secondary endpoint (unchanged):** Alchemy (`GY_REVALIDATION_RPC_URL`) remains the designated secondary endpoint; **no additional RPC methods, no Alchemy enumeration, no provider switch, and no plan upgrade are proposed or authorized** under this extension.

---

## 1. Approval Status & Administrative Boundary

| Field | Recorded Value |
| --- | --- |
| **Extension ID** | `D-1-FISHIN-RO-001-EXT-01` |
| **Parent Authorization** | `D-1-FISHIN-RO-001` |
| **Owner Decision** | **APPROVED** |
| **Approval Date** | 2026-12-10 (10 December 2026) |
| **Approval Reference** | Owner's explicit approval in the governing governance conversation (10 December 2026) |
| **Approved Provider / Endpoint Ref** | Helius primary endpoint (`SNAPSHOTTER_RPC_URL` — non-secret reference only) |
| **Approved Operator** | `sethoshi18` (owner-designated on 10 December 2026) |
| **Execution Environment** | Owner-controlled Termux workspace (Gemini may prepare and review commands and outputs, but must not independently initiate Mainnet RPC requests) |
| **Execution Date** | December 14, 2026 |
| **Execution Window / Expiration** | **08:00–09:00 UTC** (**16:00–17:00 PHT**, Philippine Time) — one-hour window; expires at `2026-12-14T09:00:00Z` |
| **Current Execution Status** | **NOT YET EXECUTED** (approved future execution window only; zero EXT-01 RPC calls initiated) |

**Distinction between owner approval and execution authorization:**
- The protocol owner explicitly approved the narrow `D-1-FISHIN-RO-001-EXT-01` scope on **10 December 2026**, and subsequently designated **`sethoshi18`** as the sole approved operator, the **owner-controlled Termux workspace** as the execution environment, and **December 14, 2026, 08:00–09:00 UTC (16:00–17:00 PHT)** as the approved one-hour execution window.
- **Role boundary:** The designated operator (`sethoshi18`) performs the approved enumeration from the owner-controlled Termux environment. **Gemini may prepare and review commands and outputs, but must not independently initiate or dispatch Mainnet RPC requests.**
- **Scheduled future window only:** No EXT-01 RPC execution has occurred as of this documentation update. Committing this documentation record performs zero operational activity, does not expand `D-1-FISHIN-RO-001-EXT-01`, and must not be reinterpreted as blanket Category B-RO authorization.

---

## 2. Narrowly Scoped Permitted Operation

This extension authorizes **one additional read-only JSON-RPC method** — **`getProgramAccountsV2`** — on the existing **Helius primary endpoint (`SNAPSHOTTER_RPC_URL`) only**, solely to enumerate LP token accounts for the approved FISHIN/WSOL LP mint:

- **Cluster:** Solana Mainnet-Beta (`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`, re-verified via `getGenesisHash`)
- **Target pool (context):** `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP` (Raydium AMM V4 `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`)
- **Target LP mint:** `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`
- **Token-program scope:** SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`), and Token-2022 (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`) **only** if a cross-program zero-result check is re-executed under the same mint filter without a fixed 165-byte data-size filter.
  - **December 14, 2026 window boundary:** The scheduled enumeration is limited to the SPL Token Program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`). The conditional Token-2022 cross-program check is not included in this execution window and requires separate authorization if it is to be performed.
- **No other method, pool, mint, locker program, or endpoint** is added to `D-1-FISHIN-RO-001`.

---

## 3. Commitment, Response Structure, and Pagination Procedure

All requests must use **`finalized`** commitment and follow this exact sequence:

1. **Pre-enumeration anchor:** Call `getGenesisHash` (confirming `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) and initial `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `finalized` commitment, recording `initial_supply_raw`, `decimals`, `anchor_slot`, and UTC timestamp.
2. **Page-1 request & contextual response validation:** Issue page 1 of `getProgramAccountsV2` with `commitment: "finalized"`, `memcmp` filter on the LP mint at offset `0` (no fixed token-account data-size filter), a fixed deterministic page `limit`, `withContext: true`, and `minContextSlot: anchor_slot`.
   - **Contextual response format:** With `withContext: true`, the implementation must validate and record the contextual structure where the slot appears under `result.context` (specifically `result.context.slot`) and `accounts` and `paginationKey` appear under `result.value`. Missing, malformed, or out-of-range `result.context.slot` (`< anchor_slot`) fails closed.
   - **Response count metadata:** Capture `totalResults` if returned by Helius; record `count` **only** if actually present in the response. Do not assume either field is guaranteed.
3. **Sequential cursor traversal & termination rule:** Continue issuing `getProgramAccountsV2` with the exact unchanged filter parameters and the `paginationKey` returned in `result.value.paginationKey` from the immediately preceding page until **`paginationKey === null`**.
   - **Short pages are not completion:** A page returning fewer accounts than `limit` (`accounts.length < limit`) is **not** necessarily the final page and must **never** be treated as pagination completion while `paginationKey` is non-null.
   - **Empty-page anomaly:** An empty page (`accounts.length === 0`) returned with a non-null `paginationKey` must be treated as an **anomaly** requiring explicit fail-closed handling (record the exact page, cursor, and context slot and halt completeness claims rather than silently terminating).
   - Enforce an explicit, recorded safety page cap; hitting the cap before `paginationKey === null` fails closed as incomplete pagination.
4. **Account validation & valid token-account states:** Validate every returned account before aggregation:
   - Owning program equals the queried token program; decoded mint equals `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`; account data conforms to the valid SPL Token or Token-2022 layout (including Token-2022 extension validation per `GY-OPS-RB-05` R4 where applicable).
   - **Permitted states:** Both **`initialized`** and **`frozen`** token accounts with valid layouts and mint bindings are **valid and must be included** (do not exclude frozen LP balances). Record each account's exact state (`initialized` vs. `frozen`). Any `uninitialized` or malformed account fails closed.
   - Check for duplicate token-account pubkeys across pages.
5. **Post-enumeration supply re-read:** Immediately after pagination terminates (`paginationKey === null`), call `getTokenSupply` at `finalized` commitment with `minContextSlot: anchor_slot`, recording `final_supply_raw`, `final_slot`, and UTC timestamp.

---

## 4. Required Evidence & Completeness Recording

The frozen local evidence bundle must record (with zero endpoint URLs, API keys, or credentials):
- Exact request parameters (`commitment`, `filters`, `limit`, `withContext: true`, `minContextSlot`).
- Per-page pagination log: page index, input `paginationKey` (`null` on page 1), returned `result.value.paginationKey`, per-page returned account count, `totalResults` if returned, `count` only if actually present, `result.context.slot`, HTTP status, and UTC start/end timestamps.
- Total pages fetched, total unique token accounts enumerated (broken down by `initialized` vs. `frozen` state), duplicate-pubkey check result, any anomalies observed, and explicit termination proof (`paginationKey === null`).
- Raw/canonicalized account records, initial and post-enumeration `getTokenSupply` responses, and detached SHA-256 digests + bundle manifest for fresh-context independent review by **Gemini Agent** (`GY-D5-AGENT-REVIEW-001.md` rev 2, §5).

---

## 5. Supply Reconciliation, Consistency Ceiling, and Fail-Closed Rules

Reconcile strictly in **raw integer units** (reporting decimals-adjusted values separately):

`sum(unique enumerated LP-token account balances) == initial_supply_raw == final_supply_raw`

**Fail-closed stop rules (classify `BLOCKED`, never `VERIFIED`):**
- `getGenesisHash` mismatch or endpoint/cluster identity failure.
- Any HTTP error, RPC error, rate-limit (429), timeout, or malformed/missing `result.context` or `result.value` structure on any page.
- Incomplete or anomalous pagination: safety page cap reached before `paginationKey === null`, repeated/cyclic `paginationKey`, or an empty page (`accounts.length === 0`) with a non-null `paginationKey`.
- Any duplicate token-account pubkey across pages (fail closed rather than silently deduplicating ambiguous cross-page state).
- Any account failing program-owner, mint-binding, layout, extension, or valid-state (`initialized`/`frozen`) validation.
- Supply mismatch (`sum(enumerated) != initial_supply_raw`) or supply drift (`initial_supply_raw != final_supply_raw`), or any page `result.context.slot < anchor_slot`.

**Unambiguous consistency ceiling (mandatory):**
- Multi-page enumeration is **not** an atomic snapshot. Even if **all page context slots match** and `sum(enumerated) == initial_supply_raw == final_supply_raw`, equal initial and final supply does **not** prove an atomic snapshot or rule out transfers between accounts during pagination.
- Accordingly, multi-page enumeration can **never** exceed **`PARTIALLY VERIFIED`** (and must be classified **`BLOCKED`** on any failure or anomaly) — **never `VERIFIED`**.

---

## 6. Separation from Custody Verification & Production Producer Gap

- **Enumeration is not custody verification:** A complete LP-token account inventory does **not** establish beneficial ownership, identify every custodian or PDA authority, resolve UNCX locks (`GY-OPS-RB-05` R0–R8), or approve any sink exclusion under `gy.sink-ledger.v1` / `D-04-D`. All custody, locker, and exclusion assessments remain separate, unresolved checks.
- **Production producer gap preserved:** Successful Helius `getProgramAccountsV2` enumeration under this extension does **not** fix or modify the production Rust `grave-snapshotter` (`graveyield-protocol/snapshotter/src/rpc.rs`), which uses standard unpaginated `getProgramAccounts`. Any change to the production producer requires separate engineering review and owner authorization.

---

## 7. Explicit Non-Authorization Boundaries

This extension authorizes **only** the bounded future read-only Helius `getProgramAccountsV2` enumeration described above, strictly by designated operator **`sethoshi18`** from the **owner-controlled Termux workspace** during the approved one-hour window (**December 14, 2026, 08:00–09:00 UTC / 16:00–17:00 PHT**). No EXT-01 execution has yet occurred. It does **not** authorize:
- Independent Mainnet RPC initiation or dispatch by Gemini (Gemini may prepare and review commands and outputs only).
- Any expansion of `D-1-FISHIN-RO-001-EXT-01` or reinterpretation as blanket Category B-RO authorization.
- Any additional RPC method on Alchemy, any Alchemy enumeration, any provider change, or any RPC plan upgrade.
- Any transaction, signing, simulation, deployment, initialization, state change, or salvage action.
- Any credential access, display, modification, or logging.
- Any repository code/SDK/indexer/producer modification or external evidence-bundle/archive publication.
- Approval of any sink exclusion, certification of an empty `gy.sink-ledger.v1`, closure of `OD-3`, `OD-5` producer dispatch, `OD-6` publication, or `OD-7` / D5 acceptance.

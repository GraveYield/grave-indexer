# D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02 — Operator Procedure & Offline Validation Steps

- **Authorization Reference:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-02-2026-12-15.md`)
- **Authorization Status:** **`APPROVED BY OWNER (sethoshi18) — WINDOW RENEWED`**
- **Probe Execution Status (Preparation-Time Status):** **`PREPARED — NOT EXECUTED`** (preparation-time status before Probe 02 execution — must not be mistaken for the final Probe 02 outcome; prior `05:00–05:15 UTC` / `13:00–13:15 PHT` window expired without execution; one-shot guard not created; zero RPC calls initiated; no evidence record generated)
- **Documented Probe 02 Outcome:** **`SCHEMA_COMPATIBLE_OBSERVED`** (with limitations preserved: the sampled page returned zero accounts; account layout and 165-byte SPL Token account checks were not observed; pagination completeness and cursor stability were not tested; full enumeration, supply reconciliation, and EXT-01 readiness were not established)
- **Designated Operator:** `sethoshi18` (`owner-controlled Termux workspace`)
- **Renewed Approved Probe Window:** `2026-12-15 08:00–09:00 UTC` (`16:00–17:00 PHT` / `4:00–5:00 PM PHT`) — inclusive start `2026-12-15T08:00:00Z`, exclusive hard expiration `2026-12-15T09:00:00Z`
- **Offline Evidence Review:** Begins after probe requests stop (no later than `2026-12-15T09:00:00Z` / `17:00 PHT` / `5:00 PM PHT`)
- **EXT-01 Window Status (Separate Authorization):** Amendment 03's `06:00–07:00 UTC` (`14:00–15:00 PHT`) window preceded this probe and remains **`BLOCKED — NOT EXECUTED`**. The latest owner-approved schedule, **Amendment 04** (`D-1-FISHIN-RO-001-EXT-01-AMENDMENT-04`, `2026-12-15 10:00–11:00 UTC` / `18:00–19:00 PHT`, approved by `sethoshi18` on December 15, 2026), missed its `18:00 PHT` (`10:00 UTC`) start gate while PR #60 remained open and is **`BLOCKED — START GATE MISSED (NOT EXECUTED)`**; any future EXT-01 execution requires a new owner-approved window and matching validator alignment

> **Hard Execution Gate:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` is renewed by `sethoshi18` strictly for `[2026-12-15T08:00:00Z, 2026-12-15T09:00:00Z)` (`16:00–17:00 PHT` / `4:00–5:00 PM PHT`), and carried preparation-time status **`PREPARED — NOT EXECUTED`** prior to Probe 02 execution (do not mistake this pre-execution status for the documented Probe 02 outcome `SCHEMA_COMPATIBLE_OBSERVED`). Do **not** execute Phase 2 (live RPC requests) outside `[2026-12-15T08:00:00Z, 2026-12-15T09:00:00Z)` or without completing all Phase 1 local preflight checks; no later than `2026-12-15T09:00:00Z` (`17:00 PHT` / `5:00 PM PHT`), stop issuing probe requests and begin Phase 3 offline review. This procedure authorizes **zero** EXT-01 enumeration pages, **zero** retries, **zero** alternate providers or methods, and **zero** state-changing actions.

---

## Phase 1 — Pre-Window Local Preflight (Zero Network Calls)

Complete all checks in a single persistent Termux shell before the approved window opens:

1. **Repository & Amendment 04 Validator Pin Verification** (from `$HOME/grave-indexer` on clean `main`):
   ```bash
   git status --short
   test "$(git branch --show-current)" = "main"
   VALIDATOR_SHA="017f013b89905af153ed9213234d6777f0c2d586"
   git merge-base --is-ancestor "$VALIDATOR_SHA" HEAD
   git diff --quiet "$VALIDATOR_SHA" HEAD -- scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs
   sha256sum scripts/d1/ext01_offline_validator.mjs
   ```
   Confirm `git status --short` is empty, both git checks exit `0`, and the SHA-256 of `scripts/d1/ext01_offline_validator.mjs` equals `3409d73fdd7ae8252fad83491e89f028c506256e648a1085c600b9841eeeb122`.
2. **Fresh Isolated Evidence Directory (Outside Any Git Repo):**
   ```bash
   export PROBE_DIR="$HOME/ext01-evidence/D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02-$(date -u +%Y%m%dT%H%M%SZ)"
   mkdir -p "$PROBE_DIR"/{raw,logs,reports,hashes}
   ```
3. **Runtime & Filesystem Durability Capture (Resolving Dec 13 Preflight Gap):**
   ```bash
   {
     echo "utc_preflight=$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
     echo "node=$(node -v)"
     echo "sha256sum=$(sha256sum --version | head -n 1)"
     echo "repo_head=$(git rev-parse HEAD)"
     echo "repo_branch=$(git branch --show-current)"
     df -h "$HOME"
   } > "$PROBE_DIR/logs/env-versions.txt"
   test -s "$PROBE_DIR/logs/env-versions.txt" && echo "PREFLIGHT_ENV_OK"
   ```
4. **Non-Secret Helius Hostname Verification (Never Print URL, Key, or Query):**
   ```bash
   node -e '
   const raw = process.env.SNAPSHOTTER_RPC_URL || "";
   if (!raw) { console.error("SNAPSHOTTER_RPC_URL=UNSET"); process.exit(1); }
   const host = new URL(raw).hostname.toLowerCase();
   if (host !== "mainnet.helius-rpc.com") { console.error("PROVIDER_HOST_BLOCKED"); process.exit(1); }
   console.log(`SNAPSHOTTER_RPC_URL=SET endpoint_hostname=${host}`);
   '
   ```
5. **One-Shot Guard Pre-Check:**
   Confirm `$PROBE_DIR/logs/one-shot.guard` does **not** exist. Do not delete or reset an existing guard file; if one exists, stop (`BLOCKED`).

---

## Phase 2 — Authorized One-Shot Probe Sequence (Helius Only; Zero Retries)

Execute **only** inside the owner-approved window (`[approved_start_utc, approved_end_utc)`).

### Atomic One-Shot Guard Creation (Mandatory Before Request 1)

Before issuing Request 1, create `$PROBE_DIR/logs/one-shot.guard` atomically using `noclobber`; if the guard already exists or cannot be created, halt immediately (`BLOCKED`) with zero RPC calls:

```bash
( set -o noclobber; : > "$PROBE_DIR/logs/one-shot.guard" ) 2>/dev/null \
  || { echo "ONE_SHOT_GUARD_EXISTS_OR_CREATE_FAILED"; exit 1; }
```

The guard file must remain in place after any request attempt (whether Request 1, 2, or 3 succeeds or fails). It must **never** be removed, truncated, or reset to enable a retry.

After the guard is created, issue **at most three sequential read-only POST requests** to `SNAPSHOTTER_RPC_URL` (`mainnet.helius-rpc.com`), halting immediately on any failure:

### Evidence Record Envelope (Transport Metadata Separated from JSON-RPC Bodies)

Each of the three steps must be saved to its own JSON record file (`raw/00_genesis_hash.record.json`, `raw/01_initial_supply.record.json`, `raw/02_schema_probe_page_1.record.json`) with **transport metadata strictly separated from the JSON-RPC request and response bodies**:

```json
{
  "step": "02_schema_probe_page_1",
  "provider": "helius",
  "endpoint_secret_ref": "SNAPSHOTTER_RPC_URL",
  "endpoint_hostname": "mainnet.helius-rpc.com",
  "transport": {
    "http_status": 200,
    "request_timestamp_utc": "2026-12-15T08:00:05Z",
    "response_timestamp_utc": "2026-12-15T08:00:06Z"
  },
  "request_body": {
    "jsonrpc": "2.0",
    "id": 3,
    "method": "getProgramAccountsV2",
    "params": [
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
  },
  "response_body": {
    "jsonrpc": "2.0",
    "id": 3,
    "result": {
      "context": { "slot": 123456789 },
      "value": {
        "accounts": [],
        "paginationKey": null
      }
    }
  }
}
```

*(The entire sample above is **illustrative only** — including the timestamps, slot `123456789`, empty `accounts` array `[]`, and `null` `paginationKey`. None of those sample values are expected or required live values, and none may be hardcoded; capture and inspect the actual live response as received.)*

### Sequential Requests

1. **Request 1 — `getGenesisHash` (`raw/00_genesis_hash.record.json`):**
   - `request_body`: `{ "jsonrpc": "2.0", "id": 1, "method": "getGenesisHash", "params": [] }`
   - Verify `transport.http_status === 200`, `response_body.error === undefined`, and `response_body.result === "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"`. On any mismatch or error, halt (`BLOCKED`).
2. **Request 2 — `getTokenSupply` (`raw/01_initial_supply.record.json`):**
   - `request_body`: `{ "jsonrpc": "2.0", "id": 2, "method": "getTokenSupply", "params": ["CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB", { "commitment": "finalized" }] }`
   - Verify `transport.http_status === 200`, `response_body.error === undefined`, and integer `anchor_slot = response_body.result.context.slot`. On any error, halt (`BLOCKED`).
3. **Request 3 — Single `getProgramAccountsV2` (`raw/02_schema_probe_page_1.record.json`):**
   - Construct the exact two-element `params` array:
     - `params[0]`: `"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`
     - `params[1]`: `{ "commitment": "finalized", "encoding": "base64", "withContext": true, "minContextSlot": <anchor_slot>, "filters": [{ "memcmp": { "offset": 0, "bytes": "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB" } }], "limit": 1 }`
   - **Omit `paginationKey` entirely** from `params[1]` (never pass `null`, `""`, or a fabricated cursor).
   - Capture the response into `raw/02_schema_probe_page_1.record.json` and **stop immediately**. Do **not** retry, do **not** issue a second `getProgramAccountsV2` request, and do **not** call `getTokenSupply` again.

---

## Phase 3 — Offline Evidence Review, Validation, Redaction & Hashing (Post-`09:00 UTC` / `17:00 PHT`; Zero Network Calls)

### 3.1 Fail-Closed Redaction Scan
Run the exact Node redaction scanner from `docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.5 against `$PROBE_DIR` and confirm `REDACTION_CLEAN` (zero URLs, API keys, tokens, or credentials).

### 3.2 Offline Schema Inspector Paths & Rules
Evaluate the saved `.record.json` files offline using these exact paths (keeping transport metadata strictly separate from the JSON-RPC response body):

1. **Transport Metadata Checks (all 3 records):**
   - `record.transport.http_status === 200` (strict numeric `200`).
   - `record.transport.request_timestamp_utc` and `record.transport.response_timestamp_utc` are strict Gregorian UTC ISO-8601 (`...Z`), monotonic (`request <= response` and step `i` response `<=` step `i+1` request), and inside the owner-approved window `[approved_start_utc, approved_end_utc)`.
2. **Request Shape Checks (`raw/02_schema_probe_page_1.record.json`):**
   - `record.request_body.method === "getProgramAccountsV2"`.
   - `Array.isArray(record.request_body.params) && record.request_body.params.length === 2`.
   - `record.request_body.params[0] === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`.
   - `record.request_body.params[1].commitment === "finalized"`, `.encoding === "base64"`, `.withContext === true`, `.minContextSlot === anchor_slot`, `.limit === 1`.
   - `!Object.hasOwn(record.request_body.params[1], "paginationKey")` (initial cursor omitted).
3. **JSON-RPC Response Schema Checks (`raw/02_schema_probe_page_1.record.json`):**
   - `record.response_body.error === undefined`.
   - `Number.isSafeInteger(record.response_body.result.context.slot)` and `record.response_body.result.context.slot >= anchor_slot`.
   - `Array.isArray(record.response_body.result.value.accounts)` and `record.response_body.result.value.accounts.length <= 1`.
   - `Object.hasOwn(record.response_body.result.value, "paginationKey")` and (`typeof record.response_body.result.value.paginationKey === "string"` or `record.response_body.result.value.paginationKey === null`).
4. **Nested Account Entry Checks (for each `entry` in `record.response_body.result.value.accounts`):**
   - **If `accounts.length === 0`:** Record `account_layout_check` and `spl_token_165_byte_check` explicitly as **`NOT OBSERVED`** (never mark them passed).
   - **If `accounts.length === 1`:** Inspect nested paths:
     - `entry.pubkey` (valid 32-byte Base58 string)
     - `entry.account.lamports` (non-negative integer)
     - `entry.account.owner === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`
     - `entry.account.executable === false` (strict boolean `false`)
     - `entry.account.data` is `[base64String, "base64"]` decoding to exactly `165` bytes with decoded mint bytes matching `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`
     - `entry.account.rentEpoch` is present

Write the offline inspection output to `$PROBE_DIR/reports/probe-summary.json` with classification `SCHEMA_COMPATIBLE_OBSERVED`, `INCONCLUSIVE`, or `BLOCKED` (never `VERIFIED` or `EXT-01 READY`).

*(Note: Do **not** run `scripts/d1/ext01_offline_validator.mjs` as a pass/fail gate on probe evidence. The validator (`017f013b89905af153ed9213234d6777f0c2d586`) is aligned to Amendment 04's owner-approved EXT-01 window (`2026-12-15T10:00:00Z` inclusive to `2026-12-15T11:00:00Z` exclusive / 6:00–7:00 PM PHT; approved by `sethoshi18` on December 15, 2026 in the project conversation, recorded in `D-1-FISHIN-RO-001-EXT-01-amendment-04-2026-12-15.md`), and enforces `limit: 1000`, pagination cursor-chain validation (initial request cursor omitted or null; subsequent pages must use the exact preceding nonterminal cursor; terminal completion requires `paginationKey === null` with no trailing pages), and final-supply reconciliation. Amendment 04's `10:00–11:00 UTC` start gate was missed while PR #60 remained open, so EXT-01 remains `BLOCKED — NOT EXECUTED` for that window; a late PR merge does not authorize execution, and a separately approved future execution window and validator alignment are required.)*

### 3.3 Deterministic SHA-256 Manifest
Run the empty-dir-safe `SHA256SUMS` generator and `sha256sum -c hashes/SHA256SUMS` (`docs/ops/d1-fishin-ro-001/EXT-01-evidence-handling.md` §1.6) after writing `reports/probe-summary.json`.

### 3.4 Conditional Gate to Any Future EXT-01 Window
- Amendment 03's EXT-01 window (`2026-12-15 06:00–07:00 UTC` / `14:00–15:00 PHT`) preceded this renewed probe window (`08:00–09:00 UTC` / `16:00–17:00 PHT`) and remains **`BLOCKED — NOT EXECUTED`**. The subsequent latest owner-approved schedule, **Amendment 04** (`2026-12-15 10:00–11:00 UTC` / `18:00–19:00 PHT`, approved by `sethoshi18` on December 15, 2026), missed its `18:00 PHT` (`10:00 UTC`) start gate while PR #60 remained open and is likewise **`BLOCKED — START GATE MISSED (NOT EXECUTED)`** (a late PR merge does not retroactively authorize execution); any future EXT-01 execution requires a new owner-approved window and matching validator alignment.
- Any future EXT-01 execution requires both (a) completed Phase 3 offline probe review with all applicable acceptance conditions satisfied and (b) separate explicit owner authorization (schedule amendment and validator window alignment).
- If the probe is `INCONCLUSIVE`, `BLOCKED`, fails any check, or offline review is incomplete, **EXT-01 must remain on hold (`BLOCKED`)**.

---

## Expected Local Evidence Artifacts & Unresolved Prerequisites

### Expected Evidence Artifacts
- `logs/env-versions.txt`
- `logs/one-shot.guard`
- `raw/00_genesis_hash.record.json`
- `raw/01_initial_supply.record.json`
- `raw/02_schema_probe_page_1.record.json`
- `reports/probe-summary.json`
- `hashes/SHA256SUMS`

### Pre-Execution Status & Remaining Prerequisites
1. **Renewed Owner Authorization Complete (Preparation-Time Status):** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-02` is renewed by `sethoshi18` for `2026-12-15 08:00–09:00 UTC` (`16:00–17:00 PHT` / `4:00–5:00 PM PHT`); prior `05:00–05:15 UTC` (`13:00–13:15 PHT`) window expired without guard creation, RPC calls, or evidence records. Pre-execution probe status was **`PREPARED — NOT EXECUTED`** (a preparation-time status only; the documented Probe 02 outcome is **`SCHEMA_COMPATIBLE_OBSERVED`**, with zero accounts returned on the sampled page, account layout and 165-byte SPL Token checks not observed, pagination completeness and cursor stability not tested, and full enumeration, supply reconciliation, and EXT-01 readiness not established).
2. **Environment Inheritance Fix Verified Offline:** `PROBE_DIR` was exported (`export PROBE_DIR="..."`) and a subsequent Node check confirmed both `PROBE_DIR` and `SNAPSHOTTER_RPC_URL` (`mainnet.helius-rpc.com`) are visible to Node.
3. **Pre-Window Local Preflight Check:** Before `2026-12-15T08:00:00Z` (`16:00 PHT`), confirm clean `main`, exported `PROBE_DIR` and `SNAPSHOTTER_RPC_URL`, non-existent `logs/one-shot.guard`, and valid `logs/env-versions.txt` in the active Termux shell.

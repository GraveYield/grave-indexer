# D-1-FISHIN-RO-001-EXT-01 — Supplemental Schema Probe Pre-Execution Preparation & Operator Procedure

- **Record Type:** Local Operational Preparation & Readiness Note (Documentation-Only Draft PR)
- **Status:** `PREPARED — PROBE NOT EXECUTED` (not execution evidence; does not amend or expand any owner authorization)
- **Preparation Date:** `2026-12-12` (12 December 2026)
- **Governing Decision:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-2026-12-12.md`, merged via PR #44 at `deafeb2f67efece97b5042e2e660b153aa6d0bbd`)
- **Repository:** `GraveYield/grave-indexer`
- **Designated Operator:** `sethoshi18` (owner-controlled Termux workspace)

---

## 1. Authorization & Window Boundary Summary

| Field | Recorded Status |
| --- | --- |
| **Governing Decision ID** | `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01` (Parent: `D-1-FISHIN-RO-001`) |
| **Scope Approval** | **APPROVED** (2026-12-12) |
| **Supplemental Probe Window** | **APPROVED — December 13, 2026, `08:00–08:15 UTC` / `16:00–16:15 PHT`** (hard expiration `2026-12-13T08:15:00Z`) |
| **Execution Authorization** | **COMPLETE** for this specifically defined scope and window only |
| **Execution Status** | **NOT STARTED** (zero RPC calls have been initiated) |
| **Separate EXT-01 Enumeration Window** | **Unchanged — December 14, 2026, `08:00–09:00 UTC` / `16:00–17:00 PHT`** (separate authorization; not combined or extended) |

**Strict scope & interpretation limits:**
- Authorizes **up to three sequential read-only JSON-RPC requests**, subject to the fail-closed stop rule: (1) one `getGenesisHash`, (2) one initial `getTokenSupply` for `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `"finalized"` commitment, and (3) one `getProgramAccountsV2` page (`SPL Token` program `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`, LP mint `memcmp` at offset `0`, no `dataSize` filter, `commitment: "finalized"`, `encoding: "base64"`, `withContext: true`, `minContextSlot` from Step 2, `limit: 1`, **initial pagination cursor omitted**).
- **Helius only** via existing `SNAPSHOTTER_RPC_URL` (`https:` protocol, bare lowercase hostname `mainnet.helius-rpc.com`). Zero retries, zero `null` cursor fallback, zero alternate request shapes, zero second V2 page, zero final `getTokenSupply`, zero Alchemy, zero runtime/workflow changes, and zero external uploads.
- A successful one-page probe establishes **only** request acceptance and observed response structure. It **cannot** establish multi-page pagination correctness, cursor stability, enumeration completeness, absence of gaps or duplicates, atomic/consistent snapshot semantics, LP supply reconciliation, or full EXT-01 readiness. Neither CI success nor PR merge authorizes execution.

---

## 2. Hardening Incorporated Before Execution

This preparation procedure incorporates the following fail-closed controls:
1. **Explicit `export PROBE_DIR` in every phase:** Prevents shell prefix-expansion and unexported environment-variable failures.
2. **Local-only Node.js `AbortSignal.timeout()` runtime preflight:** Verifies `AbortSignal.timeout()` support locally before the window (and again at script startup), failing closed with zero network calls or credential exposure if unavailable.
3. **Fail-closed `https:` + bare hostname check + `redirect: "error"`:** Enforces `https:` protocol and `mainnet.helius-rpc.com`, and rejects HTTP redirects so `fetch()` cannot silently move to another host.
4. **Pre-dispatch window recheck + bounded request timeout:** Rechecks `[2026-12-13T08:00:00Z, 2026-12-13T08:15:00Z)` immediately before `fetch()` (after synchronous request-file write), records `dispatch_timestamp_utc`, validates `dispatch <= response < WINDOW_END`, and caps each request timeout via `AbortSignal.timeout()` so a stalled request cannot extend past `08:15:00Z`.
5. **Minimized redacted evidence & zero untrusted provider error text:** Never writes raw full RPC responses, holder pubkeys, base64 account blobs, or raw provider `error.message`/`error.data` strings to disk or stdout. Retains only structural observations and numeric JSON-RPC error codes with static local classifications.
6. **Symmetric cursor validation & strict recognizable-structure requirement:** Inspects and validates `paginationKey` at **both** `result.value.paginationKey` and `result.paginationKey` regardless of location (distinguishing absent vs. explicit `null` vs. non-empty string, rejecting unexpected types at either location, and rejecting conflicting cursor fields present at both locations). Also requires a recognized accounts-array location, recognizable context slot (`>= anchorSlot`; `< anchorSlot` fails `BLOCKED`; missing context fails `INCONCLUSIVE`), and valid account shape if an account is returned before classifying `REQUEST_ACCEPTED_STRUCTURE_OBSERVED`. Empty `{}` or unrecognized structures classify as `INCONCLUSIVE`.
7. **Single-subshell SHA-256 manifest generation & verification + preserved transport failures:** Executes manifest generation and verification inside one `set -euo pipefail` subshell from `$PROBE_DIR`, failing closed on missing or empty `raw/`/`logs/` directories or missing `probe_schema_v2.mjs`, records `script_sha256` in `logs/probe-summary.json`, and preserves `transport_error` classifications without overwriting them.

---

## 3. Phase 1 — Local-Only Preparation (Before `2026-12-13 16:00 PHT`, Zero Network Calls)

### 3.1 Export `PROBE_DIR` and create isolated evidence directories (outside any Git repo)

```bash
export PROBE_DIR="$HOME/ext01-evidence/2026-12-13-schema-probe"
mkdir -p "$PROBE_DIR"/{raw,logs,hashes}
```

### 3.2 Record local tool & repository versions (non-secret)

```bash
{
  echo "prep_utc=$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  echo "node=$(node -v)"
  echo "sha256sum=$(sha256sum --version | head -n 1)"
  echo "repo_head=$(git -C "$HOME/grave-indexer" rev-parse HEAD)"
  echo "repo_branch=$(git -C "$HOME/grave-indexer" branch --show-current)"
} > "$PROBE_DIR/logs/env-versions.txt"
cat "$PROBE_DIR/logs/env-versions.txt"
```

Confirm `repo_head` matches `deafeb2f67efece97b5042e2e660b153aa6d0bbd` (or a later owner-approved commit containing PR #44) and that any untracked local `.save` files remain untracked outside the evidence directory.

### 3.3 Runtime preflight: verify `AbortSignal.timeout()` support (zero network calls, zero credentials)

```bash
node -e '
if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
  console.error("RUNTIME_PREFLIGHT_BLOCKED: AbortSignal.timeout() is unavailable in this Node.js runtime. Resolve the Node.js runtime prerequisite before the December 13 execution window.");
  process.exit(1);
}
const sig = AbortSignal.timeout(1000);
if (!sig || typeof sig.aborted !== "boolean") {
  console.error("RUNTIME_PREFLIGHT_BLOCKED: AbortSignal.timeout() did not return a valid AbortSignal. Resolve the Node.js runtime prerequisite before the December 13 execution window.");
  process.exit(1);
}
console.log(`RUNTIME_PREFLIGHT_OK node=${process.version} abort_signal_timeout=supported`);
'
```

If this preflight fails, **stop** and upgrade/resolve the local Node.js runtime before the December 13 execution window. Do not introduce external dependencies or remove the bounded timeout.

### 3.4 Verify `SNAPSHOTTER_RPC_URL` uses `https:` and `mainnet.helius-rpc.com` (never printing URL/key)

```bash
node -e '
const raw = process.env.SNAPSHOTTER_RPC_URL || "";
if (!raw) { console.error("SNAPSHOTTER_RPC_URL=UNSET"); process.exit(1); }
let u;
try { u = new URL(raw); } catch { console.error("SNAPSHOTTER_RPC_URL=INVALID_URL"); process.exit(1); }
if (u.protocol !== "https:") { console.error("PROVIDER_PROTOCOL_BLOCKED"); process.exit(1); }
const host = u.hostname.toLowerCase();
if (host !== "mainnet.helius-rpc.com") { console.error("PROVIDER_HOST_BLOCKED"); process.exit(1); }
console.log(`SNAPSHOTTER_RPC_URL=SET protocol=${u.protocol} endpoint_hostname=${host}`);
'
```

### 3.5 Save the hardened, single-request-shape probe script (`$PROBE_DIR/probe_schema_v2.mjs`)

```bash
cat << 'EOF' > "$PROBE_DIR/probe_schema_v2.mjs"
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DECISION_ID = "D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01";
const OPERATOR = "sethoshi18";
const WINDOW_START_MS = Date.parse("2026-12-13T08:00:00Z");
const WINDOW_END_MS = Date.parse("2026-12-13T08:15:00Z");
const MAX_REQUEST_TIMEOUT_MS = 15_000;
const WINDOW_SAFETY_MARGIN_MS = 500;
const MIN_DISPATCH_BUDGET_MS = 1_000;

const REQUIRED_PROTOCOL = "https:";
const REQUIRED_HOST = "mainnet.helius-rpc.com";
const EXPECTED_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const FISHIN_LP_MINT = "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB";

if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
  console.error(
    "BLOCKED: AbortSignal.timeout() is unavailable in this Node.js runtime. Resolve the Node.js runtime prerequisite before the window."
  );
  process.exit(1);
}

const outDir = process.env.PROBE_DIR;
if (!outDir) {
  console.error("BLOCKED: PROBE_DIR is not set.");
  process.exit(1);
}
const rawDir = path.join(outDir, "raw");
const logsDir = path.join(outDir, "logs");

const scriptPath = fileURLToPath(import.meta.url);
const scriptSha256 = crypto.createHash("sha256").update(fs.readFileSync(scriptPath)).digest("hex");

function checkWindowMs(ms, label) {
  if (!Number.isFinite(ms) || ms < WINDOW_START_MS || ms >= WINDOW_END_MS) {
    return `UTC time ${new Date(ms).toISOString()} (${label}) is outside [2026-12-13T08:00:00Z, 2026-12-13T08:15:00Z)`;
  }
  return null;
}

function classifyRpcErrorCode(code) {
  if (!Number.isSafeInteger(code)) return "unknown_error_code";
  if (code === -32700) return "parse_error";
  if (code === -32600) return "invalid_request";
  if (code === -32601) return "method_not_found";
  if (code === -32602) return "invalid_params";
  if (code === -32603) return "internal_error";
  if (code === -32005 || code === 429) return "rate_limited";
  if (code <= -32000 && code >= -32099) return "server_error";
  return "other_rpc_error";
}

function sanitizeRpcError(errObj) {
  if (!errObj || typeof errObj !== "object") return null;
  const code = Number.isSafeInteger(errObj.code) ? errObj.code : null;
  return {
    present: true,
    code,
    classification: classifyRpcErrorCode(code),
  };
}

function classifyTransportError(err) {
  const name = typeof err?.name === "string" ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError") return "request_timeout";
  if (name === "TypeError") return "fetch_type_or_redirect_error";
  return "transport_error";
}

function inspectCursorField(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj) || !Object.prototype.hasOwnProperty.call(obj, "paginationKey")) {
    return { present: false, type: "absent", valid_type: true, string_length: null };
  }
  const v = obj.paginationKey;
  if (v === null) {
    return { present: true, type: "null", valid_type: true, string_length: null };
  }
  if (typeof v === "string") {
    if (v.length === 0) {
      return { present: true, type: "empty_string", valid_type: false, string_length: 0 };
    }
    return { present: true, type: "string", valid_type: true, string_length: v.length };
  }
  const observedType = Array.isArray(v) ? "array" : typeof v;
  return { present: true, type: observedType, valid_type: false, string_length: null };
}

function evaluateGpaV2Result(r, anchorSlot) {
  const structureIssues = [];
  let slotBelowAnchor = false;

  if (!r || typeof r !== "object" || Array.isArray(r)) {
    return { observed: null, structureIssues: ["non_object_result"], slotBelowAnchor: false };
  }

  const hasValAccts = Array.isArray(r.value?.accounts);
  const hasTopAccts = Array.isArray(r.accounts);
  const accountsLocation =
    hasValAccts && !hasTopAccts
      ? "result.value.accounts"
      : !hasValAccts && hasTopAccts
        ? "result.accounts"
        : hasValAccts && hasTopAccts
          ? "ambiguous_both"
          : "unrecognized";

  const activeAccts =
    accountsLocation === "result.value.accounts"
      ? r.value.accounts
      : accountsLocation === "result.accounts"
        ? r.accounts
        : null;

  // Symmetric cursor validation at BOTH observed locations
  const cursorAtVal = inspectCursorField(r.value);
  const cursorAtTop = inspectCursorField(r);
  const paginationKeyLocation =
    cursorAtVal.present && cursorAtTop.present
      ? "both_conflicting"
      : cursorAtVal.present
        ? "result.value.paginationKey"
        : cursorAtTop.present
          ? "result.paginationKey"
          : "absent";

  if (cursorAtVal.present && !cursorAtVal.valid_type) {
    structureIssues.push(`invalid_result_value_paginationKey_type=${cursorAtVal.type}`);
  }
  if (cursorAtTop.present && !cursorAtTop.valid_type) {
    structureIssues.push(`invalid_result_top_paginationKey_type=${cursorAtTop.type}`);
  }
  if (cursorAtVal.present && cursorAtTop.present) {
    structureIssues.push("conflicting_paginationKey_at_both_locations");
  }

  const topCtxSlot = Number.isSafeInteger(r.context?.slot) && r.context.slot > 0 ? r.context.slot : null;
  const valCtxSlot = Number.isSafeInteger(r.value?.context?.slot) && r.value.context.slot > 0 ? r.value.context.slot : null;
  const contextLocation =
    topCtxSlot !== null && valCtxSlot === null
      ? "result.context.slot"
      : topCtxSlot === null && valCtxSlot !== null
        ? "result.value.context.slot"
        : topCtxSlot !== null && valCtxSlot !== null
          ? "ambiguous_both"
          : "absent_or_invalid";
  const observedContextSlot =
    contextLocation === "result.context.slot"
      ? topCtxSlot
      : contextLocation === "result.value.context.slot"
        ? valCtxSlot
        : null;

  if (accountsLocation === "unrecognized" || accountsLocation === "ambiguous_both") {
    structureIssues.push(`accounts_location=${accountsLocation}`);
  }
  if (observedContextSlot === null) {
    structureIssues.push(`context_slot=${contextLocation}`);
  } else if (observedContextSlot < anchorSlot) {
    slotBelowAnchor = true;
  }

  let sampleShape = null;
  if (activeAccts && activeAccts.length > 0) {
    const sampleAcct = activeAccts[0];
    if (sampleAcct && typeof sampleAcct === "object") {
      const acct = sampleAcct.account;
      const dataField = acct?.data;
      const decoded =
        Array.isArray(dataField) && typeof dataField[0] === "string"
          ? Buffer.from(dataField[0], "base64")
          : null;
      const shapeRecognized =
        typeof sampleAcct.pubkey === "string" &&
        sampleAcct.pubkey.length > 0 &&
        Boolean(acct && typeof acct === "object") &&
        typeof acct.owner === "string" &&
        typeof acct.executable === "boolean" &&
        Array.isArray(dataField) &&
        dataField.length === 2 &&
        typeof dataField[0] === "string" &&
        dataField[1] === "base64";
      if (!shapeRecognized) {
        structureIssues.push("unrecognized_sample_account_shape");
      }
      sampleShape = {
        recognized: shapeRecognized,
        top_keys: Object.keys(sampleAcct),
        pubkey_present_nonempty_string: typeof sampleAcct.pubkey === "string" && sampleAcct.pubkey.length > 0,
        account_keys: acct && typeof acct === "object" ? Object.keys(acct) : null,
        owner: typeof acct?.owner === "string" ? acct.owner : null,
        executable_type: typeof acct?.executable,
        executable_value: typeof acct?.executable === "boolean" ? acct.executable : null,
        data_is_tuple: Array.isArray(dataField),
        data_encoding_tag: Array.isArray(dataField) ? dataField[1] : null,
        decoded_byte_length: decoded ? decoded.length : null,
        spl_state_byte: decoded && decoded.length >= 109 ? decoded[108] : null,
      };
    } else {
      structureIssues.push("non_object_sample_account");
    }
  }

  const observed = {
    result_top_level_keys: Object.keys(r),
    accounts_location: accountsLocation,
    accounts_returned_count: activeAccts ? activeAccts.length : null,
    context_location: contextLocation,
    observed_context_slot: observedContextSlot,
    context_slot_ge_anchor: observedContextSlot !== null ? observedContextSlot >= anchorSlot : null,
    result_value_keys: r.value && typeof r.value === "object" ? Object.keys(r.value) : null,
    paginationKey_location: paginationKeyLocation,
    paginationKey_at_result_value: cursorAtVal,
    paginationKey_at_result_top: cursorAtTop,
    totalResults_present:
      Object.prototype.hasOwnProperty.call(r, "totalResults") ||
      Boolean(r.value && Object.prototype.hasOwnProperty.call(r.value, "totalResults")),
    count_present:
      Object.prototype.hasOwnProperty.call(r, "count") ||
      Boolean(r.value && Object.prototype.hasOwnProperty.call(r.value, "count")),
    sample_account_shape: sampleShape,
    structure_issues: structureIssues,
  };

  return { observed, structureIssues, slotBelowAnchor };
}

const rpcUrl = process.env.SNAPSHOTTER_RPC_URL || "";
if (!rpcUrl) {
  console.error("BLOCKED: SNAPSHOTTER_RPC_URL is unset.");
  process.exit(1);
}
let parsedUrl;
try {
  parsedUrl = new URL(rpcUrl);
} catch {
  console.error("BLOCKED: SNAPSHOTTER_RPC_URL is not a valid URL.");
  process.exit(1);
}
if (parsedUrl.protocol !== REQUIRED_PROTOCOL) {
  console.error("BLOCKED: SNAPSHOTTER_RPC_URL must use https: protocol.");
  process.exit(1);
}
const host = parsedUrl.hostname.toLowerCase();
if (host !== REQUIRED_HOST) {
  console.error(`BLOCKED: Hostname mismatch (expected ${REQUIRED_HOST}).`);
  process.exit(1);
}

const summary = {
  decision_id: DECISION_ID,
  operator: OPERATOR,
  script_sha256: scriptSha256,
  provider: "helius",
  endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
  endpoint_protocol: parsedUrl.protocol,
  endpoint_hostname: host,
  window_utc: { start: "2026-12-13T08:00:00Z", end: "2026-12-13T08:15:00Z" },
  requests_executed: 0,
  steps: {},
  disposition: "NOT_STARTED",
  stop_reason: null,
  interpretation_limitation:
    "A successful one-page probe establishes only request acceptance and observed response structure. It does not establish pagination correctness, cursor stability, completeness, atomicity, supply reconciliation, or EXT-01 readiness.",
};

function writeJson(filePath, obj) {
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function finish(disposition, stopReason = null) {
  summary.disposition = disposition;
  summary.stop_reason = stopReason;
  writeJson(path.join(logsDir, "probe-summary.json"), summary);
  console.log(
    JSON.stringify(
      {
        disposition,
        script_sha256: scriptSha256,
        requests_executed: summary.requests_executed,
        stop_reason: stopReason,
      },
      null,
      2
    )
  );
  process.exit(disposition === "REQUEST_ACCEPTED_STRUCTURE_OBSERVED" ? 0 : 1);
}

let lastRespMs = null;

async function rpcCall(stepKey, filePrefix, payload) {
  const prepMs = Date.now();
  const prepWindowErr = checkWindowMs(prepMs, `${stepKey}.prepare`);
  if (prepWindowErr) finish("BLOCKED", prepWindowErr);
  if (lastRespMs !== null && prepMs < lastRespMs) {
    finish("BLOCKED", `${stepKey}: prepare timestamp precedes prior response timestamp`);
  }
  const prepUtc = new Date(prepMs).toISOString();

  writeJson(path.join(rawDir, `${filePrefix}.request.json`), {
    decision_id: DECISION_ID,
    script_sha256: scriptSha256,
    endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
    endpoint_protocol: parsedUrl.protocol,
    endpoint_hostname: host,
    prepared_timestamp_utc: prepUtc,
    body: payload,
  });

  // Recheck approved window immediately before network dispatch (after synchronous disk write)
  const dispatchMs = Date.now();
  const dispatchWindowErr = checkWindowMs(dispatchMs, `${stepKey}.dispatch`);
  if (dispatchWindowErr) finish("BLOCKED", dispatchWindowErr);
  if (dispatchMs < prepMs) {
    finish("BLOCKED", `${stepKey}: dispatch timestamp precedes prepare timestamp`);
  }
  const remainingMs = WINDOW_END_MS - dispatchMs - WINDOW_SAFETY_MARGIN_MS;
  if (remainingMs < MIN_DISPATCH_BUDGET_MS) {
    finish("BLOCKED", `${stepKey}: insufficient remaining window budget before 08:15:00Z`);
  }
  const timeoutMs = Math.min(MAX_REQUEST_TIMEOUT_MS, remainingMs);
  const dispatchUtc = new Date(dispatchMs).toISOString();

  summary.requests_executed += 1;
  let httpStatus = null;
  let parsed = null;
  let respMs = null;
  let respUtc = null;
  let transportError = null;

  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    httpStatus = res.status;
    const text = await res.text();
    respMs = Date.now();
    respUtc = new Date(respMs).toISOString();
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  } catch (err) {
    respMs = Date.now();
    respUtc = new Date(respMs).toISOString();
    transportError = classifyTransportError(err);
  }

  let timingError = null;
  if (respMs < dispatchMs) {
    timingError = `${stepKey}: response timestamp (${respUtc}) precedes dispatch timestamp (${dispatchUtc})`;
  } else {
    const respWindowErr = checkWindowMs(respMs, `${stepKey}.response`);
    if (respWindowErr) timingError = respWindowErr;
  }
  lastRespMs = respMs;

  return {
    ok: transportError === null,
    transportError,
    httpStatus,
    parsed,
    prepUtc,
    dispatchUtc,
    respUtc,
    timeoutMs,
    timingError,
  };
}

// --- STEP 1: getGenesisHash ---
const s1 = await rpcCall("step1_getGenesisHash", "01_genesis_hash", {
  jsonrpc: "2.0",
  id: 1,
  method: "getGenesisHash",
  params: [],
});
const s1RpcErr = sanitizeRpcError(s1.parsed?.error);
const s1Redacted = {
  prepared_timestamp_utc: s1.prepUtc,
  dispatch_timestamp_utc: s1.dispatchUtc,
  response_timestamp_utc: s1.respUtc,
  timeout_ms: s1.timeoutMs,
  http_status: s1.httpStatus,
  transport_error: s1.transportError,
  json_rpc_error: s1RpcErr,
  genesis_hash_observed: typeof s1.parsed?.result === "string" ? s1.parsed.result : null,
  genesis_matched: s1.parsed?.result === EXPECTED_GENESIS,
};
writeJson(path.join(rawDir, "01_genesis_hash.response.redacted.json"), s1Redacted);
summary.steps.step1_getGenesisHash = s1Redacted;

if (s1.timingError) finish("BLOCKED", s1.timingError);
if (!s1.ok) finish("BLOCKED", `step1_getGenesisHash transport failure (${s1.transportError})`);
if (s1.httpStatus !== 200 || !s1.parsed || s1RpcErr) {
  finish("BLOCKED", `step1_getGenesisHash failed (http=${s1.httpStatus}, rpc_error=${s1RpcErr?.classification ?? "none"})`);
}
if (!s1Redacted.genesis_matched) {
  finish("BLOCKED", "step1_getGenesisHash mismatch against expected Mainnet-Beta genesis hash");
}

// --- STEP 2: getTokenSupply (initial anchor slot + supply validation) ---
const s2 = await rpcCall("step2_getTokenSupply", "02_initial_supply", {
  jsonrpc: "2.0",
  id: 2,
  method: "getTokenSupply",
  params: [FISHIN_LP_MINT, { commitment: "finalized" }],
});
const s2RpcErr = sanitizeRpcError(s2.parsed?.error);
const anchorSlot = s2.parsed?.result?.context?.slot;
const amountRaw = s2.parsed?.result?.value?.amount;
const decimals = s2.parsed?.result?.value?.decimals;
const validSlot = Number.isSafeInteger(anchorSlot) && anchorSlot > 0;
const validAmount = typeof amountRaw === "string" && /^\d+$/.test(amountRaw);
const validDecimals = Number.isSafeInteger(decimals) && decimals >= 0 && decimals <= 255;

const s2Redacted = {
  prepared_timestamp_utc: s2.prepUtc,
  dispatch_timestamp_utc: s2.dispatchUtc,
  response_timestamp_utc: s2.respUtc,
  timeout_ms: s2.timeoutMs,
  http_status: s2.httpStatus,
  transport_error: s2.transportError,
  json_rpc_error: s2RpcErr,
  context_slot: validSlot ? anchorSlot : null,
  amount_raw: validAmount ? amountRaw : null,
  decimals: validDecimals ? decimals : null,
  valid_slot: validSlot,
  valid_amount: validAmount,
  valid_decimals: validDecimals,
};
writeJson(path.join(rawDir, "02_initial_supply.response.redacted.json"), s2Redacted);
summary.steps.step2_getTokenSupply = s2Redacted;

if (s2.timingError) finish("BLOCKED", s2.timingError);
if (!s2.ok) finish("BLOCKED", `step2_getTokenSupply transport failure (${s2.transportError})`);
if (s2.httpStatus !== 200 || !s2.parsed || s2RpcErr) {
  finish("BLOCKED", `step2_getTokenSupply failed (http=${s2.httpStatus}, rpc_error=${s2RpcErr?.classification ?? "none"})`);
}
if (!validSlot || !validAmount || !validDecimals) {
  finish(
    "BLOCKED",
    `step2_getTokenSupply invalid fields (slot=${validSlot}, amount=${validAmount}, decimals=${validDecimals})`
  );
}

// --- STEP 3: Single getProgramAccountsV2 page (paginationKey strictly OMITTED) ---
const s3 = await rpcCall("step3_getProgramAccountsV2", "03_gpa_v2_page1", {
  jsonrpc: "2.0",
  id: 3,
  method: "getProgramAccountsV2",
  params: [
    SPL_TOKEN_PROGRAM,
    {
      commitment: "finalized",
      encoding: "base64",
      withContext: true,
      minContextSlot: anchorSlot,
      filters: [{ memcmp: { offset: 0, bytes: FISHIN_LP_MINT } }],
      limit: 1,
    },
  ],
});
const s3RpcErr = sanitizeRpcError(s3.parsed?.error);
const { observed, structureIssues, slotBelowAnchor } = evaluateGpaV2Result(s3.parsed?.result, anchorSlot);

const s3Redacted = {
  prepared_timestamp_utc: s3.prepUtc,
  dispatch_timestamp_utc: s3.dispatchUtc,
  response_timestamp_utc: s3.respUtc,
  timeout_ms: s3.timeoutMs,
  http_status: s3.httpStatus,
  transport_error: s3.transportError,
  json_rpc_error: s3RpcErr,
  observed_structure: observed,
};
writeJson(path.join(rawDir, "03_gpa_v2_page1.response.redacted.json"), s3Redacted);
summary.steps.step3_getProgramAccountsV2 = s3Redacted;

if (s3.timingError) finish("BLOCKED", s3.timingError);
if (!s3.ok) finish("BLOCKED", `step3_getProgramAccountsV2 transport failure (${s3.transportError})`);
if (s3.httpStatus !== 200 || !s3.parsed) {
  finish("BLOCKED", `step3_getProgramAccountsV2 HTTP/parse failure (http=${s3.httpStatus})`);
}
if (s3RpcErr) {
  finish(
    "BLOCKED",
    `step3_getProgramAccountsV2 RPC error (code=${s3RpcErr.code}, classification=${s3RpcErr.classification})`
  );
}
if (slotBelowAnchor) {
  finish("BLOCKED", "step3_getProgramAccountsV2 observed context slot is below initial supply anchor slot");
}
if (!observed || structureIssues.length > 0) {
  finish(
    "INCONCLUSIVE",
    `step3_getProgramAccountsV2 unrecognized or incomplete structure (${structureIssues.join(", ") || "non_object_result"})`
  );
}

finish("REQUEST_ACCEPTED_STRUCTURE_OBSERVED", null);
EOF
```

### 3.6 Verify script syntax and record script SHA-256 locally (zero network calls)

```bash
node --check "$PROBE_DIR/probe_schema_v2.mjs" && echo "SYNTAX_OK"
sha256sum "$PROBE_DIR/probe_schema_v2.mjs" | tee "$PROBE_DIR/logs/script-sha256.txt"
```

---

## 4. Phase 2 — Window Execution (ONLY During `2026-12-13 16:00–16:15 PHT` / `08:00–08:15 UTC`)

```bash
export PROBE_DIR="$HOME/ext01-evidence/2026-12-13-schema-probe"
date -u +"%Y-%m-%dT%H:%M:%SZ"
node "$PROBE_DIR/probe_schema_v2.mjs"
```

- Run **once** inside `[2026-12-13T08:00:00Z, 2026-12-13T08:15:00Z)`.
- Stop immediately regardless of disposition (`REQUEST_ACCEPTED_STRUCTURE_OBSERVED`, `BLOCKED`, or `INCONCLUSIVE`).
- Do **not** retry, send `paginationKey: null`, request page 2, or call a final `getTokenSupply`.

---

## 5. Phase 3 — Post-Probe Recursive Redaction Scan & SHA-256 Capture (Local Only)

```bash
export PROBE_DIR="$HOME/ext01-evidence/2026-12-13-schema-probe"

# 1. Fail-closed recursive redaction scan (handles missing dirs & nested files)
node -e '
const fs = require("node:fs");
const path = require("node:path");
const root = process.env.PROBE_DIR;
if (!root || !fs.existsSync(root)) { console.error("REDACTION_FAIL: PROBE_DIR missing"); process.exit(1); }
const rawSecret = process.env.SNAPSHOTTER_RPC_URL || "";
const pats = [/https?:\/\//i, /api[-_]?key=/i, /Bearer\s+\S+/i, /github_pat_/i];
let scanned = 0;
let hits = 0;
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!entry.isFile()) continue;
    scanned++;
    const text = fs.readFileSync(full, "utf8");
    if ((rawSecret && text.includes(rawSecret)) || pats.some((p) => p.test(text))) {
      console.error("REDACTION_HIT:", path.relative(root, full));
      hits++;
    }
  }
}
walk(path.join(root, "raw"));
walk(path.join(root, "logs"));
if (scanned === 0) { console.error("REDACTION_FAIL: no evidence files found"); process.exit(1); }
if (hits > 0) process.exit(1);
console.log(`REDACTION_CLEAN files_scanned=${scanned}`);
'

# 2. Single-subshell SHA-256 manifest generation and verification (fails closed on missing/empty dirs)
(
  set -euo pipefail
  cd "$PROBE_DIR"
  test -f "probe_schema_v2.mjs" || { echo "HASH_FAIL: probe_schema_v2.mjs missing" >&2; exit 1; }
  test -d "raw" && test -d "logs" && test -d "hashes" || { echo "HASH_FAIL: required evidence directories missing" >&2; exit 1; }
  EVIDENCE_FILES="$(find raw logs -type f | sort)"
  test -n "$EVIDENCE_FILES" || { echo "HASH_FAIL: no evidence files under raw/ or logs/" >&2; exit 1; }
  {
    printf '%s\n' "probe_schema_v2.mjs"
    printf '%s\n' "$EVIDENCE_FILES"
  } | while IFS= read -r f; do
    sha256sum -- "$f"
  done > hashes/SHA256SUMS
  sha256sum -c hashes/SHA256SUMS
)
```

---

## 6. Post-Probe Review Boundary

After Phase 3 reports `REDACTION_CLEAN` and `SHA256SUMS` verifies cleanly, review `logs/probe-summary.json` offline to compare the observed `getProgramAccountsV2` envelope (`accounts_location`, `context_location`, `observed_context_slot`, `paginationKey_location`, `paginationKey_at_result_value`, `paginationKey_at_result_top`, `sample_account_shape`) against `scripts/d1/ext01_offline_validator.mjs` and `EXT-01-operator-runbook.md` before deciding whether the separate December 14 EXT-01 window requires any pre-window adjustment.

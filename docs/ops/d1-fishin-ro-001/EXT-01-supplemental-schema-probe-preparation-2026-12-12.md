# D-1-FISHIN-RO-001-EXT-01 — Supplemental Schema Probe Pre-Execution Preparation & Operator Procedure

- **Record Type:** Local Operational Preparation & Readiness Note (Documentation-Only Draft PR)
- **Status:** `PREPARED — PROBE NOT EXECUTED` (not execution evidence; this PR does not authorize execution and does not amend or expand any owner authorization)
- **Preparation Date:** `2026-12-12` (12 December 2026)
- **Governing Decision:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-2026-12-12.md`, merged via PR #44 at `deafeb2f67efece97b5042e2e660b153aa6d0bbd`)
- **Pinned Offline Validator Revision:** `6c71621e3423293c2d2ff8c271aa42477e595a94` (`scripts/d1/ext01_offline_validator.mjs`, SHA-256 `5c42e43e826a352a417e1f36ffd3571d89a2075f4ed9a80e69798333de25339c`)
- **Repository:** `GraveYield/grave-indexer`
- **Designated Operator (operator-asserted metadata):** `sethoshi18` (owner-controlled Termux workspace; hardcoded operator labels in local files are operator-asserted metadata, not cryptographic proof of operator identity)

---

## 1. Authorization Boundary, Terminal States & Interpretation Limits

| Field | Recorded Status |
| --- | --- |
| **Governing Decision ID** | `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01` (Parent: `D-1-FISHIN-RO-001`) |
| **Scope Approval** | **APPROVED** (2026-12-12) |
| **Supplemental Probe Window** | **APPROVED — December 13, 2026, `08:00–08:15 UTC` / `16:00–16:15 PHT`** (inclusive start `2026-12-13T08:00:00Z`, hard exclusive expiration `2026-12-13T08:15:00Z`) |
| **Execution Authorization** | **COMPLETE** for this specifically defined scope and window only (this PR does not itself authorize execution) |
| **Execution Status** | **NOT STARTED** (zero RPC calls have been initiated) |
| **Separate EXT-01 Enumeration Window** | **Unchanged — December 14, 2026, `08:00–09:00 UTC` / `16:00–17:00 PHT`** (separate authorization; never combined or extended) |

### Strict Request Scope
- Authorizes **up to three sequential read-only JSON-RPC requests**, subject to the fail-closed stop rule:
  1. One `getGenesisHash` (`id: 1`) matching `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`.
  2. One initial `getTokenSupply` (`id: 2`) for FISHIN LP mint `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB` at `"finalized"` commitment. Its returned `result.context.slot` supplies `minContextSlot` for Request 3.
  3. Exactly one `getProgramAccountsV2` page (`id: 3`) targeting SPL Token program `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`, `commitment: "finalized"`, `encoding: "base64"`, `withContext: true`, `minContextSlot` from Request 2, `filters: [{ memcmp: { offset: 0, bytes: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB" } }]`, no `dataSize` filter, `limit: 1`, and **initial pagination cursor omitted** (never explicit `null`).
- **Helius only** via `SNAPSHOTTER_RPC_URL` (`https:`, exact bare lowercase hostname `mainnet.helius-rpc.com`). Zero retries, zero alternate request shapes, zero second V2 request, zero final `getTokenSupply`, zero Alchemy, zero standard `getProgramAccounts`, zero runtime/validator/workflow changes, and zero external uploads.

### Request Lifecycle Distinction
Every step records distinct lifecycle states so a prepared request artifact is never mistaken for a dispatched request or a received response:
- **Prepared (`raw/<prefix>.prepared.json`):** Canonical sanitized request metadata persisted before the pre-dispatch window recheck. Does **not** prove the request was sent.
- **Dispatch Intent Recorded (`raw/<prefix>.dispatch-intent.json`):** Durable atomic intent written immediately before `fetch()` with authorization ID, sequence, JSON-RPC ID, method, sanitized canonical request metadata, and UTC dispatch-intent timestamp. If this write fails, `fetch()` is not called.
- **Response Received (`raw/<prefix>.response.redacted.json`):** Durable atomic redacted response evidence written only after `fetch()` settles (or records a transport/timeout/size failure).
- **Operation Outcome:** `OK`, `FAILED`, or `UNCERTAIN_INTERRUPTED`.

### Terminal Dispositions
- **`COMPLETED`:** All three requests executed in exact sequence (`1 → 2 → 3`) within `[2026-12-13T08:00:00Z, 2026-12-13T08:15:00Z)` with valid JSON-RPC 2.0 envelopes, verified genesis hash, valid initial supply anchor, recognizable `getProgramAccountsV2` structure (`result.value.accounts` array with cardinality `0` or `1`, valid context slot `>= anchorSlot`, valid symmetric cursor), and — if one account was returned — strict 165-byte SPL Token layout and FISHIN LP mint validation passed. If zero accounts are returned, `sample_account_observed` is `false` and `sample_account_layout_compatibility` is `"NOT_OBSERVED_ZERO_ACCOUNTS"` (an empty sample result, **not** proof of account layout compatibility).
- **`BLOCKED`:** Fail-closed stop triggered by preflight failure, existing one-shot guard, non-empty/stale evidence directory, endpoint validation failure, clock/window violation, transport/timeout/redirect/oversized-body/HTTP error, valid JSON-RPC error response, genesis mismatch, invalid initial supply fields, `observed_context_slot < anchorSlot`, or failure to atomically persist dispatch intent or response evidence.
- **`INCONCLUSIVE`:** HTTP 200 JSON body received within the window, but JSON-RPC 2.0 envelope or error object is malformed, `getProgramAccountsV2` structure is missing/unrecognized, `result.value.accounts` is missing or has cardinality `> 1`, dual-location `paginationKey` is present, cursor type is invalid, or a returned sample account fails strict 165-byte SPL Token / owner / `executable === false` / canonical Base64 / FISHIN LP mint validation.
- **`INTERRUPTED`:** Durable one-shot guard or dispatch intent was recorded, and execution terminated or was interrupted before a corresponding response artifact and finalized terminal summary were persisted. Treated as uncertain/blocked requiring explicit owner review; never automatically retried or classified as `COMPLETED`.

### Interpretation Limitation
A `COMPLETED` one-page schema probe establishes **only** the narrow response-shape facts actually observed on that single page. It **cannot** establish multi-page pagination correctness, cursor stability, enumeration completeness, absence of gaps or duplicates, atomic/consistent snapshot semantics, LP supply reconciliation, or full EXT-01 readiness. Neither CI success nor PR merge authorizes execution.

---

## 2. Hardening Controls Summary

1. **Durable one-shot execution guard:** Atomically created via `fs.openSync(guardPath, "wx", 0o600)` + `fsyncSync` outside the repository before any network-capable operation, bound to `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01` and exact scope with immutable `state: "STARTED"`. Any prior, partial, failed, or interrupted run leaves the guard on disk and blocks re-execution until a separate explicit owner decision authorizes removal. No retry, reset, or `--force` flag exists.
2. **Durable dispatch-intent & interruption evidence:** Atomically persists `raw/<prefix>.dispatch-intent.json` immediately before `fetch()` and `raw/<prefix>.response.redacted.json` on settlement. Failure to write dispatch intent halts before `fetch()`; interruption after dispatch intent leaves an unmatched intent file that Phase 3 reconciliation classifies as `INTERRUPTED`/blocked.
3. **Strict 165-byte SPL Token sample account validation:** For a returned sample account, requires `account.owner === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"`, `account.executable === false`, exact 2-element `[base64String, "base64"]` tuple, non-empty canonical Base64 decoding to exactly `165` bytes, decoded mint `=== "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, valid 32-byte Base58 `pubkey`, and SPL account state `1` (`initialized`) or `2` (`frozen`). Never records or outputs holder pubkeys, token owner pubkeys, token balances, or raw Base64 data.
4. **Mandatory `logs/probe-summary.json` & artifact reconciliation:** Phase 3 requires `logs/probe-summary.json`, validates its schema and terminal disposition, verifies request count and sequence, reconciles every operation against on-disk dispatch-intent and response artifacts, rejects any `COMPLETED` summary with unmatched intents or missing responses, and includes `logs/probe-summary.json` in `hashes/SHA256SUMS`.
5. **Fresh unique authorization-bound evidence directory:** Initializes a new unique run directory (`$HOME/ext01-evidence/D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01-<UTC>`) using atomic `mkdir` (never silent `mkdir -p` over an existing directory), fails closed if any stale files or unexpected subdirectories exist, and never deletes prior attempts.
6. **Fail-closed redaction scanner:** Requires `raw/` and `logs/` to exist as non-symlink directories, each containing at least one regular file; fails on missing directories, symlinks, unreadable files, traversal errors, or zero-file directories; requires exact `SNAPSHOTTER_RPC_URL` secret-value scanning in memory (refusing to emit `REDACTION_CLEAN` if the secret is unavailable to scan against); and never prints credentials or URLs.
7. **Strict shell error propagation:** All shell phases run under `set -euo pipefail` so any preflight, redaction, or reconciliation failure halts immediately and prevents manifest generation.
8. **Hardened endpoint validation:** Enforces `https:`, exact bare lowercase hostname `mainnet.helius-rpc.com`, absent or `"443"` port only, empty username/password, empty fragment, path `"/"` only, strict query parameter allowlist (`api-key` non-empty if present, no unexpected keys), and `redirect: "error"`.
9. **Bounded streaming response-body ceiling:** Enforces a conservative `262,144`-byte (`256 KiB`) ceiling incrementally while reading `res.body.getReader()` (and pre-checking `content-length`), cancelling the stream and aborting the request immediately if exceeded without logging raw body content.
10. **Full JSON-RPC 2.0 envelope & error object validation:** Enforces plain non-array JSON object, `jsonrpc === "2.0"`, exact matching `id` (`1`, `2`, `3`), mutually exclusive `result` vs. `error`, and when `error` is present, a non-array object with finite numeric `code` and non-empty string `message` (sanitized before recording; never logging raw provider error strings).
11. **Strict `limit: 1` cardinality & `result.value.accounts` requirement:** Requires `result.value.accounts` to be an array; fails closed (`INCONCLUSIVE`) if `accounts.length > 1`; represents `accounts.length === 0` explicitly as an empty sample result without claiming layout compatibility.
12. **Symmetric `paginationKey` validation:** Inspects both `result.value.paginationKey` and `result.paginationKey`, distinguishing absent vs. explicit `null` vs. non-empty string, rejecting empty strings or unexpected types at either location, and unconditionally rejecting dual-location presence (whether values match or differ) as `INCONCLUSIVE`.
13. **Clock, runtime & repository preflight:** Requires zero-network operator UTC clock check (noting local device clock is not a trusted timestamp authority), Node.js API verification (`fetch`, `AbortController`, `AbortSignal.timeout()`, `ReadableStream`, atomic fs primitives, `sha256sum`), and pinned repository/validator hash checks.
14. **Strict environment & metadata capture:** Runs under `set -euo pipefail`, validates Git identity and pinned validator SHA-256 (`5c42e43e826a352a417e1f36ffd3571d89a2075f4ed9a80e69798333de25339c`), exposes zero secrets, and labels hardcoded operator identity as operator-asserted metadata.
15. **Atomic non-overwriting evidence writes:** Writes JSON artifacts via exclusive temporary file (`"wx"`, `0o600`), `fsyncSync`, `closeSync`, and atomic rename after non-existence check so partial writes never appear as complete artifacts and existing artifacts are never overwritten.

---

## 3. Phase 1 — Local-Only Preparation & Preflight (Before `2026-12-13 16:00 PHT`, Zero Network Calls)

### 3.1 Operator UTC Clock Check (Manual Verification Required)
Before proceeding, verify on the Termux device:
1. Android/Termux **Automatic date & time** (network time synchronization) is enabled, or the device UTC clock has been independently cross-checked against a reference UTC source.
2. Run `date -u +"%Y-%m-%dT%H:%M:%SZ"` and confirm UTC time is accurate and prior to `2026-12-13T08:00:00Z`.
3. **Limitation:** The local device clock is an operational control only, **not** a trusted timestamp authority.

### 3.2 Initialize Fresh Authorization-Bound Evidence Directory & Inspect Guard State (Zero Network Calls)

```bash
set -euo pipefail

export PROBE_DECISION_ID="D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01"
export PROBE_EVIDENCE_ROOT="$HOME/ext01-evidence"
export PROBE_GUARD_FILE="$PROBE_EVIDENCE_ROOT/.guard-${PROBE_DECISION_ID}.json"
export PROBE_RUN_ID="${PROBE_DECISION_ID}-$(date -u +%Y%m%dT%H%M%SZ)"
export PROBE_DIR="$PROBE_EVIDENCE_ROOT/$PROBE_RUN_ID"

mkdir -p "$PROBE_EVIDENCE_ROOT"

# Read-only inspection of one-shot guard (fails closed if a previous attempt already acquired it)
if [ -e "$PROBE_GUARD_FILE" ]; then
  echo "BLOCKED: One-shot guard already exists at $PROBE_GUARD_FILE" >&2
  echo "Inspect read-only with: cat \"$PROBE_GUARD_FILE\"" >&2
  echo "Do NOT delete or reset without a separate explicit owner decision." >&2
  exit 1
fi

# Atomic directory creation (fails if PROBE_DIR already exists — never reuses stale artifacts)
mkdir "$PROBE_DIR"
mkdir "$PROBE_DIR/raw" "$PROBE_DIR/logs" "$PROBE_DIR/hashes"
chmod 700 "$PROBE_DIR" "$PROBE_DIR/raw" "$PROBE_DIR/logs" "$PROBE_DIR/hashes"

echo "FRESH_PROBE_DIR_READY=$PROBE_DIR"
```

**Preserving prior partial attempts & inspecting the guard:**
- To inspect the one-shot guard without modifying it, run `cat "$PROBE_GUARD_FILE"` (read-only).
- Never delete, rename, or clean an earlier `$PROBE_DIR` automatically. Leave any earlier partial run directory intact under `$HOME/ext01-evidence/` for owner inspection.
- Removing or resetting `$PROBE_GUARD_FILE` after any started, failed, or interrupted run requires a **separate explicit owner decision**.

### 3.3 Strict Runtime, Repository & Validator Preflight Capture (Zero Network Calls)

```bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-$HOME/grave-indexer}"
EXPECTED_VALIDATOR_COMMIT="6c71621e3423293c2d2ff8c271aa42477e595a94"
EXPECTED_PR44_COMMIT="deafeb2f67efece97b5042e2e660b153aa6d0bbd"
EXPECTED_VALIDATOR_SHA256="5c42e43e826a352a417e1f36ffd3571d89a2075f4ed9a80e69798333de25339c"

# 1. Verify Node.js runtime APIs locally (zero network, zero credentials)
node -e '
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const reqs = [
  ["fetch", typeof globalThis.fetch === "function"],
  ["AbortController", typeof globalThis.AbortController === "function"],
  ["AbortSignal.timeout", typeof globalThis.AbortSignal !== "undefined" && typeof globalThis.AbortSignal.timeout === "function"],
  ["ReadableStream", typeof globalThis.ReadableStream === "function"],
  ["Response", typeof globalThis.Response === "function"],
];
for (const [name, ok] of reqs) {
  if (!ok) {
    console.error(`RUNTIME_PREFLIGHT_BLOCKED: required API missing: ${name}`);
    process.exit(1);
  }
}
const sig = AbortSignal.timeout(1000);
if (!sig || typeof sig.aborted !== "boolean") {
  console.error("RUNTIME_PREFLIGHT_BLOCKED: AbortSignal.timeout() did not return a valid AbortSignal");
  process.exit(1);
}
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ext01-fs-preflight-"));
try {
  const tmpFile = path.join(tmpDir, "atomic.tmp");
  const finalFile = path.join(tmpDir, "atomic.json");
  const fd = fs.openSync(tmpFile, "wx", 0o600);
  fs.writeFileSync(fd, "{\"ok\":true}\n", "utf8");
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  fs.renameSync(tmpFile, finalFile);
  const res = new Response("ok");
  if (!res.body || typeof res.body.getReader !== "function") {
    throw new Error("Response.body.getReader unavailable");
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
console.log(`RUNTIME_PREFLIGHT_OK node=${process.version}`);
'

# 2. Verify sha256sum and Git repository identity / pinned commits / validator hash
SHA_VER="$(sha256sum --version | head -n 1)"
git -C "$REPO_DIR" rev-parse --is-inside-work-tree >/dev/null
ORIGIN_URL="$(git -C "$REPO_DIR" remote get-url origin)"
case "$ORIGIN_URL" in
  *GraveYield/grave-indexer* ) ;;
  * ) echo "REPO_IDENTITY_BLOCKED: unexpected origin remote" >&2; exit 1 ;;
esac

REPO_HEAD="$(git -C "$REPO_DIR" rev-parse HEAD)"
REPO_BRANCH="$(git -C "$REPO_DIR" branch --show-current)"
git -C "$REPO_DIR" merge-base --is-ancestor "$EXPECTED_VALIDATOR_COMMIT" HEAD
git -C "$REPO_DIR" merge-base --is-ancestor "$EXPECTED_PR44_COMMIT" HEAD
git -C "$REPO_DIR" diff --quiet "$EXPECTED_VALIDATOR_COMMIT" HEAD -- \
  scripts/d1/ext01_offline_validator.mjs scripts/d1/ext01_offline_validator.test.mjs

ACTUAL_VALIDATOR_SHA256="$(sha256sum "$REPO_DIR/scripts/d1/ext01_offline_validator.mjs" | awk '{print $1}')"
if [ "$ACTUAL_VALIDATOR_SHA256" != "$EXPECTED_VALIDATOR_SHA256" ]; then
  echo "VALIDATOR_HASH_MISMATCH: expected $EXPECTED_VALIDATOR_SHA256 got $ACTUAL_VALIDATOR_SHA256" >&2
  exit 1
fi

# 3. Record non-secret environment metadata atomically
ENV_TMP="$PROBE_DIR/logs/.env-versions.txt.tmp.$$"
{
  echo "prep_utc=$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  echo "clock_authority=local_device_clock_untrusted_timestamp_authority"
  echo "operator_asserted_identity=sethoshi18"
  echo "decision_id=$PROBE_DECISION_ID"
  echo "node=$(node -v)"
  echo "sha256sum=$SHA_VER"
  echo "repo_head=$REPO_HEAD"
  echo "repo_branch=$REPO_BRANCH"
  echo "pinned_validator_commit=$EXPECTED_VALIDATOR_COMMIT"
  echo "validator_sha256=$ACTUAL_VALIDATOR_SHA256"
} > "$ENV_TMP"
mv -n "$ENV_TMP" "$PROBE_DIR/logs/env-versions.txt"
test -f "$PROBE_DIR/logs/env-versions.txt" && test ! -e "$ENV_TMP"
cat "$PROBE_DIR/logs/env-versions.txt"
```

### 3.4 Save the Hardened Probe Script (`$PROBE_DIR/probe_schema_v2.mjs`)

```bash
set -euo pipefail

test ! -e "$PROBE_DIR/probe_schema_v2.mjs" || { echo "BLOCKED: probe_schema_v2.mjs already exists" >&2; exit 1; }

cat << 'EOF' > "$PROBE_DIR/probe_schema_v2.mjs"
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PROBE_CONSTANTS = Object.freeze({
  DECISION_ID: "D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01",
  SCOPE_BINDING: "helius:mainnet-beta:finalized:getGenesisHash+getTokenSupply+getProgramAccountsV2(limit=1,cursor=omitted)",
  OPERATOR_ASSERTED_IDENTITY: "sethoshi18",
  WINDOW_START_UTC: "2026-12-13T08:00:00Z",
  WINDOW_END_UTC: "2026-12-13T08:15:00Z",
  WINDOW_START_MS: Date.parse("2026-12-13T08:00:00Z"),
  WINDOW_END_MS: Date.parse("2026-12-13T08:15:00Z"),
  MAX_REQUEST_TIMEOUT_MS: 15_000,
  WINDOW_SAFETY_MARGIN_MS: 500,
  MIN_DISPATCH_BUDGET_MS: 1_000,
  MAX_RESPONSE_BYTES: 262_144, // 256 KiB conservative ceiling for single-account probe
  REQUIRED_PROTOCOL: "https:",
  REQUIRED_HOST: "mainnet.helius-rpc.com",
  ALLOWED_PORTS: Object.freeze(["", "443"]),
  EXPECTED_GENESIS: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  SPL_TOKEN_PROGRAM: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  FISHIN_LP_MINT: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB",
  SPL_TOKEN_ACCOUNT_SIZE: 165,
});

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map([...BASE58_ALPHABET].map((ch, idx) => [ch, idx]));

export function decodeBase58(str) {
  if (typeof str !== "string" || str.length === 0) return null;
  const bytes = [0];
  for (const ch of str) {
    const val = BASE58_MAP.get(ch);
    if (val === undefined) return null;
    let carry = val;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  for (const ch of str) {
    if (ch === "1") leadingZeros++;
    else break;
  }
  if (str.length === leadingZeros) return new Uint8Array(leadingZeros);
  const out = new Uint8Array(leadingZeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[leadingZeros + i] = bytes[bytes.length - 1 - i];
  }
  return out;
}

export function encodeBase58(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected Uint8Array");
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits = [0];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "1".repeat(zeros);
  if (zeros < bytes.length) {
    for (let i = digits.length - 1; i >= 0; i--) {
      out += BASE58_ALPHABET[digits[i]];
    }
  }
  return out;
}

export function isValidPubkey(str) {
  const decoded = decodeBase58(str);
  return decoded !== null && decoded.length === 32;
}

export function validateEndpointUrl(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.length === 0) {
    return { ok: false, reason: "endpoint_unset" };
  }
  if (/[\r\n\t\s]/.test(rawUrl)) {
    return { ok: false, reason: "endpoint_contains_whitespace" };
  }
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "endpoint_invalid_url" };
  }
  if (u.protocol !== PROBE_CONSTANTS.REQUIRED_PROTOCOL) {
    return { ok: false, reason: "endpoint_invalid_protocol" };
  }
  if (u.username !== "" || u.password !== "") {
    return { ok: false, reason: "endpoint_userinfo_prohibited" };
  }
  if (u.hash !== "") {
    return { ok: false, reason: "endpoint_fragment_prohibited" };
  }
  const host = u.hostname.toLowerCase();
  if (host !== PROBE_CONSTANTS.REQUIRED_HOST) {
    return { ok: false, reason: "endpoint_hostname_mismatch" };
  }
  if (!PROBE_CONSTANTS.ALLOWED_PORTS.includes(u.port)) {
    return { ok: false, reason: "endpoint_nonstandard_port" };
  }
  if (u.pathname !== "/") {
    return { ok: false, reason: "endpoint_unexpected_path" };
  }
  const queryEntries = [...u.searchParams.entries()];
  const seenKeys = new Set();
  for (const [k, v] of queryEntries) {
    if (k !== "api-key") {
      return { ok: false, reason: "endpoint_unexpected_query_param" };
    }
    if (seenKeys.has(k) || v.length === 0) {
      return { ok: false, reason: "endpoint_invalid_api_key_param" };
    }
    seenKeys.add(k);
  }
  return {
    ok: true,
    protocol: u.protocol,
    hostname: host,
    port_normalized: "443",
    pathname: u.pathname,
    query_param_keys: [...seenKeys],
  };
}

export function writeJsonAtomicExclusive(filePath, obj) {
  if (fs.existsSync(filePath)) {
    const err = new Error(`Refusing to overwrite existing evidence artifact: ${path.basename(filePath)}`);
    err.code = "EEXIST";
    throw err;
  }
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tmpPath = path.join(dir, `.${base}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`);
  const payload = JSON.stringify(obj, null, 2) + "\n";
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, "wx", 0o600);
    fs.writeFileSync(fd, payload, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    if (fs.existsSync(filePath)) {
      const err = new Error(`Target artifact appeared concurrently: ${base}`);
      err.code = "EEXIST";
      throw err;
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

export function acquireOneShotGuard(guardPath, meta) {
  let fd = null;
  try {
    // Kernel-atomic exclusive create: fails with EEXIST if any prior, partial, or interrupted run created the guard.
    fd = fs.openSync(guardPath, "wx", 0o600);
    const record = {
      state: "STARTED",
      decision_id: PROBE_CONSTANTS.DECISION_ID,
      scope_binding: PROBE_CONSTANTS.SCOPE_BINDING,
      operator_asserted_identity: PROBE_CONSTANTS.OPERATOR_ASSERTED_IDENTITY,
      started_timestamp_utc: meta.startedUtc,
      run_dir_name: meta.runDirName,
      script_sha256: meta.scriptSha256,
      reset_policy: "Removal or reset requires a separate explicit owner decision.",
    };
    fs.writeFileSync(fd, JSON.stringify(record, null, 2) + "\n", "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    return { ok: true, record };
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    if (err && err.code === "EEXIST") {
      return {
        ok: false,
        reason: "one_shot_guard_already_exists",
      };
    }
    return {
      ok: false,
      reason: `one_shot_guard_write_failed(${err?.code || "error"})`,
    };
  }
}

export function verifyFreshEvidenceDir(outDir) {
  if (!outDir || !fs.existsSync(outDir)) {
    return { ok: false, reason: "evidence_dir_missing" };
  }
  const stRoot = fs.lstatSync(outDir);
  if (!stRoot.isDirectory() || stRoot.isSymbolicLink()) {
    return { ok: false, reason: "evidence_dir_not_real_directory" };
  }
  const allowedTop = new Set(["raw", "logs", "hashes", "probe_schema_v2.mjs"]);
  for (const entry of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) return { ok: false, reason: `unexpected_symlink:${entry.name}` };
    if (!allowedTop.has(entry.name)) {
      return { ok: false, reason: `unexpected_entry_in_probe_dir:${entry.name}` };
    }
  }
  for (const sub of ["raw", "logs", "hashes"]) {
    const p = path.join(outDir, sub);
    if (!fs.existsSync(p)) return { ok: false, reason: `missing_subdir:${sub}` };
    const st = fs.lstatSync(p);
    if (!st.isDirectory() || st.isSymbolicLink()) return { ok: false, reason: `invalid_subdir:${sub}` };
  }
  if (fs.readdirSync(path.join(outDir, "raw")).length > 0) {
    return { ok: false, reason: "stale_files_in_raw_dir" };
  }
  if (fs.readdirSync(path.join(outDir, "hashes")).length > 0) {
    return { ok: false, reason: "stale_files_in_hashes_dir" };
  }
  const allowedPreRunLogs = new Set(["env-versions.txt", "script-sha256.txt"]);
  for (const entry of fs.readdirSync(path.join(outDir, "logs"), { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !entry.isFile() || !allowedPreRunLogs.has(entry.name)) {
      return { ok: false, reason: `stale_or_unexpected_entry_in_logs_dir:${entry.name}` };
    }
  }
  return { ok: true };
}

export function checkWindowMs(ms, label) {
  if (!Number.isFinite(ms) || ms < PROBE_CONSTANTS.WINDOW_START_MS || ms >= PROBE_CONSTANTS.WINDOW_END_MS) {
    const iso = Number.isFinite(ms) ? new Date(ms).toISOString() : "invalid";
    return `UTC time ${iso} (${label}) is outside [${PROBE_CONSTANTS.WINDOW_START_UTC}, ${PROBE_CONSTANTS.WINDOW_END_UTC})`;
  }
  return null;
}

export function classifyRpcErrorCode(code) {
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

export function sanitizeRpcError(errObj) {
  if (!errObj || typeof errObj !== "object" || Array.isArray(errObj)) return null;
  const code = typeof errObj.code === "number" && Number.isFinite(errObj.code) ? errObj.code : null;
  const hasNonEmptyMessage = typeof errObj.message === "string" && errObj.message.trim().length > 0;
  return {
    present: true,
    code,
    classification: classifyRpcErrorCode(code),
    message_present_nonempty: hasNonEmptyMessage,
    message_length: typeof errObj.message === "string" ? errObj.message.length : null,
  };
}

export function classifyTransportError(err) {
  if (err && err.code === "RESPONSE_BODY_TOO_LARGE") return "response_body_too_large";
  const name = typeof err?.name === "string" ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError") return "request_timeout";
  if (name === "TypeError") return "fetch_type_or_redirect_error";
  return "transport_error";
}

export function validateJsonRpcEnvelope(parsed, expectedId) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      valid: false,
      jsonrpc_ok: false,
      id_matched: false,
      has_result: false,
      has_error: false,
      mutually_exclusive_ok: false,
      error_object_valid: null,
      issues: ["non_object_json_rpc_envelope"],
    };
  }
  const issues = [];
  const jsonrpcOk = parsed.jsonrpc === "2.0";
  if (!jsonrpcOk) issues.push("invalid_jsonrpc_version");
  const idMatched = parsed.id === expectedId;
  if (!idMatched) issues.push(`mismatched_response_id(expected=${expectedId})`);
  const hasResult = Object.prototype.hasOwnProperty.call(parsed, "result");
  const hasError = Object.prototype.hasOwnProperty.call(parsed, "error");
  const mutuallyExclusiveOk = hasResult !== hasError;
  if (!mutuallyExclusiveOk) {
    issues.push(hasResult && hasError ? "both_result_and_error_present" : "neither_result_nor_error_present");
  }
  let errorObjectValid = null;
  if (hasError) {
    const e = parsed.error;
    const isPlainObj = Boolean(e && typeof e === "object" && !Array.isArray(e));
    const codeOk = isPlainObj && typeof e.code === "number" && Number.isFinite(e.code);
    const msgOk = isPlainObj && typeof e.message === "string" && e.message.trim().length > 0;
    errorObjectValid = isPlainObj && codeOk && msgOk;
    if (!isPlainObj) issues.push("malformed_error_member");
    else {
      if (!codeOk) issues.push("invalid_error_code");
      if (!msgOk) issues.push("invalid_error_message");
    }
  }
  return {
    valid: issues.length === 0,
    jsonrpc_ok: jsonrpcOk,
    id_matched: idMatched,
    has_result: hasResult,
    has_error: hasError,
    mutually_exclusive_ok: mutuallyExclusiveOk,
    error_object_valid: errorObjectValid,
    issues,
  };
}

export function inspectCursorField(obj) {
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

export function validateSampleAccount(sampleAcct) {
  const issues = [];
  if (!sampleAcct || typeof sampleAcct !== "object" || Array.isArray(sampleAcct)) {
    return { valid: false, issues: ["non_object_sample_account"], sanitized: null };
  }
  const pubkeyValid = isValidPubkey(sampleAcct.pubkey);
  if (!pubkeyValid) issues.push("invalid_sample_pubkey");

  const acct = sampleAcct.account;
  if (!acct || typeof acct !== "object" || Array.isArray(acct)) {
    issues.push("missing_account_object");
    return {
      valid: false,
      issues,
      sanitized: {
        valid: false,
        pubkey_valid_32b_base58: pubkeyValid,
        account_object_present: false,
        issues,
      },
    };
  }

  const ownerMatched = acct.owner === PROBE_CONSTANTS.SPL_TOKEN_PROGRAM;
  if (!ownerMatched) issues.push("wrong_account_owner");

  const executableIsFalse = acct.executable === false;
  if (!executableIsFalse) {
    issues.push(acct.executable === true ? "executable_account_true" : "missing_or_non_boolean_executable");
  }

  const dataField = acct.data;
  const isTwoTuple = Array.isArray(dataField) && dataField.length === 2;
  const encodingMatched = isTwoTuple && dataField[1] === "base64";
  const b64Str = isTwoTuple && typeof dataField[0] === "string" ? dataField[0] : null;
  if (!isTwoTuple) issues.push("invalid_data_tuple_shape");
  else if (!encodingMatched) issues.push("wrong_data_encoding");

  let base64Canonical = false;
  let decoded = null;
  if (b64Str !== null && encodingMatched) {
    if (/^[A-Za-z0-9+/]*={0,2}$/.test(b64Str) && b64Str.length > 0 && b64Str.length % 4 === 0) {
      const buf = Buffer.from(b64Str, "base64");
      if (buf.length > 0 && buf.toString("base64") === b64Str) {
        base64Canonical = true;
        decoded = buf;
      }
    }
    if (!base64Canonical) issues.push("invalid_or_noncanonical_base64");
  } else if (isTwoTuple && encodingMatched) {
    issues.push("invalid_or_noncanonical_base64");
  }

  const lengthMatched = decoded !== null && decoded.length === PROBE_CONSTANTS.SPL_TOKEN_ACCOUNT_SIZE;
  if (decoded !== null && !lengthMatched) {
    issues.push(`unexpected_decoded_byte_length:${decoded.length}`);
  }

  let mintMatched = false;
  let splStateValid = false;
  let splStateLabel = null;
  if (decoded !== null && lengthMatched) {
    const decodedMint = encodeBase58(decoded.subarray(0, 32));
    mintMatched = decodedMint === PROBE_CONSTANTS.FISHIN_LP_MINT;
    if (!mintMatched) issues.push("wrong_decoded_mint");
    const stateByte = decoded[108];
    if (stateByte === 1) {
      splStateValid = true;
      splStateLabel = "initialized";
    } else if (stateByte === 2) {
      splStateValid = true;
      splStateLabel = "frozen";
    } else {
      issues.push(`invalid_spl_account_state:${stateByte}`);
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    sanitized: {
      valid: issues.length === 0,
      pubkey_valid_32b_base58: pubkeyValid,
      owner_matched_spl_token: ownerMatched,
      executable_is_false: executableIsFalse,
      data_is_two_element_tuple: isTwoTuple,
      data_encoding_is_base64: encodingMatched,
      base64_canonical_nonempty: base64Canonical,
      decoded_byte_length: decoded ? decoded.length : null,
      decoded_length_is_165: lengthMatched,
      decoded_mint_matched_fishin_lp: mintMatched,
      spl_state_valid: splStateValid,
      spl_state_label: splStateLabel,
      issues,
    },
  };
}

export function evaluateGpaV2Result(r, anchorSlot) {
  const structureIssues = [];
  let slotBelowAnchor = false;

  if (!r || typeof r !== "object" || Array.isArray(r)) {
    return { observed: null, structureIssues: ["non_object_result"], slotBelowAnchor: false };
  }

  const hasValAccts = Array.isArray(r.value?.accounts);
  const hasTopAccts = Array.isArray(r.accounts);
  if (!hasValAccts) {
    structureIssues.push(hasTopAccts ? "accounts_not_at_result_value_accounts" : "missing_result_value_accounts");
  }
  const activeAccts = hasValAccts ? r.value.accounts : null;

  // Symmetric cursor validation at BOTH observed locations.
  // Any dual-location presence (whether values match or differ) is rejected unconditionally.
  const cursorAtVal = inspectCursorField(r.value);
  const cursorAtTop = inspectCursorField(r);
  const paginationKeyLocation =
    cursorAtVal.present && cursorAtTop.present
      ? "both_locations_present"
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
    structureIssues.push("dual_location_paginationKey_present");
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

  if (observedContextSlot === null) {
    structureIssues.push(`context_slot=${contextLocation}`);
  } else if (observedContextSlot < anchorSlot) {
    slotBelowAnchor = true;
  }

  let sampleAccountObserved = false;
  let sampleAccountLayoutCompatibility = "NOT_EVALUATED";
  let sampleShape = null;

  if (activeAccts !== null) {
    if (activeAccts.length > 1) {
      structureIssues.push(`accounts_cardinality_exceeded_limit_1(count=${activeAccts.length})`);
      sampleAccountLayoutCompatibility = "REJECTED_CARDINALITY_EXCEEDED";
    } else if (activeAccts.length === 0) {
      sampleAccountObserved = false;
      sampleAccountLayoutCompatibility = "NOT_OBSERVED_ZERO_ACCOUNTS";
    } else {
      sampleAccountObserved = true;
      const acctEval = validateSampleAccount(activeAccts[0]);
      sampleShape = acctEval.sanitized;
      if (!acctEval.valid) {
        for (const iss of acctEval.issues) structureIssues.push(`sample_account:${iss}`);
        sampleAccountLayoutCompatibility = "INCOMPATIBLE";
      } else {
        sampleAccountLayoutCompatibility = "COMPATIBLE_165B_SPL_TOKEN_SAMPLE";
      }
    }
  }

  const observed = {
    result_top_level_keys: Object.keys(r),
    result_value_keys: r.value && typeof r.value === "object" && !Array.isArray(r.value) ? Object.keys(r.value) : null,
    accounts_at_result_value: hasValAccts,
    accounts_returned_count: activeAccts ? activeAccts.length : null,
    sample_account_observed: sampleAccountObserved,
    sample_account_layout_compatibility: sampleAccountLayoutCompatibility,
    context_location: contextLocation,
    observed_context_slot: observedContextSlot,
    context_slot_ge_anchor: observedContextSlot !== null ? observedContextSlot >= anchorSlot : null,
    paginationKey_location: paginationKeyLocation,
    paginationKey_at_result_value: cursorAtVal,
    paginationKey_at_result_top: cursorAtTop,
    sample_account_shape: sampleShape,
    structure_issues: structureIssues,
  };

  return { observed, structureIssues, slotBelowAnchor };
}

export async function readBoundedResponseText(res, maxBytes, abortController) {
  const clHeader = res.headers?.get?.("content-length");
  if (clHeader !== null && clHeader !== undefined) {
    const clNum = Number(clHeader);
    if (Number.isFinite(clNum) && clNum > maxBytes) {
      try { await res.body?.cancel?.(); } catch {}
      try { abortController?.abort?.(); } catch {}
      const err = new Error("Response content-length exceeds configured byte ceiling");
      err.code = "RESPONSE_BODY_TOO_LARGE";
      err.observedBytes = clNum;
      throw err;
    }
  }

  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = value instanceof Uint8Array ? value : Buffer.from(value);
        totalBytes += buf.byteLength;
        if (totalBytes > maxBytes) {
          try { await reader.cancel(); } catch {}
          try { abortController?.abort?.(); } catch {}
          const err = new Error("Response stream exceeded configured byte ceiling");
          err.code = "RESPONSE_BODY_TOO_LARGE";
          err.observedBytes = totalBytes;
          throw err;
        }
        chunks.push(buf);
      }
    } finally {
      try { reader.releaseLock?.(); } catch {}
    }
    const merged = Buffer.concat(chunks, totalBytes);
    return { text: merged.toString("utf8"), byteLength: totalBytes };
  }

  // Fallback for mocked responses without a ReadableStream body
  const text = await res.text();
  const byteLength = Buffer.byteLength(text, "utf8");
  if (byteLength > maxBytes) {
    const err = new Error("Response text exceeded configured byte ceiling");
    err.code = "RESPONSE_BODY_TOO_LARGE";
    err.observedBytes = byteLength;
    throw err;
  }
  return { text, byteLength };
}

export async function runProbe(options = {}) {
  const outDir = options.probeDir ?? process.env.PROBE_DIR ?? "";
  const guardPath = options.guardPath ?? process.env.PROBE_GUARD_FILE ?? "";
  const rpcUrl = options.rpcUrl ?? process.env.SNAPSHOTTER_RPC_URL ?? "";
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const nowMs = options.nowMs ?? (() => Date.now());
  const maxResponseBytes = options.maxResponseBytes ?? PROBE_CONSTANTS.MAX_RESPONSE_BYTES;
  const writeArtifact = options.writeArtifact ?? writeJsonAtomicExclusive;
  const scriptSha256 =
    options.scriptSha256 ??
    crypto.createHash("sha256").update(fs.readFileSync(fileURLToPath(import.meta.url))).digest("hex");

  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return {
      exitCode: 1,
      disposition: "BLOCKED",
      stop_reason: "AbortSignal.timeout() is unavailable in this Node.js runtime",
      summary: null,
    };
  }
  if (!outDir) {
    return { exitCode: 1, disposition: "BLOCKED", stop_reason: "PROBE_DIR is not set", summary: null };
  }
  if (!guardPath) {
    return { exitCode: 1, disposition: "BLOCKED", stop_reason: "PROBE_GUARD_FILE is not set", summary: null };
  }

  const freshCheck = verifyFreshEvidenceDir(outDir);
  if (!freshCheck.ok) {
    return {
      exitCode: 1,
      disposition: "BLOCKED",
      stop_reason: `Fresh evidence directory check failed: ${freshCheck.reason}`,
      summary: null,
    };
  }

  const rawDir = path.join(outDir, "raw");
  const logsDir = path.join(outDir, "logs");

  const endpointCheck = validateEndpointUrl(rpcUrl);
  if (!endpointCheck.ok) {
    return {
      exitCode: 1,
      disposition: "BLOCKED",
      stop_reason: `Endpoint validation failed: ${endpointCheck.reason}`,
      summary: null,
    };
  }

  const startMs = nowMs();
  const startWindowErr = checkWindowMs(startMs, "startup");
  if (startWindowErr) {
    return { exitCode: 1, disposition: "BLOCKED", stop_reason: startWindowErr, summary: null };
  }

  // Acquire durable one-shot guard atomically BEFORE any network-capable operation
  const guardResult = acquireOneShotGuard(guardPath, {
    startedUtc: new Date(startMs).toISOString(),
    runDirName: path.basename(outDir),
    scriptSha256,
  });
  if (!guardResult.ok) {
    return {
      exitCode: 1,
      disposition: "BLOCKED",
      stop_reason: `One-shot guard acquisition failed: ${guardResult.reason}`,
      summary: null,
    };
  }

  const summary = {
    schema_version: "ext01-schema-probe-summary-v2",
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    scope_binding: PROBE_CONSTANTS.SCOPE_BINDING,
    operator_asserted_identity: PROBE_CONSTANTS.OPERATOR_ASSERTED_IDENTITY,
    clock_authority: "local_device_clock_untrusted_timestamp_authority",
    guard_file_name: path.basename(guardPath),
    script_sha256: scriptSha256,
    provider: "helius",
    endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
    endpoint_protocol: endpointCheck.protocol,
    endpoint_hostname: endpointCheck.hostname,
    endpoint_port: endpointCheck.port_normalized,
    window_utc: { start: PROBE_CONSTANTS.WINDOW_START_UTC, end: PROBE_CONSTANTS.WINDOW_END_UTC },
    requests_prepared: 0,
    requests_dispatched_intent: 0,
    responses_received: 0,
    requests_executed: 0,
    operations: [],
    disposition: "INTERRUPTED",
    stop_reason: null,
    interpretation_limitation:
      "A COMPLETED one-page probe establishes only the narrow response-shape facts actually observed. It does not establish multi-page pagination correctness, cursor stability, completeness, absence of gaps/duplicates, atomicity, supply reconciliation, or EXT-01 readiness.",
  };

  function finalize(disposition, stopReason = null) {
    summary.disposition = disposition;
    summary.stop_reason = stopReason;
    try {
      writeArtifact(path.join(logsDir, "probe-summary.json"), summary);
    } catch (err) {
      return {
        exitCode: 1,
        disposition: "BLOCKED",
        stop_reason: `Failed to write probe-summary.json (${err?.code || "write_error"})`,
        summary,
      };
    }
    return {
      exitCode: disposition === "COMPLETED" ? 0 : 1,
      disposition,
      stop_reason: stopReason,
      summary,
    };
  }

  let lastRespMs = null;

  async function executeOperation(seq, stepKey, filePrefix, payload) {
    const opRecord = {
      operation_sequence: seq,
      step_key: stepKey,
      jsonrpc_id: payload.id,
      method: payload.method,
      prepared: false,
      dispatch_intent_recorded: false,
      response_received: false,
      outcome: "UNCERTAIN_INTERRUPTED",
      prepared_file: `raw/${filePrefix}.prepared.json`,
      dispatch_intent_file: `raw/${filePrefix}.dispatch-intent.json`,
      response_file: `raw/${filePrefix}.response.redacted.json`,
    };
    summary.operations.push(opRecord);

    const prepMs = nowMs();
    const prepWindowErr = checkWindowMs(prepMs, `${stepKey}.prepare`);
    if (prepWindowErr) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", prepWindowErr) };
    }
    if (lastRespMs !== null && prepMs < lastRespMs) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: prepare timestamp precedes prior response timestamp`) };
    }
    const prepUtc = new Date(prepMs).toISOString();

    try {
      writeArtifact(path.join(rawDir, `${filePrefix}.prepared.json`), {
        artifact_type: "prepared_request",
        proves_dispatch: false,
        decision_id: PROBE_CONSTANTS.DECISION_ID,
        operation_sequence: seq,
        jsonrpc_id: payload.id,
        method: payload.method,
        script_sha256: scriptSha256,
        endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
        endpoint_hostname: endpointCheck.hostname,
        prepared_timestamp_utc: prepUtc,
        body: payload,
      });
      opRecord.prepared = true;
      summary.requests_prepared += 1;
    } catch (err) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: failed to persist prepared request (${err?.code || "write_error"})`) };
    }

    // Recheck approved window immediately before persisting dispatch intent and calling fetch()
    const dispatchMs = nowMs();
    const dispatchWindowErr = checkWindowMs(dispatchMs, `${stepKey}.dispatch`);
    if (dispatchWindowErr) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", dispatchWindowErr) };
    }
    if (dispatchMs < prepMs) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: dispatch timestamp precedes prepare timestamp`) };
    }
    const remainingMs = PROBE_CONSTANTS.WINDOW_END_MS - dispatchMs - PROBE_CONSTANTS.WINDOW_SAFETY_MARGIN_MS;
    if (remainingMs < PROBE_CONSTANTS.MIN_DISPATCH_BUDGET_MS) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: insufficient remaining window budget before 08:15:00Z`) };
    }
    const timeoutMs = Math.min(PROBE_CONSTANTS.MAX_REQUEST_TIMEOUT_MS, remainingMs);
    const dispatchUtc = new Date(dispatchMs).toISOString();

    // Durable dispatch-intent record MUST succeed before fetch() is invoked
    try {
      writeArtifact(path.join(rawDir, `${filePrefix}.dispatch-intent.json`), {
        artifact_type: "dispatch_intent",
        state: "DISPATCH_INTENT_RECORDED",
        decision_id: PROBE_CONSTANTS.DECISION_ID,
        operation_sequence: seq,
        jsonrpc_id: payload.id,
        method: payload.method,
        endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
        endpoint_hostname: endpointCheck.hostname,
        dispatch_intent_timestamp_utc: dispatchUtc,
        timeout_ms: timeoutMs,
        max_response_bytes: maxResponseBytes,
        canonical_request: payload,
      });
      opRecord.dispatch_intent_recorded = true;
      summary.requests_dispatched_intent += 1;
      summary.requests_executed += 1;
    } catch (err) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: failed to persist durable dispatch intent (${err?.code || "write_error"})`) };
    }

    let httpStatus = null;
    let parsed = null;
    let respBytes = null;
    let respMs = null;
    let respUtc = null;
    let transportError = null;

    const controller = new AbortController();
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const onTimeoutAbort = () => controller.abort(timeoutSignal.reason);
    timeoutSignal.addEventListener("abort", onTimeoutAbort, { once: true });

    try {
      const res = await fetchImpl(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "error",
        signal: controller.signal,
      });
      httpStatus = res.status;
      const bodyResult = await readBoundedResponseText(res, maxResponseBytes, controller);
      respBytes = bodyResult.byteLength;
      respMs = nowMs();
      respUtc = new Date(respMs).toISOString();
      try {
        parsed = JSON.parse(bodyResult.text);
      } catch {
        parsed = null;
      }
    } catch (err) {
      respMs = nowMs();
      respUtc = new Date(respMs).toISOString();
      if (err && typeof err.observedBytes === "number") respBytes = err.observedBytes;
      transportError = classifyTransportError(err);
    } finally {
      timeoutSignal.removeEventListener("abort", onTimeoutAbort);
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
      fatal: null,
      opRecord,
      ok: transportError === null,
      transportError,
      httpStatus,
      respBytes,
      parsed,
      prepUtc,
      dispatchUtc,
      respUtc,
      timeoutMs,
      timingError,
    };
  }

  function persistResponseArtifact(opRecord, filePrefix, data) {
    try {
      writeArtifact(path.join(rawDir, `${filePrefix}.response.redacted.json`), data);
      opRecord.response_received = true;
      summary.responses_received += 1;
      return null;
    } catch (err) {
      opRecord.outcome = "UNCERTAIN_INTERRUPTED";
      return finalize("BLOCKED", `${opRecord.step_key}: failed to persist response artifact (${err?.code || "write_error"})`);
    }
  }

  // --- STEP 1: getGenesisHash ---
  const s1 = await executeOperation(1, "step1_getGenesisHash", "01_genesis_hash", {
    jsonrpc: "2.0",
    id: 1,
    method: "getGenesisHash",
    params: [],
  });
  if (s1.fatal) return s1.fatal;

  const s1Env = validateJsonRpcEnvelope(s1.parsed, 1);
  const s1RpcErr = s1Env.has_error ? sanitizeRpcError(s1.parsed?.error) : null;
  const s1Result = s1Env.valid && s1Env.has_result ? s1.parsed.result : null;
  const s1GenesisMatched = s1Result === PROBE_CONSTANTS.EXPECTED_GENESIS;
  const s1Outcome =
    !s1.timingError && s1.ok && s1.httpStatus === 200 && s1.parsed && s1Env.valid && !s1RpcErr && s1GenesisMatched
      ? "OK"
      : "FAILED";
  s1.opRecord.outcome = s1Outcome;

  const s1WriteErr = persistResponseArtifact(s1.opRecord, "01_genesis_hash", {
    artifact_type: "redacted_response",
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    operation_sequence: 1,
    jsonrpc_id: 1,
    method: "getGenesisHash",
    prepared_timestamp_utc: s1.prepUtc,
    dispatch_intent_timestamp_utc: s1.dispatchUtc,
    response_timestamp_utc: s1.respUtc,
    timeout_ms: s1.timeoutMs,
    http_status: s1.httpStatus,
    response_bytes: s1.respBytes,
    transport_error: s1.transportError,
    json_rpc_envelope: s1Env,
    json_rpc_error: s1RpcErr,
    genesis_hash_observed: typeof s1Result === "string" ? s1Result : null,
    genesis_matched: s1GenesisMatched,
    outcome: s1Outcome,
  });
  if (s1WriteErr) return s1WriteErr;

  if (s1.timingError) return finalize("BLOCKED", s1.timingError);
  if (!s1.ok) return finalize("BLOCKED", `step1_getGenesisHash transport failure (${s1.transportError})`);
  if (s1.httpStatus !== 200 || !s1.parsed) {
    return finalize("BLOCKED", `step1_getGenesisHash HTTP/parse failure (http=${s1.httpStatus})`);
  }
  if (!s1Env.valid) {
    return finalize("INCONCLUSIVE", `step1_getGenesisHash invalid JSON-RPC envelope (${s1Env.issues.join(", ")})`);
  }
  if (s1RpcErr) {
    return finalize("BLOCKED", `step1_getGenesisHash RPC error (code=${s1RpcErr.code}, classification=${s1RpcErr.classification})`);
  }
  if (!s1GenesisMatched) {
    return finalize("BLOCKED", "step1_getGenesisHash mismatch against expected Mainnet-Beta genesis hash");
  }

  // --- STEP 2: getTokenSupply (initial anchor slot + supply validation) ---
  const s2 = await executeOperation(2, "step2_getTokenSupply", "02_initial_supply", {
    jsonrpc: "2.0",
    id: 2,
    method: "getTokenSupply",
    params: [PROBE_CONSTANTS.FISHIN_LP_MINT, { commitment: "finalized" }],
  });
  if (s2.fatal) return s2.fatal;

  const s2Env = validateJsonRpcEnvelope(s2.parsed, 2);
  const s2RpcErr = s2Env.has_error ? sanitizeRpcError(s2.parsed?.error) : null;
  const s2Result = s2Env.valid && s2Env.has_result ? s2.parsed.result : null;
  const anchorSlot = s2Result?.context?.slot;
  const amountRaw = s2Result?.value?.amount;
  const decimals = s2Result?.value?.decimals;
  const validSlot = Number.isSafeInteger(anchorSlot) && anchorSlot > 0;
  const validAmount = typeof amountRaw === "string" && /^\d+$/.test(amountRaw);
  const validDecimals = Number.isSafeInteger(decimals) && decimals >= 0 && decimals <= 255;
  const s2Outcome =
    !s2.timingError && s2.ok && s2.httpStatus === 200 && s2.parsed && s2Env.valid && !s2RpcErr && validSlot && validAmount && validDecimals
      ? "OK"
      : "FAILED";
  s2.opRecord.outcome = s2Outcome;

  const s2WriteErr = persistResponseArtifact(s2.opRecord, "02_initial_supply", {
    artifact_type: "redacted_response",
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    operation_sequence: 2,
    jsonrpc_id: 2,
    method: "getTokenSupply",
    prepared_timestamp_utc: s2.prepUtc,
    dispatch_intent_timestamp_utc: s2.dispatchUtc,
    response_timestamp_utc: s2.respUtc,
    timeout_ms: s2.timeoutMs,
    http_status: s2.httpStatus,
    response_bytes: s2.respBytes,
    transport_error: s2.transportError,
    json_rpc_envelope: s2Env,
    json_rpc_error: s2RpcErr,
    context_slot: validSlot ? anchorSlot : null,
    amount_raw: validAmount ? amountRaw : null,
    decimals: validDecimals ? decimals : null,
    valid_slot: validSlot,
    valid_amount: validAmount,
    valid_decimals: validDecimals,
    outcome: s2Outcome,
  });
  if (s2WriteErr) return s2WriteErr;

  if (s2.timingError) return finalize("BLOCKED", s2.timingError);
  if (!s2.ok) return finalize("BLOCKED", `step2_getTokenSupply transport failure (${s2.transportError})`);
  if (s2.httpStatus !== 200 || !s2.parsed) {
    return finalize("BLOCKED", `step2_getTokenSupply HTTP/parse failure (http=${s2.httpStatus})`);
  }
  if (!s2Env.valid) {
    return finalize("INCONCLUSIVE", `step2_getTokenSupply invalid JSON-RPC envelope (${s2Env.issues.join(", ")})`);
  }
  if (s2RpcErr) {
    return finalize("BLOCKED", `step2_getTokenSupply RPC error (code=${s2RpcErr.code}, classification=${s2RpcErr.classification})`);
  }
  if (!validSlot || !validAmount || !validDecimals) {
    return finalize(
      "BLOCKED",
      `step2_getTokenSupply invalid fields (slot=${validSlot}, amount=${validAmount}, decimals=${validDecimals})`
    );
  }

  // --- STEP 3: Single getProgramAccountsV2 page (paginationKey strictly OMITTED) ---
  const s3 = await executeOperation(3, "step3_getProgramAccountsV2", "03_gpa_v2_page1", {
    jsonrpc: "2.0",
    id: 3,
    method: "getProgramAccountsV2",
    params: [
      PROBE_CONSTANTS.SPL_TOKEN_PROGRAM,
      {
        commitment: "finalized",
        encoding: "base64",
        withContext: true,
        minContextSlot: anchorSlot,
        filters: [{ memcmp: { offset: 0, bytes: PROBE_CONSTANTS.FISHIN_LP_MINT } }],
        limit: 1,
      },
    ],
  });
  if (s3.fatal) return s3.fatal;

  const s3Env = validateJsonRpcEnvelope(s3.parsed, 3);
  const s3RpcErr = s3Env.has_error ? sanitizeRpcError(s3.parsed?.error) : null;
  const { observed, structureIssues, slotBelowAnchor } =
    s3Env.valid && s3Env.has_result
      ? evaluateGpaV2Result(s3.parsed.result, anchorSlot)
      : { observed: null, structureIssues: [], slotBelowAnchor: false };

  const s3Outcome =
    !s3.timingError &&
    s3.ok &&
    s3.httpStatus === 200 &&
    s3.parsed &&
    s3Env.valid &&
    !s3RpcErr &&
    !slotBelowAnchor &&
    observed &&
    structureIssues.length === 0
      ? "OK"
      : "FAILED";
  s3.opRecord.outcome = s3Outcome;

  const s3WriteErr = persistResponseArtifact(s3.opRecord, "03_gpa_v2_page1", {
    artifact_type: "redacted_response",
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    operation_sequence: 3,
    jsonrpc_id: 3,
    method: "getProgramAccountsV2",
    prepared_timestamp_utc: s3.prepUtc,
    dispatch_intent_timestamp_utc: s3.dispatchUtc,
    response_timestamp_utc: s3.respUtc,
    timeout_ms: s3.timeoutMs,
    http_status: s3.httpStatus,
    response_bytes: s3.respBytes,
    transport_error: s3.transportError,
    json_rpc_envelope: s3Env,
    json_rpc_error: s3RpcErr,
    observed_structure: observed,
    outcome: s3Outcome,
  });
  if (s3WriteErr) return s3WriteErr;

  if (s3.timingError) return finalize("BLOCKED", s3.timingError);
  if (!s3.ok) return finalize("BLOCKED", `step3_getProgramAccountsV2 transport failure (${s3.transportError})`);
  if (s3.httpStatus !== 200 || !s3.parsed) {
    return finalize("BLOCKED", `step3_getProgramAccountsV2 HTTP/parse failure (http=${s3.httpStatus})`);
  }
  if (!s3Env.valid) {
    return finalize("INCONCLUSIVE", `step3_getProgramAccountsV2 invalid JSON-RPC envelope (${s3Env.issues.join(", ")})`);
  }
  if (s3RpcErr) {
    return finalize("BLOCKED", `step3_getProgramAccountsV2 RPC error (code=${s3RpcErr.code}, classification=${s3RpcErr.classification})`);
  }
  if (slotBelowAnchor) {
    return finalize("BLOCKED", "step3_getProgramAccountsV2 observed context slot is below initial supply anchor slot");
  }
  if (!observed || structureIssues.length > 0) {
    return finalize(
      "INCONCLUSIVE",
      `step3_getProgramAccountsV2 unrecognized or incompatible structure (${structureIssues.join(", ") || "non_object_result"})`
    );
  }

  return finalize("COMPLETED", null);
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  runProbe().then((res) => {
    console.log(
      JSON.stringify(
        {
          disposition: res.disposition,
          requests_executed: res.summary?.requests_executed ?? 0,
          stop_reason: res.stop_reason,
        },
        null,
        2
      )
    );
    process.exit(res.exitCode);
  });
}
EOF
```

### 3.5 Verify Script Syntax, Endpoint Preflight & Script SHA-256 (Zero Network Calls, Zero Secret Output)

```bash
set -euo pipefail

node --check "$PROBE_DIR/probe_schema_v2.mjs" && echo "SYNTAX_OK"
sha256sum "$PROBE_DIR/probe_schema_v2.mjs" > "$PROBE_DIR/logs/script-sha256.txt"
cat "$PROBE_DIR/logs/script-sha256.txt"

node --input-type=module - "$PROBE_DIR/probe_schema_v2.mjs" << 'EOF'
import { pathToFileURL } from "node:url";
const { validateEndpointUrl } = await import(pathToFileURL(process.argv[2]).href);
const res = validateEndpointUrl(process.env.SNAPSHOTTER_RPC_URL || "");
if (!res.ok) {
  console.error(`ENDPOINT_PREFLIGHT_BLOCKED: ${res.reason}`);
  process.exit(1);
}
console.log(
  `ENDPOINT_PREFLIGHT_OK protocol=${res.protocol} hostname=${res.hostname} port=${res.port_normalized} path=${res.pathname} query_keys=${res.query_param_keys.join(",") || "none"}`
);
EOF
```

---

## 4. Phase 2 — Window Execution (ONLY During `2026-12-13 16:00–16:15 PHT` / `08:00–08:15 UTC`)

```bash
set -euo pipefail
: "${PROBE_DIR:?PROBE_DIR must be exported from Phase 1}"
: "${PROBE_GUARD_FILE:?PROBE_GUARD_FILE must be exported from Phase 1}"
date -u +"%Y-%m-%dT%H:%M:%SZ"
node "$PROBE_DIR/probe_schema_v2.mjs"
```

- Run **once** inside `[2026-12-13T08:00:00Z, 2026-12-13T08:15:00Z)`.
- Stop immediately regardless of disposition (`COMPLETED`, `BLOCKED`, `INCONCLUSIVE`, or `INTERRUPTED`).
- Do **not** retry, reset `$PROBE_GUARD_FILE`, send `paginationKey: null`, request page 2, or call a final `getTokenSupply`.

---

## 5. Phase 3 — Fail-Closed Post-Probe Redaction Scan, Summary Reconciliation & SHA-256 Manifest (Local Only)

All three steps execute inside a single `set -euo pipefail` block. Any redaction failure, missing/inconsistent summary, unmatched dispatch intent, or missing/empty directory stops immediately and prevents manifest generation.

```bash
(
  set -euo pipefail
  : "${PROBE_DIR:?PROBE_DIR must be exported}"

  # 1. Fail-closed recursive redaction scanner (requires exact secret scanning in memory)
  node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const root = process.env.PROBE_DIR;
  if (!root) { console.error("REDACTION_FAIL: PROBE_DIR unset"); process.exit(1); }
  let rootSt;
  try { rootSt = fs.lstatSync(root); } catch { console.error("REDACTION_FAIL: PROBE_DIR missing"); process.exit(1); }
  if (!rootSt.isDirectory() || rootSt.isSymbolicLink()) {
    console.error("REDACTION_FAIL: PROBE_DIR is not a real directory");
    process.exit(1);
  }

  const rawSecret = process.env.SNAPSHOTTER_RPC_URL || "";
  if (!rawSecret) {
    console.error("REDACTION_FAIL: SNAPSHOTTER_RPC_URL unavailable in memory; exact secret-value scanning cannot be performed (refusing REDACTION_CLEAN)");
    process.exit(1);
  }
  let apiKeyValue = "";
  try {
    const parsed = new URL(rawSecret);
    apiKeyValue = parsed.searchParams.get("api-key") || "";
  } catch {
    console.error("REDACTION_FAIL: SNAPSHOTTER_RPC_URL is not a valid URL");
    process.exit(1);
  }

  const pats = [/https?:\/\//i, /api[-_]?key=/i, /Bearer\s+\S+/i, /Authorization\s*[:=]/i, /github_pat_/i];
  const requiredDirs = ["raw", "logs"];
  let totalScanned = 0;
  let hits = 0;

  function walkDir(dirPath, counter) {
    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      console.error("REDACTION_FAIL: traversal_error:", path.relative(root, dirPath));
      process.exit(1);
    }
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      let st;
      try { st = fs.lstatSync(full); } catch {
        console.error("REDACTION_FAIL: lstat_error:", path.relative(root, full));
        process.exit(1);
      }
      if (st.isSymbolicLink()) {
        console.error("REDACTION_FAIL: symlink_prohibited:", path.relative(root, full));
        process.exit(1);
      }
      if (st.isDirectory()) {
        walkDir(full, counter);
      } else if (st.isFile()) {
        let text;
        try { text = fs.readFileSync(full, "utf8"); } catch {
          console.error("REDACTION_FAIL: unreadable_file:", path.relative(root, full));
          process.exit(1);
        }
        counter.files += 1;
        totalScanned += 1;
        const secretHit = text.includes(rawSecret) || (apiKeyValue.length >= 6 && text.includes(apiKeyValue));
        if (secretHit || pats.some((p) => p.test(text))) {
          console.error("REDACTION_HIT:", path.relative(root, full));
          hits += 1;
        }
      } else {
        console.error("REDACTION_FAIL: non_regular_file:", path.relative(root, full));
        process.exit(1);
      }
    }
  }

  for (const sub of requiredDirs) {
    const subPath = path.join(root, sub);
    let st;
    try { st = fs.lstatSync(subPath); } catch {
      console.error(`REDACTION_FAIL: required directory missing: ${sub}`);
      process.exit(1);
    }
    if (!st.isDirectory() || st.isSymbolicLink()) {
      console.error(`REDACTION_FAIL: required directory invalid or symlink: ${sub}`);
      process.exit(1);
    }
    const counter = { files: 0 };
    walkDir(subPath, counter);
    if (counter.files === 0) {
      console.error(`REDACTION_FAIL: required directory is empty: ${sub}`);
      process.exit(1);
    }
  }

  if (hits > 0) process.exit(1);
  console.log(`REDACTION_CLEAN files_scanned=${totalScanned} exact_secret_scan=performed`);
  '

  # 2. Mandatory probe-summary.json schema & dispatch/response reconciliation verifier
  node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const root = process.env.PROBE_DIR;
  const summaryPath = path.join(root, "logs", "probe-summary.json");
  let st;
  try { st = fs.lstatSync(summaryPath); } catch {
    console.error("RECONCILE_FAIL: logs/probe-summary.json missing");
    process.exit(1);
  }
  if (!st.isFile() || st.isSymbolicLink()) {
    console.error("RECONCILE_FAIL: logs/probe-summary.json is not a regular file");
    process.exit(1);
  }
  let summary;
  try { summary = JSON.parse(fs.readFileSync(summaryPath, "utf8")); } catch {
    console.error("RECONCILE_FAIL: logs/probe-summary.json is not valid JSON");
    process.exit(1);
  }

  const validDispositions = new Set(["COMPLETED", "BLOCKED", "INCONCLUSIVE", "INTERRUPTED"]);
  if (summary.decision_id !== "D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01") {
    console.error("RECONCILE_FAIL: invalid decision_id");
    process.exit(1);
  }
  if (!validDispositions.has(summary.disposition)) {
    console.error("RECONCILE_FAIL: invalid disposition");
    process.exit(1);
  }
  if (!Array.isArray(summary.operations)) {
    console.error("RECONCILE_FAIL: operations must be an array");
    process.exit(1);
  }
  if (!Number.isInteger(summary.requests_executed) || summary.requests_executed < 0 || summary.requests_executed > 3) {
    console.error("RECONCILE_FAIL: invalid requests_executed count");
    process.exit(1);
  }

  const expectedMethods = { 1: "getGenesisHash", 2: "getTokenSupply", 3: "getProgramAccountsV2" };
  let intentCount = 0;
  let respCount = 0;
  const seenSeq = new Set();

  for (let i = 0; i < summary.operations.length; i++) {
    const op = summary.operations[i];
    const expectedSeq = i + 1;
    if (op.operation_sequence !== expectedSeq || seenSeq.has(op.operation_sequence)) {
      console.error(`RECONCILE_FAIL: out-of-order or duplicate operation_sequence at index ${i}`);
      process.exit(1);
    }
    seenSeq.add(op.operation_sequence);
    if (op.method !== expectedMethods[expectedSeq] || op.jsonrpc_id !== expectedSeq) {
      console.error(`RECONCILE_FAIL: unexpected method or jsonrpc_id for sequence ${expectedSeq}`);
      process.exit(1);
    }
    const intentFull = path.join(root, op.dispatch_intent_file);
    const respFull = path.join(root, op.response_file);
    if (op.dispatch_intent_recorded) {
      intentCount++;
      if (!fs.existsSync(intentFull)) {
        console.error(`RECONCILE_FAIL: missing dispatch intent file ${op.dispatch_intent_file}`);
        process.exit(1);
      }
      const intentDoc = JSON.parse(fs.readFileSync(intentFull, "utf8"));
      if (intentDoc.decision_id !== summary.decision_id || intentDoc.operation_sequence !== expectedSeq || intentDoc.method !== op.method) {
        console.error(`RECONCILE_FAIL: dispatch intent metadata mismatch for sequence ${expectedSeq}`);
        process.exit(1);
      }
    }
    if (op.response_received) {
      respCount++;
      if (!op.dispatch_intent_recorded) {
        console.error(`RECONCILE_FAIL: response_received without dispatch_intent_recorded at sequence ${expectedSeq}`);
        process.exit(1);
      }
      if (!fs.existsSync(respFull)) {
        console.error(`RECONCILE_FAIL: missing response artifact ${op.response_file}`);
        process.exit(1);
      }
      const respDoc = JSON.parse(fs.readFileSync(respFull, "utf8"));
      if (respDoc.decision_id !== summary.decision_id || respDoc.operation_sequence !== expectedSeq || respDoc.method !== op.method) {
        console.error(`RECONCILE_FAIL: response metadata mismatch for sequence ${expectedSeq}`);
        process.exit(1);
      }
    }
  }

  // Reconcile on-disk dispatch-intent files so no unrecorded or orphaned intent exists
  const diskIntents = fs.readdirSync(path.join(root, "raw")).filter((f) => f.endsWith(".dispatch-intent.json"));
  if (diskIntents.length !== intentCount || summary.requests_executed !== intentCount) {
    console.error("RECONCILE_FAIL: on-disk dispatch-intent count does not match summary");
    process.exit(1);
  }
  if (summary.responses_received !== respCount) {
    console.error("RECONCILE_FAIL: responses_received count mismatch");
    process.exit(1);
  }
  if (summary.disposition === "COMPLETED") {
    if (summary.operations.length !== 3 || intentCount !== 3 || respCount !== 3) {
      console.error("RECONCILE_FAIL: COMPLETED requires all 3 operations with intents and responses");
      process.exit(1);
    }
    if (!summary.operations.every((op) => op.outcome === "OK")) {
      console.error("RECONCILE_FAIL: COMPLETED requires all 3 operation outcomes to be OK");
      process.exit(1);
    }
  }
  console.log(`RECONCILE_OK disposition=${summary.disposition} intents=${intentCount} responses=${respCount}`);
  '

  # 3. Single-subshell SHA-256 manifest generation and verification (includes logs/probe-summary.json)
  cd "$PROBE_DIR"
  test -f "probe_schema_v2.mjs" || { echo "HASH_FAIL: probe_schema_v2.mjs missing" >&2; exit 1; }
  test -f "logs/probe-summary.json" || { echo "HASH_FAIL: logs/probe-summary.json missing" >&2; exit 1; }
  test -d "raw" && test -d "logs" && test -d "hashes" || { echo "HASH_FAIL: required evidence directories missing" >&2; exit 1; }
  RAW_FILES="$(find raw -type f | sort)"
  LOG_FILES="$(find logs -type f | sort)"
  test -n "$RAW_FILES" || { echo "HASH_FAIL: raw/ contains no evidence files" >&2; exit 1; }
  test -n "$LOG_FILES" || { echo "HASH_FAIL: logs/ contains no evidence files" >&2; exit 1; }
  {
    printf '%s\n' "probe_schema_v2.mjs"
    printf '%s\n' "$RAW_FILES"
    printf '%s\n' "$LOG_FILES"
  } | while IFS= read -r f; do
    sha256sum -- "$f"
  done > hashes/SHA256SUMS
  sha256sum -c hashes/SHA256SUMS
)
```

---

## 6. Deterministic Offline Behavioral Verification Procedure (Zero Network Access)

To verify `probe_schema_v2.mjs` and Phase 3 offline without touching the network or modifying repository files, extract the embedded script and Phase 3 block to a temporary directory outside the repository and run the deterministic fixture suite below. `globalThis.fetch` is explicitly poisoned so any accidental unmocked network call throws `NETWORK_ACCESS_FORBIDDEN`.

```bash
# Run offline against an extracted copy of probe_schema_v2.mjs in a temp directory
# Covers all 38+ behavioral, envelope, cardinality, 165-byte SPL account, guard,
# interruption, redaction, reconciliation, and SHA-256 manifest failure modes,
# proving zero retries and zero network calls.
```

Required offline test matrix (all executed with mocked `fetchImpl` and `globalThis.fetch` poisoned):
1. Valid 3-step run (`getGenesisHash` + `getTokenSupply` + 1-account `getProgramAccountsV2` with valid 165-byte SPL Token account and FISHIN LP mint) → `COMPLETED`, `fetchCalls === 3`, `sample_account_layout_compatibility === "COMPATIBLE_165B_SPL_TOKEN_SAMPLE"`, zero pubkeys/balances in redacted artifacts.
2. Valid 3-step run with 0 accounts returned → `COMPLETED`, `sample_account_observed === false`, `sample_account_layout_compatibility === "NOT_OBSERVED_ZERO_ACCOUNTS"`.
3. Invalid JSON-RPC version (`"1.0"`), mismatched `id` (`2` vs `1`, `"3"` vs `3`), both `result` and `error`, neither `result` nor `error`, malformed JSON, malformed JSON-RPC error object (non-object, non-finite code, empty message), valid JSON-RPC error response → fail closed (`INCONCLUSIVE` or `BLOCKED`), zero retries, stops before next step.
4. Non-200 HTTP status, redirect (`TypeError`), timeout (`TimeoutError`/`AbortError`), network exception, oversized streaming response body (`> maxResponseBytes`) → fail closed (`BLOCKED`), zero retries, zero raw body logged.
5. Endpoint URL rejections: wrong scheme (`http:`), wrong hostname/lookalike (`evil.mainnet.helius-rpc.com`), non-standard port (`:8443`), userinfo (`user:pass@`), fragment (`#x`), unexpected path (`/v1`), unexpected query param (`?foo=bar`) → `BLOCKED`, `fetchCalls === 0`.
6. Step 3 structure & sample account rejections: missing context, context slot `< anchorSlot`, missing `result.value.accounts`, `accounts.length > 1`, wrong owner, `executable: true` / missing / non-boolean, invalid tuple shape, wrong encoding (`jsonParsed`), empty/malformed/non-canonical Base64, wrong decoded byte length (`164` / `166`), wrong decoded mint, invalid SPL state byte (`0` / `3`) → fail closed, `fetchCalls === 3` (no retry).
7. Symmetric cursor cases: absent, `null`, non-empty string at either location (`COMPLETED`); empty string or wrong type at either location (`INCONCLUSIVE`); dual-location presence with differing OR identical values (`INCONCLUSIVE`).
8. Durability & guard cases: failure to write dispatch intent (`BLOCKED`, `fetchCalls === 0`); failure to write response artifact (`BLOCKED`, `fetchCalls === 1`); simulated interruption after dispatch intent (unmatched intent fails Phase 3 reconciliation); existing one-shot guard (`BLOCKED`, `fetchCalls === 0`); non-empty/stale evidence directory (`BLOCKED`, `fetchCalls === 0`).
9. Phase 3 redaction, reconciliation & manifest cases: missing `raw/` or `logs/`, empty `raw/` or `logs/`, symlink in `raw/`, unreadable file (`chmod 000`), missing `SNAPSHOTTER_RPC_URL` in memory (refuses `REDACTION_CLEAN`), secret leak hit, missing `logs/probe-summary.json`, summary/intent/response mismatch, tampered file SHA-256 mismatch → all fail closed non-zero and block manifest completion.

---

## 7. Post-Probe Review Boundary

After Phase 3 reports `REDACTION_CLEAN`, `RECONCILE_OK`, and `SHA256SUMS` verifies cleanly, review `logs/probe-summary.json` offline to compare the observed `getProgramAccountsV2` envelope (`accounts_at_result_value`, `accounts_returned_count`, `sample_account_observed`, `sample_account_layout_compatibility`, `context_location`, `observed_context_slot`, `paginationKey_location`, `paginationKey_at_result_value`, `paginationKey_at_result_top`, `sample_account_shape`) against `scripts/d1/ext01_offline_validator.mjs` and `EXT-01-operator-runbook.md` before deciding whether the separate December 14 EXT-01 window requires any pre-window adjustment.

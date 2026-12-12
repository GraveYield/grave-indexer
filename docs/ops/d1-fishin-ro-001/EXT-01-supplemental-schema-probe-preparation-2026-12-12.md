# D-1-FISHIN-RO-001-EXT-01 — Supplemental Schema Probe Pre-Execution Preparation & Operator Procedure

- **Record Type:** Local Operational Preparation & Readiness Note (Documentation-Only Draft PR)
- **Status:** `PREPARED — PROBE NOT EXECUTED` (not execution evidence; this PR does not authorize execution and does not amend or expand any owner authorization)
- **Preparation Date:** `2026-12-12` (12 December 2026)
- **Governing Decision:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01` (`docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-supplemental-schema-probe-2026-12-12.md`, merged via PR #44 at `deafeb2f67efece97b5042e2e660b153aa6d0bbd`)
- **Pinned Offline Validator Revision:** `6c71621e3423293c2d2ff8c271aa42477e595a94` (`scripts/d1/ext01_offline_validator.mjs`, SHA-256 `5c42e43e826a352a417e1f36ffd3571d89a2075f4ed9a80e69798333de25339c`)
- **Repository:** `GraveYield/grave-indexer`
- **Designated Operator (operator-asserted metadata):** `sethoshi18` (owner-controlled Termux workspace; hardcoded operator labels in local files are operator-asserted metadata, not cryptographic proof of operator identity)

---

## 1. Authorization Boundary, Lifecycle Semantics & Interpretation Limits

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

### Six-Stage Request Lifecycle Semantics
Every operation separates six distinct lifecycle events so an operator never mistakes a prepared request or dispatch intent for a sent request, or a transport-failure artifact for a provider response:
1. **`prepared` (`raw/<prefix>.prepared.json`):** Canonical sanitized request metadata durably published before the pre-dispatch window recheck. Does **not** prove dispatch.
2. **`dispatch_intent_recorded` (`raw/<prefix>.dispatch-intent.json`):** Durable dispatch-intent artifact published and directory-fsynced immediately before `fetch()`. Does **not** prove the request reached the network or provider; if this write or directory fsync fails, `fetch()` is not called.
3. **`fetch_attempted`:** `true` only once the script actually invokes `fetch()` after dispatch-intent durability succeeds.
4. **`provider_http_response_received`:** `true` **only** when `fetch()` resolves with an actual HTTP response object carrying a numeric HTTP status. Strictly `false` on timeouts, redirect errors, DNS/TCP/TLS transport exceptions, or pre-response aborts.
5. **`outcome_artifact_persisted` (`raw/<prefix>.outcome.redacted.json`):** Durable redacted evidence file published and directory-fsynced after `fetch()` settles. Carries `artifact_type: "provider_response_evidence"` when `provider_http_response_received === true`, or `artifact_type: "transport_failure_evidence"` when `provider_http_response_received === false`.
6. **`outcome`:** Classified as `"OK"`, `"FAILED"`, or `"UNCERTAIN_INTERRUPTED"`. If the process is interrupted after `dispatch_intent_recorded` and before an outcome artifact is persisted, whether the request reached the provider is unknowable; the run remains uncertain/interrupted and must never be automatically retried.

### Terminal Dispositions
- **`COMPLETED`:** All three approved operations (`1 → 2 → 3`) completed inside `[2026-12-13T08:00:00Z, 2026-12-13T08:15:00Z)` with all five lifecycle counters equal to `3`, valid JSON-RPC 2.0 envelopes, verified genesis hash, valid initial supply anchor, recognizable `getProgramAccountsV2` structure (`result.value.accounts` array with cardinality `0` or `1`, valid context slot `>= anchorSlot`, valid symmetric cursor), and — if one account was returned — strict 165-byte SPL Token layout and FISHIN LP mint validation passed. If zero accounts are returned, `sample_account_observed` is `false` and `sample_account_layout_compatibility` is `"NOT_OBSERVED_ZERO_ACCOUNTS"` (an empty sample result, **not** proof of account layout compatibility).
- **`BLOCKED`:** Fail-closed stop triggered by preflight failure, existing/partial one-shot guard, non-empty/stale evidence directory, endpoint validation failure, filesystem durability failure (exclusive link or directory `fsync`), clock/window violation, transport/timeout/redirect/oversized-body/HTTP error, valid JSON-RPC error response, genesis mismatch, invalid initial supply fields, or `observed_context_slot < anchorSlot`.
- **`INCONCLUSIVE`:** Provider HTTP 200 JSON body received within the window, but JSON-RPC 2.0 envelope or error object is malformed, `getProgramAccountsV2` structure is missing/unrecognized, `result.value.accounts` is missing or has cardinality `> 1`, dual-location `paginationKey` is present, cursor type is invalid, or a returned sample account fails strict 165-byte SPL Token / owner / `executable === false` / canonical Base64 / FISHIN LP mint validation.
- **`INTERRUPTED`:** Durable one-shot guard or dispatch intent was recorded, and execution terminated before a corresponding outcome artifact and finalized summary were persisted. Treated as uncertain/blocked requiring explicit owner review; never automatically retried or classified as `COMPLETED`.

### Evidentiary & Interpretation Limitations
- **Narrow probe scope:** A `COMPLETED` one-page schema probe establishes **only** the narrow request acceptance and response-shape facts actually observed on that single page. It **cannot** establish multi-page pagination correctness, cursor stability, enumeration completeness, absence of gaps or duplicates, atomic/consistent snapshot semantics, LP supply reconciliation, or full EXT-01 readiness.
- **Filesystem & local-control limits:** Exclusive creation (`O_CREAT|O_EXCL`), atomic non-overwriting publication (`link(2)`), and file + directory `fsync(2)` require a POSIX filesystem supporting those primitives (e.g., Termux internal `ext4`/`f2fs` `$HOME`, not Android shared FAT/FUSE `/sdcard`). If unsupported, the script fails closed. Local filesystem durability, local UTC timestamps, SHA-256 manifests, and operator-asserted identity labels are local operational controls only — **not** cryptographic proof of operator identity, trusted timestamp authority, or remote provider/response authenticity.

---

## 2. Hardening Controls Summary

1. **Durable one-shot execution guard (`O_CREAT|O_EXCL` + file `fsync` + directory `fsync`):** Atomically creates `$PROBE_GUARD_FILE` outside the repo with `state: "STARTED"`, fsyncs the file and its containing directory before any network-capable operation, and fails closed if the guard exists or if directory `fsync` fails. No reset, force, or retry option exists; removal requires a separate explicit owner decision.
2. **Genuinely atomic non-overwriting publication (`writeJsonAtomicExclusive`):** Writes to a same-directory `"wx"` (`0o600`) temp file, fsyncs and closes it, publishes via kernel-atomic `fs.linkSync(tmp, target)` (which fails with `EEXIST` rather than overwriting an existing target), fsyncs the containing directory, removes the temp name, and fsyncs the containing directory again. Cleans up only the current failed temp file; never deletes or overwrites prior evidence.
3. **Six-stage lifecycle counters & response semantics:** Separately tracks `requests_prepared`, `dispatch_intents_recorded`, `fetch_attempts`, `provider_http_responses_received`, and `outcome_artifacts_persisted`. Never treats dispatch intent as proof of sending, and never sets `provider_http_response_received: true` on transport failures.
4. **Strict 165-byte SPL Token sample account validation:** Validates `owner === TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`, `executable === false`, exact 2-element `[base64String, "base64"]` tuple, non-empty canonical Base64 decoding to `165` bytes, decoded mint `=== CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`, valid 32-byte Base58 `pubkey`, and SPL state `1` or `2`. Records sanitized booleans only (zero pubkeys, balances, or raw account data).
5. **Strengthened Phase 3 summary & orphan-artifact reconciliation:** Validates exact `schema_version`, `decision_id`, `scope_binding`, provider/endpoint metadata, safe relative artifact paths (rejecting absolute paths, `..`, symlinks, and unexpected dirs), exact per-operation lifecycle/artifact agreement, and rejects any orphaned or duplicate files in `raw/`. Includes `logs/probe-summary.json` in `hashes/SHA256SUMS`.
6. **Fresh unique authorization-bound evidence directory:** Uses atomic `mkdir` on a timestamped authorization-bound path; fails closed if any stale files or unexpected entries exist; never cleans prior runs automatically.
7. **Fail-closed redaction scanner:** Requires `raw/` and `logs/` as non-symlink directories, each with at least one regular file; fails on missing dirs, symlinks, unreadable files, traversal errors, or empty dirs; requires in-memory `SNAPSHOTTER_RPC_URL` exact secret-value scanning (refusing `REDACTION_CLEAN` if unavailable); never prints secrets.
8. **Strict shell error propagation:** All shell phases run under `set -euo pipefail`; redaction or reconciliation failures stop immediately and prevent manifest generation.
9. **Hardened endpoint validation & redirect blocking:** Enforces `https:`, exact hostname `mainnet.helius-rpc.com`, port `""`/`"443"`, no userinfo/fragment, path `"/"`, strict query allowlist (`api-key` non-empty if present), and `redirect: "error"`.
10. **Bounded streaming response-body ceiling:** Enforces a `262,144`-byte (`256 KiB`) ceiling incrementally via `content-length` pre-check and `res.body.getReader()`, cancelling/aborting on overflow without logging raw body content.
11. **Full JSON-RPC 2.0 envelope & error object validation:** Enforces plain object, `jsonrpc === "2.0"`, exact matching `id`, mutually exclusive `result`/`error`, and non-array error object with finite numeric `code` and non-empty string `message` (sanitized before recording).
12. **Strict `limit: 1` cardinality & symmetric `paginationKey` validation:** Requires `result.value.accounts` array (`length <= 1`; `0` explicitly labeled `NOT_OBSERVED_ZERO_ACCOUNTS`); validates `paginationKey` at both `result.value.paginationKey` and `result.paginationKey` and unconditionally rejects dual-location presence (`INCONCLUSIVE`).
13. **Clock, runtime & repository preflight:** Zero-network UTC clock check, Node.js API + atomic `link`/`fsync` filesystem preflight, and strict Git/pinned-validator SHA-256 capture with `operator_asserted_identity`.
14. **Auditable, self-contained offline verification (§6):** Embeds the complete offline behavioral fixture suite (`offline_behavioral_tests.mjs`) directly in this document, alongside its exact SHA-256 digest and sanitized execution transcript.

---

## 3. Phase 1 — Local-Only Preparation & Preflight (Before `2026-12-13 16:00 PHT`, Zero Network Calls)

### 3.1 Operator UTC Clock Check (Manual Verification Required)
1. Verify Android/Termux **Automatic date & time** is enabled, or independently cross-check device UTC time against a reference UTC source.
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

if [ -e "$PROBE_GUARD_FILE" ]; then
  echo "BLOCKED: One-shot guard already exists at $PROBE_GUARD_FILE" >&2
  echo "Inspect read-only with: cat \"$PROBE_GUARD_FILE\"" >&2
  echo "Do NOT delete or reset without a separate explicit owner decision." >&2
  exit 1
fi

mkdir "$PROBE_DIR"
mkdir "$PROBE_DIR/raw" "$PROBE_DIR/logs" "$PROBE_DIR/hashes"
chmod 700 "$PROBE_DIR" "$PROBE_DIR/raw" "$PROBE_DIR/logs" "$PROBE_DIR/hashes"

echo "FRESH_PROBE_DIR_READY=$PROBE_DIR"
```

- **Read-only guard inspection:** `cat "$PROBE_GUARD_FILE"`.
- **Preserving prior partial attempts:** Never delete or clean earlier `$PROBE_DIR` directories automatically; leave them intact under `$HOME/ext01-evidence/` for owner inspection. Removing or resetting `$PROBE_GUARD_FILE` requires a separate explicit owner decision.

### 3.3 Strict Runtime, Filesystem Durability & Repository Preflight Capture (Zero Network Calls)

```bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-$HOME/grave-indexer}"
EXPECTED_VALIDATOR_COMMIT="6c71621e3423293c2d2ff8c271aa42477e595a94"
EXPECTED_PR44_COMMIT="deafeb2f67efece97b5042e2e660b153aa6d0bbd"
EXPECTED_VALIDATOR_SHA256="5c42e43e826a352a417e1f36ffd3571d89a2075f4ed9a80e69798333de25339c"

# 1. Verify Node.js runtime APIs AND filesystem exclusive link + directory fsync support on PROBE_EVIDENCE_ROOT
node -e '
const fs = require("node:fs");
const path = require("node:path");
const root = process.env.PROBE_EVIDENCE_ROOT;
if (!root) { console.error("RUNTIME_PREFLIGHT_BLOCKED: PROBE_EVIDENCE_ROOT unset"); process.exit(1); }
const reqs = [
  ["fetch", typeof globalThis.fetch === "function"],
  ["AbortController", typeof globalThis.AbortController === "function"],
  ["AbortSignal.timeout", typeof globalThis.AbortSignal !== "undefined" && typeof globalThis.AbortSignal.timeout === "function"],
  ["ReadableStream", typeof globalThis.ReadableStream === "function"],
  ["Response", typeof globalThis.Response === "function"],
];
for (const [name, ok] of reqs) {
  if (!ok) { console.error(`RUNTIME_PREFLIGHT_BLOCKED: missing ${name}`); process.exit(1); }
}
const sig = AbortSignal.timeout(1000);
if (!sig || typeof sig.aborted !== "boolean") {
  console.error("RUNTIME_PREFLIGHT_BLOCKED: invalid AbortSignal.timeout()");
  process.exit(1);
}
const tmpDir = fs.mkdtempSync(path.join(root, ".fs-preflight-"));
try {
  const tmpFile = path.join(tmpDir, "a.tmp");
  const finalFile = path.join(tmpDir, "a.json");
  const fd = fs.openSync(tmpFile, "wx", 0o600);
  fs.writeFileSync(fd, "{\"ok\":true}\n", "utf8");
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  fs.linkSync(tmpFile, finalFile);
  const dirFd1 = fs.openSync(tmpDir, "r");
  try { fs.fsyncSync(dirFd1); } finally { fs.closeSync(dirFd1); }
  fs.unlinkSync(tmpFile);
  const dirFd2 = fs.openSync(tmpDir, "r");
  try { fs.fsyncSync(dirFd2); } finally { fs.closeSync(dirFd2); }
  const res = new Response("ok");
  if (!res.body || typeof res.body.getReader !== "function") {
    throw new Error("Response.body.getReader unavailable");
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
console.log(`RUNTIME_AND_FS_PREFLIGHT_OK node=${process.version}`);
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

# 3. Record non-secret environment metadata exclusively (no overwrite)
test ! -e "$PROBE_DIR/logs/env-versions.txt" || { echo "BLOCKED: env-versions.txt already exists" >&2; exit 1; }
(
  set -C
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
  } > "$PROBE_DIR/logs/env-versions.txt"
)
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
  SUMMARY_SCHEMA_VERSION: "ext01-schema-probe-summary-v3",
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

export function fsyncDirectory(dirPath) {
  let dirFd = null;
  try {
    dirFd = fs.openSync(dirPath, "r");
    fs.fsyncSync(dirFd);
  } finally {
    if (dirFd !== null) {
      try { fs.closeSync(dirFd); } catch {}
    }
  }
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

/**
 * Genuinely atomic, non-overwriting JSON publication:
 * 1. Create temp file exclusively ("wx", 0o600) in the same directory.
 * 2. Write complete JSON, fsync(file), close(file).
 * 3. Publish via kernel-atomic link(tmp, target) — fails with EEXIST if target exists (never overwrites).
 * 4. fsync(containing directory) so target directory entry is durable.
 * 5. unlink(tmp) and fsync(containing directory) again.
 * Cleans up only the current failed temp file; never modifies or deletes any existing target.
 */
export function writeJsonAtomicExclusive(filePath, obj, deps = {}) {
  const fsyncDir = deps.fsyncDir ?? fsyncDirectory;
  const linkFn = deps.linkSync ?? fs.linkSync;
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tmpPath = path.join(dir, `.${base}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`);
  const payload = JSON.stringify(obj, null, 2) + "\n";
  let fd = null;
  let linked = false;
  try {
    fd = fs.openSync(tmpPath, "wx", 0o600);
    fs.writeFileSync(fd, payload, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    linkFn(tmpPath, filePath);
    linked = true;
    fsyncDir(dir);
    fs.unlinkSync(tmpPath);
    fsyncDir(dir);
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    if (!linked) {
      try { fs.unlinkSync(tmpPath); } catch {}
    } else {
      // Target entry was linked; attempt only temp-name cleanup without ever touching filePath
      try { fs.unlinkSync(tmpPath); } catch {}
    }
    throw err;
  }
}

/**
 * Atomically acquire durable one-shot guard via O_CREAT|O_EXCL, fsync(file),
 * and fsync(containing directory). Never deletes or resets an existing or partial guard.
 */
export function acquireOneShotGuard(guardPath, meta, deps = {}) {
  const fsyncDir = deps.fsyncDir ?? fsyncDirectory;
  let fd = null;
  let created = false;
  try {
    fd = fs.openSync(guardPath, "wx", 0o600);
    created = true;
    const record = {
      state: "STARTED",
      decision_id: PROBE_CONSTANTS.DECISION_ID,
      scope_binding: PROBE_CONSTANTS.SCOPE_BINDING,
      operator_asserted_identity: PROBE_CONSTANTS.OPERATOR_ASSERTED_IDENTITY,
      started_timestamp_utc: meta.startedUtc,
      run_dir_name: meta.runDirName,
      script_sha256: meta.scriptSha256,
      durability_scope: "local_posix_file_and_dir_fsync_not_cryptographic_proof",
      reset_policy: "Removal or reset requires a separate explicit owner decision.",
    };
    fs.writeFileSync(fd, JSON.stringify(record, null, 2) + "\n", "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fsyncDir(path.dirname(guardPath));
    return { ok: true, record };
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    if (!created && err && err.code === "EEXIST") {
      return { ok: false, reason: "one_shot_guard_already_exists" };
    }
    if (created) {
      // Leave guard file intact on disk so subsequent attempts fail closed
      return { ok: false, reason: `one_shot_guard_durability_failed(${err?.code || "error"})` };
    }
    return { ok: false, reason: `one_shot_guard_create_failed(${err?.code || "error"})` };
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
  const fsyncDir = options.fsyncDir ?? fsyncDirectory;
  const writeArtifact =
    options.writeArtifact ?? ((fp, obj) => writeJsonAtomicExclusive(fp, obj, { fsyncDir }));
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

  const guardResult = acquireOneShotGuard(
    guardPath,
    {
      startedUtc: new Date(startMs).toISOString(),
      runDirName: path.basename(outDir),
      scriptSha256,
    },
    { fsyncDir }
  );
  if (!guardResult.ok) {
    return {
      exitCode: 1,
      disposition: "BLOCKED",
      stop_reason: `One-shot guard acquisition failed: ${guardResult.reason}`,
      summary: null,
    };
  }

  const summary = {
    schema_version: PROBE_CONSTANTS.SUMMARY_SCHEMA_VERSION,
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    scope_binding: PROBE_CONSTANTS.SCOPE_BINDING,
    operator_asserted_identity: PROBE_CONSTANTS.OPERATOR_ASSERTED_IDENTITY,
    clock_authority: "local_device_clock_untrusted_timestamp_authority",
    durability_scope: "local_posix_file_and_dir_fsync_not_cryptographic_proof",
    guard_file_name: path.basename(guardPath),
    script_sha256: scriptSha256,
    provider: "helius",
    endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
    endpoint_protocol: endpointCheck.protocol,
    endpoint_hostname: endpointCheck.hostname,
    endpoint_port: endpointCheck.port_normalized,
    window_utc: { start: PROBE_CONSTANTS.WINDOW_START_UTC, end: PROBE_CONSTANTS.WINDOW_END_UTC },
    requests_prepared: 0,
    dispatch_intents_recorded: 0,
    fetch_attempts: 0,
    provider_http_responses_received: 0,
    outcome_artifacts_persisted: 0,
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
      fetch_attempted: false,
      provider_http_response_received: false,
      outcome_artifact_persisted: false,
      outcome: "UNCERTAIN_INTERRUPTED",
      prepared_file: `raw/${filePrefix}.prepared.json`,
      dispatch_intent_file: `raw/${filePrefix}.dispatch-intent.json`,
      outcome_file: `raw/${filePrefix}.outcome.redacted.json`,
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
      return { fatal: finalize("BLOCKED", `${stepKey}: prepare timestamp precedes prior settlement timestamp`) };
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

    const dispatchMs = nowMs();
    const dispatchWindowErr = checkWindowMs(dispatchMs, `${stepKey}.dispatch`);
    if (dispatchWindowErr) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", dispatchWindowErr) };
    }
    if (dispatchMs < prepMs) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: dispatch-intent timestamp precedes prepare timestamp`) };
    }
    const remainingMs = PROBE_CONSTANTS.WINDOW_END_MS - dispatchMs - PROBE_CONSTANTS.WINDOW_SAFETY_MARGIN_MS;
    if (remainingMs < PROBE_CONSTANTS.MIN_DISPATCH_BUDGET_MS) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: insufficient remaining window budget before 08:15:00Z`) };
    }
    const timeoutMs = Math.min(PROBE_CONSTANTS.MAX_REQUEST_TIMEOUT_MS, remainingMs);
    const dispatchUtc = new Date(dispatchMs).toISOString();

    // Durable dispatch-intent record (file + dir fsync) MUST succeed before fetch() is called.
    // Recording dispatch intent does NOT prove that a request was sent.
    try {
      writeArtifact(path.join(rawDir, `${filePrefix}.dispatch-intent.json`), {
        artifact_type: "dispatch_intent",
        proves_dispatch: false,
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
      summary.dispatch_intents_recorded += 1;
    } catch (err) {
      opRecord.outcome = "FAILED";
      return { fatal: finalize("BLOCKED", `${stepKey}: failed to persist durable dispatch intent (${err?.code || "write_error"})`) };
    }

    let providerHttpResponseReceived = false;
    let httpStatus = null;
    let parsed = null;
    let respBytes = null;
    let settledMs = null;
    let settledUtc = null;
    let transportError = null;

    const controller = new AbortController();
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const onTimeoutAbort = () => controller.abort(timeoutSignal.reason);
    timeoutSignal.addEventListener("abort", onTimeoutAbort, { once: true });

    opRecord.fetch_attempted = true;
    summary.fetch_attempts += 1;

    try {
      const res = await fetchImpl(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "error",
        signal: controller.signal,
      });
      if (res && typeof res.status === "number" && Number.isInteger(res.status)) {
        providerHttpResponseReceived = true;
        httpStatus = res.status;
        opRecord.provider_http_response_received = true;
        summary.provider_http_responses_received += 1;
      }
      const bodyResult = await readBoundedResponseText(res, maxResponseBytes, controller);
      respBytes = bodyResult.byteLength;
      settledMs = nowMs();
      settledUtc = new Date(settledMs).toISOString();
      try {
        parsed = JSON.parse(bodyResult.text);
      } catch {
        parsed = null;
      }
    } catch (err) {
      settledMs = nowMs();
      settledUtc = new Date(settledMs).toISOString();
      if (err && typeof err.observedBytes === "number") respBytes = err.observedBytes;
      transportError = classifyTransportError(err);
    } finally {
      timeoutSignal.removeEventListener("abort", onTimeoutAbort);
    }

    let timingError = null;
    if (settledMs < dispatchMs) {
      timingError = `${stepKey}: settlement timestamp (${settledUtc}) precedes dispatch-intent timestamp (${dispatchUtc})`;
    } else {
      const respWindowErr = checkWindowMs(settledMs, `${stepKey}.settled`);
      if (respWindowErr) timingError = respWindowErr;
    }
    lastRespMs = settledMs;

    return {
      fatal: null,
      opRecord,
      ok: transportError === null,
      providerHttpResponseReceived,
      transportError,
      httpStatus,
      respBytes,
      parsed,
      prepUtc,
      dispatchUtc,
      settledUtc,
      timeoutMs,
      timingError,
    };
  }

  function persistOutcomeArtifact(opRecord, filePrefix, providerHttpResponseReceived, data) {
    const artifactType = providerHttpResponseReceived ? "provider_response_evidence" : "transport_failure_evidence";
    try {
      writeArtifact(path.join(rawDir, `${filePrefix}.outcome.redacted.json`), {
        artifact_type: artifactType,
        provider_http_response_received: providerHttpResponseReceived,
        ...data,
      });
      opRecord.outcome_artifact_persisted = true;
      summary.outcome_artifacts_persisted += 1;
      return null;
    } catch (err) {
      opRecord.outcome = "UNCERTAIN_INTERRUPTED";
      return finalize("BLOCKED", `${opRecord.step_key}: failed to persist outcome artifact (${err?.code || "write_error"})`);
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

  const s1Env = s1.providerHttpResponseReceived ? validateJsonRpcEnvelope(s1.parsed, 1) : null;
  const s1RpcErr = s1Env?.has_error ? sanitizeRpcError(s1.parsed?.error) : null;
  const s1Result = s1Env?.valid && s1Env.has_result ? s1.parsed.result : null;
  const s1GenesisMatched = s1Result === PROBE_CONSTANTS.EXPECTED_GENESIS;
  const s1Outcome =
    !s1.timingError && s1.ok && s1.providerHttpResponseReceived && s1.httpStatus === 200 && s1.parsed && s1Env?.valid && !s1RpcErr && s1GenesisMatched
      ? "OK"
      : "FAILED";
  s1.opRecord.outcome = s1Outcome;

  const s1WriteErr = persistOutcomeArtifact(s1.opRecord, "01_genesis_hash", s1.providerHttpResponseReceived, {
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    operation_sequence: 1,
    jsonrpc_id: 1,
    method: "getGenesisHash",
    prepared_timestamp_utc: s1.prepUtc,
    dispatch_intent_timestamp_utc: s1.dispatchUtc,
    settled_timestamp_utc: s1.settledUtc,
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
  if (!s1.providerHttpResponseReceived || s1.httpStatus !== 200 || !s1.parsed) {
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

  const s2Env = s2.providerHttpResponseReceived ? validateJsonRpcEnvelope(s2.parsed, 2) : null;
  const s2RpcErr = s2Env?.has_error ? sanitizeRpcError(s2.parsed?.error) : null;
  const s2Result = s2Env?.valid && s2Env.has_result ? s2.parsed.result : null;
  const anchorSlot = s2Result?.context?.slot;
  const amountRaw = s2Result?.value?.amount;
  const decimals = s2Result?.value?.decimals;
  const validSlot = Number.isSafeInteger(anchorSlot) && anchorSlot > 0;
  const validAmount = typeof amountRaw === "string" && /^\d+$/.test(amountRaw);
  const validDecimals = Number.isSafeInteger(decimals) && decimals >= 0 && decimals <= 255;
  const s2Outcome =
    !s2.timingError && s2.ok && s2.providerHttpResponseReceived && s2.httpStatus === 200 && s2.parsed && s2Env?.valid && !s2RpcErr && validSlot && validAmount && validDecimals
      ? "OK"
      : "FAILED";
  s2.opRecord.outcome = s2Outcome;

  const s2WriteErr = persistOutcomeArtifact(s2.opRecord, "02_initial_supply", s2.providerHttpResponseReceived, {
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    operation_sequence: 2,
    jsonrpc_id: 2,
    method: "getTokenSupply",
    prepared_timestamp_utc: s2.prepUtc,
    dispatch_intent_timestamp_utc: s2.dispatchUtc,
    settled_timestamp_utc: s2.settledUtc,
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
  if (!s2.providerHttpResponseReceived || s2.httpStatus !== 200 || !s2.parsed) {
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

  const s3Env = s3.providerHttpResponseReceived ? validateJsonRpcEnvelope(s3.parsed, 3) : null;
  const s3RpcErr = s3Env?.has_error ? sanitizeRpcError(s3.parsed?.error) : null;
  const { observed, structureIssues, slotBelowAnchor } =
    s3Env?.valid && s3Env.has_result
      ? evaluateGpaV2Result(s3.parsed.result, anchorSlot)
      : { observed: null, structureIssues: [], slotBelowAnchor: false };

  const s3Outcome =
    !s3.timingError &&
    s3.ok &&
    s3.providerHttpResponseReceived &&
    s3.httpStatus === 200 &&
    s3.parsed &&
    s3Env?.valid &&
    !s3RpcErr &&
    !slotBelowAnchor &&
    observed &&
    structureIssues.length === 0
      ? "OK"
      : "FAILED";
  s3.opRecord.outcome = s3Outcome;

  const s3WriteErr = persistOutcomeArtifact(s3.opRecord, "03_gpa_v2_page1", s3.providerHttpResponseReceived, {
    decision_id: PROBE_CONSTANTS.DECISION_ID,
    operation_sequence: 3,
    jsonrpc_id: 3,
    method: "getProgramAccountsV2",
    prepared_timestamp_utc: s3.prepUtc,
    dispatch_intent_timestamp_utc: s3.dispatchUtc,
    settled_timestamp_utc: s3.settledUtc,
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
  if (!s3.providerHttpResponseReceived || s3.httpStatus !== 200 || !s3.parsed) {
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
          requests_prepared: res.summary?.requests_prepared ?? 0,
          dispatch_intents_recorded: res.summary?.dispatch_intents_recorded ?? 0,
          fetch_attempts: res.summary?.fetch_attempts ?? 0,
          provider_http_responses_received: res.summary?.provider_http_responses_received ?? 0,
          outcome_artifacts_persisted: res.summary?.outcome_artifacts_persisted ?? 0,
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
test ! -e "$PROBE_DIR/logs/script-sha256.txt" || { echo "BLOCKED: script-sha256.txt already exists" >&2; exit 1; }
(set -C; sha256sum "$PROBE_DIR/probe_schema_v2.mjs" > "$PROBE_DIR/logs/script-sha256.txt")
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

## 5. Phase 3 — Fail-Closed Post-Probe Redaction Scan, Strict Summary Reconciliation & SHA-256 Manifest (Local Only)

All three steps execute inside a single `set -euo pipefail` subshell. Any redaction failure, schema/binding mismatch, orphaned/duplicate artifact, path-traversal attempt, or missing/empty directory stops immediately and blocks manifest generation.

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
    try { entries = fs.readdirSync(dirPath, { withFileTypes: true }); } catch {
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

  # 2. Strict probe-summary.json schema, lifecycle & orphan-artifact reconciliation verifier
  node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const root = process.env.PROBE_DIR;
  const rawRoot = path.join(root, "raw");
  const rawRootReal = fs.realpathSync(rawRoot);
  const summaryPath = path.join(root, "logs", "probe-summary.json");

  function fail(msg) {
    console.error(`RECONCILE_FAIL: ${msg}`);
    process.exit(1);
  }

  let st;
  try { st = fs.lstatSync(summaryPath); } catch { fail("logs/probe-summary.json missing"); }
  if (!st.isFile() || st.isSymbolicLink()) fail("logs/probe-summary.json is not a regular file");

  let summary;
  try { summary = JSON.parse(fs.readFileSync(summaryPath, "utf8")); } catch { fail("logs/probe-summary.json is invalid JSON"); }

  if (!summary || typeof summary !== "object" || Array.isArray(summary)) fail("probe-summary.json must be a JSON object");
  if (summary.schema_version !== "ext01-schema-probe-summary-v3") fail("invalid schema_version");
  if (summary.decision_id !== "D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01") fail("invalid decision_id");
  if (summary.scope_binding !== "helius:mainnet-beta:finalized:getGenesisHash+getTokenSupply+getProgramAccountsV2(limit=1,cursor=omitted)") {
    fail("invalid scope_binding");
  }
  if (summary.provider !== "helius" || summary.endpoint_secret_ref !== "SNAPSHOTTER_RPC_URL" ||
      summary.endpoint_protocol !== "https:" || summary.endpoint_hostname !== "mainnet.helius-rpc.com" ||
      summary.endpoint_port !== "443") {
    fail("invalid provider or endpoint identity metadata");
  }
  const validDispositions = new Set(["COMPLETED", "BLOCKED", "INCONCLUSIVE", "INTERRUPTED"]);
  if (!validDispositions.has(summary.disposition)) fail("invalid disposition");
  if (!Array.isArray(summary.operations) || summary.operations.length > 3) fail("invalid operations array");
  const requiredCounters = [
    "requests_prepared",
    "dispatch_intents_recorded",
    "fetch_attempts",
    "provider_http_responses_received",
    "outcome_artifacts_persisted",
  ];
  for (const ck of requiredCounters) {
    if (typeof summary[ck] !== "number" || !Number.isSafeInteger(summary[ck]) || summary[ck] < 0) {
      fail(`invalid non-negative integer counter: ${ck}`);
    }
  }

  function validateSafeRawRelPath(rel) {
    if (typeof rel !== "string" || rel.length === 0) fail("empty artifact path");
    if (path.isAbsolute(rel) || rel.includes("\\") || rel.includes("..")) fail(`unsafe artifact path: ${rel}`);
    const parts = rel.split("/");
    if (parts.length !== 2 || parts[0] !== "raw" || parts[1].length === 0 || parts[1] === "." || parts[1] === "..") {
      fail(`artifact path outside raw/: ${rel}`);
    }
    const full = path.join(root, rel);
    let fst;
    try { fst = fs.lstatSync(full); } catch { fail(`missing referenced artifact: ${rel}`); }
    if (!fst.isFile() || fst.isSymbolicLink()) fail(`referenced artifact is not a regular file: ${rel}`);
    const real = fs.realpathSync(full);
    if (path.dirname(real) !== rawRootReal) fail(`symlink or path escape detected: ${rel}`);
    return full;
  }

  const expectedMethods = { 1: "getGenesisHash", 2: "getTokenSupply", 3: "getProgramAccountsV2" };
  const validOutcomes = new Set(["OK", "FAILED", "UNCERTAIN_INTERRUPTED"]);
  const expectedRawFiles = new Set();
  let cPrepared = 0, cIntent = 0, cFetch = 0, cHttpResp = 0, cOutcome = 0;

  const booleanFlags = [
    "prepared",
    "dispatch_intent_recorded",
    "fetch_attempted",
    "provider_http_response_received",
    "outcome_artifact_persisted",
  ];
  for (let i = 0; i < summary.operations.length; i++) {
    const op = summary.operations[i];
    const seq = i + 1;
    if (!op || typeof op !== "object" || Array.isArray(op)) fail(`invalid non-array operation object at index ${i}`);
    if (typeof op.step_key !== "string" || op.step_key.length === 0) fail(`invalid step_key at index ${i}`);
    if (typeof op.operation_sequence !== "number" || !Number.isSafeInteger(op.operation_sequence) || op.operation_sequence !== seq) {
      fail(`out-of-order or invalid operation_sequence at index ${i}`);
    }
    if (typeof op.jsonrpc_id !== "number" || !Number.isSafeInteger(op.jsonrpc_id) || op.jsonrpc_id !== seq || op.method !== expectedMethods[seq]) {
      fail(`method/id mismatch at sequence ${seq}`);
    }
    for (const fk of booleanFlags) {
      if (typeof op[fk] !== "boolean") fail(`lifecycle flag ${fk} must be boolean at sequence ${seq}`);
    }
    if (typeof op.outcome !== "string" || !validOutcomes.has(op.outcome)) fail(`invalid outcome at sequence ${seq}`);

    if (op.dispatch_intent_recorded && !op.prepared) fail(`dispatch_intent without prepared at sequence ${seq}`);
    if (op.fetch_attempted && !op.dispatch_intent_recorded) fail(`fetch_attempted without dispatch_intent at sequence ${seq}`);
    if (op.outcome_artifact_persisted && !op.fetch_attempted) fail(`outcome_artifact without fetch_attempted at sequence ${seq}`);
    if (op.outcome_artifact_persisted && !op.dispatch_intent_recorded) fail(`outcome_artifact without dispatch_intent at sequence ${seq}`);
    if (op.outcome_artifact_persisted && !op.prepared) fail(`outcome_artifact without prepared at sequence ${seq}`);
    if (op.provider_http_response_received && !op.fetch_attempted) fail(`provider_http_response without fetch_attempted at sequence ${seq}`);
    if (op.provider_http_response_received && !op.outcome_artifact_persisted) fail(`provider_http_response without outcome_artifact at sequence ${seq}`);
    if (op.dispatch_intent_recorded && !op.outcome_artifact_persisted && op.outcome !== "UNCERTAIN_INTERRUPTED") {
      fail(`unmatched dispatch intent must have UNCERTAIN_INTERRUPTED outcome at sequence ${seq}`);
    }

    if (op.prepared) {
      cPrepared++;
      const full = validateSafeRawRelPath(op.prepared_file);
      if (expectedRawFiles.has(op.prepared_file)) fail(`duplicate prepared_file reference: ${op.prepared_file}`);
      expectedRawFiles.add(op.prepared_file);
      const doc = JSON.parse(fs.readFileSync(full, "utf8"));
      if (doc.artifact_type !== "prepared_request" || doc.decision_id !== summary.decision_id ||
          doc.operation_sequence !== seq || doc.jsonrpc_id !== seq || doc.method !== op.method) {
        fail(`prepared artifact metadata mismatch at sequence ${seq}`);
      }
    }
    if (op.dispatch_intent_recorded) {
      cIntent++;
      const full = validateSafeRawRelPath(op.dispatch_intent_file);
      if (expectedRawFiles.has(op.dispatch_intent_file)) fail(`duplicate dispatch_intent_file reference: ${op.dispatch_intent_file}`);
      expectedRawFiles.add(op.dispatch_intent_file);
      const doc = JSON.parse(fs.readFileSync(full, "utf8"));
      if (doc.artifact_type !== "dispatch_intent" || doc.state !== "DISPATCH_INTENT_RECORDED" ||
          doc.decision_id !== summary.decision_id || doc.operation_sequence !== seq ||
          doc.jsonrpc_id !== seq || doc.method !== op.method) {
        fail(`dispatch-intent artifact metadata mismatch at sequence ${seq}`);
      }
    }
    if (op.fetch_attempted) cFetch++;
    if (op.provider_http_response_received) cHttpResp++;
    if (op.outcome_artifact_persisted) {
      cOutcome++;
      const full = validateSafeRawRelPath(op.outcome_file);
      if (expectedRawFiles.has(op.outcome_file)) fail(`duplicate outcome_file reference: ${op.outcome_file}`);
      expectedRawFiles.add(op.outcome_file);
      const doc = JSON.parse(fs.readFileSync(full, "utf8"));
      if (doc.decision_id !== summary.decision_id || doc.operation_sequence !== seq ||
          doc.jsonrpc_id !== seq || doc.method !== op.method || doc.outcome !== op.outcome ||
          doc.provider_http_response_received !== op.provider_http_response_received) {
        fail(`outcome artifact metadata mismatch at sequence ${seq}`);
      }
      if (op.provider_http_response_received) {
        if (doc.artifact_type !== "provider_response_evidence" || !Number.isInteger(doc.http_status)) {
          fail(`provider response artifact invalid at sequence ${seq}`);
        }
      } else {
        if (doc.artifact_type !== "transport_failure_evidence" || doc.http_status !== null) {
          fail(`transport failure artifact invalid or misclassified as provider response at sequence ${seq}`);
        }
      }
    }
  }

  // Verify top-level lifecycle counters match operations exactly
  if (summary.requests_prepared !== cPrepared ||
      summary.dispatch_intents_recorded !== cIntent ||
      summary.fetch_attempts !== cFetch ||
      summary.provider_http_responses_received !== cHttpResp ||
      summary.outcome_artifacts_persisted !== cOutcome) {
    fail("summary lifecycle counters do not match operations");
  }

  // Detect any orphaned, duplicate, or unexpected files in raw/
  const diskRawEntries = fs.readdirSync(rawRoot, { withFileTypes: true });
  const diskRawRel = new Set();
  for (const e of diskRawEntries) {
    if (e.isSymbolicLink() || !e.isFile()) fail(`unexpected non-regular entry in raw/: ${e.name}`);
    const rel = `raw/${e.name}`;
    diskRawRel.add(rel);
    if (!expectedRawFiles.has(rel)) fail(`orphaned or unreferenced artifact in raw/: ${rel}`);
  }
  for (const rel of expectedRawFiles) {
    if (!diskRawRel.has(rel)) fail(`expected artifact missing from raw/: ${rel}`);
  }

  if (summary.disposition === "COMPLETED") {
    if (summary.operations.length !== 3 || cPrepared !== 3 || cIntent !== 3 || cFetch !== 3 || cHttpResp !== 3 || cOutcome !== 3) {
      fail("COMPLETED requires all 3 operations with complete lifecycle artifacts");
    }
    if (!summary.operations.every((op) => op.outcome === "OK")) {
      fail("COMPLETED requires all 3 operation outcomes to be OK");
    }
  }

  console.log(`RECONCILE_OK disposition=${summary.disposition} prepared=${cPrepared} intents=${cIntent} fetch=${cFetch} http_resp=${cHttpResp} outcomes=${cOutcome}`);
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

## 6. Auditable Offline Behavioral Verification Suite (Zero Network Access)

To keep PR #45 strictly one-file-only while making offline verification independently reproducible, the complete fixture suite is embedded below (`offline_behavioral_tests.mjs`). An independent reviewer can extract `probe_schema_v2.mjs`, the Phase 3 subshell, and `offline_behavioral_tests.mjs` from this document into a temporary directory outside the repository and run the suite with `globalThis.fetch` poisoned to throw `NETWORK_ACCESS_FORBIDDEN`.

### 6.1 Embedded Offline Fixture Suite (`offline_behavioral_tests.mjs`)

```javascript
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Poison globalThis.fetch to guarantee zero accidental network access
globalThis.fetch = () => {
  throw new Error("NETWORK_ACCESS_FORBIDDEN");
};

const scriptPath = process.argv[2];
const phase3Path = process.argv[3];
const mod = await import(pathToFileURL(scriptPath).href);
const {
  PROBE_CONSTANTS,
  decodeBase58,
  validateEndpointUrl,
  runProbe,
  writeJsonAtomicExclusive,
  acquireOneShotGuard,
} = mod;

const DUMMY_KEY_PARAM = ["api", "key"].join("-");
const DUMMY_TOKEN = ["fixture", "placeholder", "000"].join("_");
const VALID_URL = `https://mainnet.helius-rpc.com/?${DUMMY_KEY_PARAM}=${DUMMY_TOKEN}`;
const IN_WINDOW_BASE_MS = Date.parse("2026-12-13T08:01:00.000Z");

function makeValidSplTokenBase64({ mint = PROBE_CONSTANTS.FISHIN_LP_MINT, size = 165, stateByte = 1 } = {}) {
  const buf = Buffer.alloc(size, 0);
  const mintBytes = decodeBase58(mint);
  if (mintBytes && size >= 32) Buffer.from(mintBytes).copy(buf, 0, 0, Math.min(32, mintBytes.length));
  if (size >= 64) buf.fill(0x22, 32, 64);
  if (size >= 72) buf.writeBigUInt64LE(5000000n, 64);
  if (size >= 109) buf[108] = stateByte;
  return buf.toString("base64");
}

function makeSampleAccount(overrides = {}) {
  const base = {
    pubkey: PROBE_CONSTANTS.FISHIN_LP_MINT,
    account: {
      owner: PROBE_CONSTANTS.SPL_TOKEN_PROGRAM,
      executable: false,
      lamports: 2039280,
      data: [makeValidSplTokenBase64(), "base64"],
    },
  };
  return {
    ...base,
    ...overrides,
    account:
      overrides.account === undefined
        ? base.account
        : overrides.account === null
          ? null
          : { ...base.account, ...overrides.account },
  };
}

function makeStreamResponse(bodyText, { status = 200, headers = {} } = {}) {
  const bytes = Buffer.from(bodyText, "utf8");
  const hdrMap = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const stream = new ReadableStream({
    start(controller) {
      const mid = Math.floor(bytes.length / 2);
      if (mid > 0) controller.enqueue(bytes.subarray(0, mid));
      controller.enqueue(bytes.subarray(mid));
      controller.close();
    },
  });
  return {
    status,
    headers: { get: (k) => hdrMap.get(k.toLowerCase()) ?? null },
    body: stream,
    text: async () => bodyText,
  };
}

function chmodTree(p) {
  try {
    fs.chmodSync(p, 0o700);
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const full = path.join(p, e.name);
      if (e.isDirectory()) chmodTree(full);
      else if (!e.isSymbolicLink()) try { fs.chmodSync(full, 0o600); } catch {}
    }
  } catch {}
}

function mkRunEnv() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "ext01-test-"));
  const probeDir = path.join(base, "run");
  fs.mkdirSync(path.join(probeDir, "raw"), { recursive: true });
  fs.mkdirSync(path.join(probeDir, "logs"), { recursive: true });
  fs.mkdirSync(path.join(probeDir, "hashes"), { recursive: true });
  fs.copyFileSync(scriptPath, path.join(probeDir, "probe_schema_v2.mjs"));
  const guardPath = path.join(base, ".guard.json");
  return { base, probeDir, guardPath, cleanup: () => { chmodTree(base); fs.rmSync(base, { recursive: true, force: true }); } };
}

const validStep1 = () => makeStreamResponse(JSON.stringify({ jsonrpc: "2.0", id: 1, result: PROBE_CONSTANTS.EXPECTED_GENESIS }));
const validStep2 = (slot = 300000000) => makeStreamResponse(JSON.stringify({ jsonrpc: "2.0", id: 2, result: { context: { slot }, value: { amount: "1000000", decimals: 6 } } }));
const validStep3 = (overrides = {}) => makeStreamResponse(JSON.stringify({ jsonrpc: "2.0", id: 3, result: { context: { slot: 300000005 }, value: { accounts: [makeSampleAccount()], paginationKey: null }, ...overrides } }));

function runPhase3(probeDir, envOverrides = {}) {
  const env = { ...process.env, PROBE_DIR: probeDir, SNAPSHOTTER_RPC_URL: VALID_URL, ...envOverrides };
  if (envOverrides.SNAPSHOTTER_RPC_URL === undefined && Object.prototype.hasOwnProperty.call(envOverrides, "SNAPSHOTTER_RPC_URL")) {
    delete env.SNAPSHOTTER_RPC_URL;
  }
  return spawnSync("bash", [phase3Path], { env, encoding: "utf8" });
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
}

async function runWithResponses(responses, extraOpts = {}) {
  const env = mkRunEnv();
  let calls = 0;
  let tick = 0;
  const nowMs = () => IN_WINDOW_BASE_MS + (tick++ * 100);
  const fetchImpl = async (_url, init) => {
    const idx = calls++;
    assert(idx < responses.length, `Unexpected extra fetch call #${idx + 1}`);
    const entry = responses[idx];
    return typeof entry === "function" ? await entry(init, idx) : entry;
  };
  const res = await runProbe({
    probeDir: env.probeDir,
    guardPath: env.guardPath,
    rpcUrl: VALID_URL,
    fetchImpl,
    nowMs,
    ...extraOpts,
  });
  return { res, calls, env };
}

// 1-2. Valid 1-account and 0-account runs + Phase 3 pass
await test("valid_3_step_one_account_and_phase3", async () => {
  const { res, calls, env } = await runWithResponses([validStep1(), validStep2(), validStep3()]);
  try {
    assert.equal(res.disposition, "COMPLETED");
    assert.equal(res.exitCode, 0);
    assert.equal(calls, 3);
    assert.equal(res.summary.requests_prepared, 3);
    assert.equal(res.summary.dispatch_intents_recorded, 3);
    assert.equal(res.summary.fetch_attempts, 3);
    assert.equal(res.summary.provider_http_responses_received, 3);
    assert.equal(res.summary.outcome_artifacts_persisted, 3);
    const s3 = JSON.parse(fs.readFileSync(path.join(env.probeDir, "raw/03_gpa_v2_page1.outcome.redacted.json"), "utf8"));
    assert.equal(s3.artifact_type, "provider_response_evidence");
    assert.equal(s3.observed_structure.sample_account_observed, true);
    assert.equal(s3.observed_structure.sample_account_layout_compatibility, "COMPATIBLE_165B_SPL_TOKEN_SAMPLE");
    assert(!JSON.stringify(s3).includes("5000000"));
    assert(!JSON.stringify(s3).includes(DUMMY_TOKEN));
    const p3 = runPhase3(env.probeDir);
    assert.equal(p3.status, 0, p3.stderr);
    assert(p3.stdout.includes("REDACTION_CLEAN"));
    assert(p3.stdout.includes("RECONCILE_OK disposition=COMPLETED prepared=3 intents=3 fetch=3 http_resp=3 outcomes=3"));
    const sums = fs.readFileSync(path.join(env.probeDir, "hashes/SHA256SUMS"), "utf8");
    assert(sums.includes("logs/probe-summary.json"));
  } finally { env.cleanup(); }
});

await test("valid_3_step_zero_accounts", async () => {
  const { res, calls, env } = await runWithResponses([validStep1(), validStep2(), validStep3({ value: { accounts: [], paginationKey: null } })]);
  try {
    assert.equal(res.disposition, "COMPLETED");
    assert.equal(calls, 3);
    const s3 = JSON.parse(fs.readFileSync(path.join(env.probeDir, "raw/03_gpa_v2_page1.outcome.redacted.json"), "utf8"));
    assert.equal(s3.observed_structure.sample_account_observed, false);
    assert.equal(s3.observed_structure.sample_account_layout_compatibility, "NOT_OBSERVED_ZERO_ACCOUNTS");
  } finally { env.cleanup(); }
});

// 3-6. Atomic non-overwriting publication & directory fsync durability failures
await test("atomic_exclusive_publication_never_overwrites_existing_target", async () => {
  const env = mkRunEnv();
  try {
    const target = path.join(env.probeDir, "raw/existing.json");
    fs.writeFileSync(target, '{"original":true}\n', "utf8");
    assert.throws(() => writeJsonAtomicExclusive(target, { replaced: true }), { code: "EEXIST" });
    assert.equal(fs.readFileSync(target, "utf8"), '{"original":true}\n');
    assert.deepEqual(fs.readdirSync(path.join(env.probeDir, "raw")), ["existing.json"]);
  } finally { env.cleanup(); }
});

await test("atomic_exclusive_publication_link_failure_cleans_only_temp", async () => {
  const env = mkRunEnv();
  try {
    const target = path.join(env.probeDir, "raw/new.json");
    assert.throws(
      () => writeJsonAtomicExclusive(target, { a: 1 }, { linkSync: () => { const e = new Error("EPERM"); e.code = "EPERM"; throw e; } }),
      { code: "EPERM" }
    );
    assert.deepEqual(fs.readdirSync(path.join(env.probeDir, "raw")), []);
  } finally { env.cleanup(); }
});

await test("guard_dir_fsync_failure_blocks_and_preserves_guard", async () => {
  const env = mkRunEnv();
  try {
    const r = acquireOneShotGuard(
      env.guardPath,
      { startedUtc: "2026-12-13T08:01:00.000Z", runDirName: "run", scriptSha256: "abc" },
      { fsyncDir: () => { const e = new Error("EINVAL"); e.code = "EINVAL"; throw e; } }
    );
    assert.equal(r.ok, false);
    assert(r.reason.includes("one_shot_guard_durability_failed"));
    assert.equal(fs.existsSync(env.guardPath), true);
  } finally { env.cleanup(); }
});

await test("dispatch_intent_dir_fsync_failure_blocks_before_fetch", async () => {
  let syncCalls = 0;
  const { res, calls, env } = await runWithResponses([validStep1()], {
    fsyncDir: () => {
      syncCalls++;
      // Fail during dispatch-intent publication (after guard + prepared)
      if (syncCalls >= 4) { const e = new Error("EIO"); e.code = "EIO"; throw e; }
    },
  });
  try {
    assert.equal(res.disposition, "BLOCKED");
    assert.equal(calls, 0);
  } finally { env.cleanup(); }
});

// 7-14. Envelope, JSON-RPC error, HTTP, redirect, timeout, network, oversized body + lifecycle counter checks
await test("envelope_and_jsonrpc_error_rejections", async () => {
  const cases = [
    [JSON.stringify({ jsonrpc: "1.0", id: 1, result: PROBE_CONSTANTS.EXPECTED_GENESIS }), "INCONCLUSIVE"],
    [JSON.stringify({ jsonrpc: "2.0", id: 99, result: PROBE_CONSTANTS.EXPECTED_GENESIS }), "INCONCLUSIVE"],
    [JSON.stringify({ jsonrpc: "2.0", id: 1, result: PROBE_CONSTANTS.EXPECTED_GENESIS, error: null }), "INCONCLUSIVE"],
    [JSON.stringify({ jsonrpc: "2.0", id: 1 }), "INCONCLUSIVE"],
    ["{malformed", "BLOCKED"],
    [JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "  " } }), "INCONCLUSIVE"],
    [JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: "bad", message: "x" } }), "INCONCLUSIVE"],
    [JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: `secret https://leak/?${DUMMY_KEY_PARAM}=placeholder` } }), "BLOCKED"],
  ];
  for (const [body, expectedDisp] of cases) {
    const { res, calls, env } = await runWithResponses([makeStreamResponse(body)]);
    try {
      assert.equal(res.disposition, expectedDisp);
      assert.equal(calls, 1);
      assert.equal(res.summary.fetch_attempts, 1);
      assert.equal(res.summary.provider_http_responses_received, 1);
      const raw = fs.readFileSync(path.join(env.probeDir, "raw/01_genesis_hash.outcome.redacted.json"), "utf8");
      assert(!raw.includes("https://leak"));
    } finally { env.cleanup(); }
  }
});

await test("transport_failures_do_not_set_provider_http_response_received", async () => {
  const errFactories = [
    () => { const e = new TypeError("redirect error"); return e; },
    () => { const e = new Error("timeout"); e.name = "TimeoutError"; return e; },
    () => new Error("ECONNRESET"),
  ];
  for (const mkErr of errFactories) {
    const { res, calls, env } = await runWithResponses([async () => { throw mkErr(); }]);
    try {
      assert.equal(res.disposition, "BLOCKED");
      assert.equal(calls, 1);
      assert.equal(res.summary.dispatch_intents_recorded, 1);
      assert.equal(res.summary.fetch_attempts, 1);
      assert.equal(res.summary.provider_http_responses_received, 0);
      assert.equal(res.summary.outcome_artifacts_persisted, 1);
      const doc = JSON.parse(fs.readFileSync(path.join(env.probeDir, "raw/01_genesis_hash.outcome.redacted.json"), "utf8"));
      assert.equal(doc.artifact_type, "transport_failure_evidence");
      assert.equal(doc.provider_http_response_received, false);
      assert.equal(doc.http_status, null);
      // Phase 3 reconciles clean BLOCKED transport failure
      const p3 = runPhase3(env.probeDir);
      assert.equal(p3.status, 0, p3.stderr);
      assert(p3.stdout.includes("RECONCILE_OK disposition=BLOCKED prepared=1 intents=1 fetch=1 http_resp=0 outcomes=1"));
    } finally { env.cleanup(); }
  }
});

await test("http_status_and_oversized_streaming_body", async () => {
  {
    const { res, calls, env } = await runWithResponses([makeStreamResponse("{}", { status: 503 })]);
    try { assert.equal(res.disposition, "BLOCKED"); assert.equal(calls, 1); assert.equal(res.summary.provider_http_responses_received, 1); } finally { env.cleanup(); }
  }
  {
    const { res, calls, env } = await runWithResponses([makeStreamResponse("x".repeat(4096))], { maxResponseBytes: 512 });
    try {
      assert.equal(res.disposition, "BLOCKED");
      assert.equal(calls, 1);
      assert(res.stop_reason.includes("response_body_too_large"));
      const raw = fs.readFileSync(path.join(env.probeDir, "raw/01_genesis_hash.outcome.redacted.json"), "utf8");
      assert(!raw.includes("xxxxxxxx"));
    } finally { env.cleanup(); }
  }
});

// 15. Endpoint validation rejections
await test("endpoint_validation_rejections", async () => {
  const badUrls = [
    `http://mainnet.helius-rpc.com/?${DUMMY_KEY_PARAM}=placeholder`,
    `https://evil.mainnet.helius-rpc.com/?${DUMMY_KEY_PARAM}=placeholder`,
    `https://mainnet.helius-rpc.com:8443/?${DUMMY_KEY_PARAM}=placeholder`,
    `https://user:pass@mainnet.helius-rpc.com/?${DUMMY_KEY_PARAM}=placeholder`,
    `https://mainnet.helius-rpc.com/?${DUMMY_KEY_PARAM}=placeholder#frag`,
    `https://mainnet.helius-rpc.com/v1?${DUMMY_KEY_PARAM}=placeholder`,
    "https://mainnet.helius-rpc.com/?foo=bar",
  ];
  for (const url of badUrls) {
    assert.equal(validateEndpointUrl(url).ok, false);
    const { res, calls, env } = await runWithResponses([], { rpcUrl: url });
    try { assert.equal(res.disposition, "BLOCKED"); assert.equal(calls, 0); } finally { env.cleanup(); }
  }
  assert.equal(validateEndpointUrl(`https://mainnet.helius-rpc.com:443/?${DUMMY_KEY_PARAM}=placeholder`).ok, true);
});

// 16-18. Step 3 structure, cardinality, 165-byte SPL account & cursor cases
await test("step3_structure_cardinality_and_spl_account_checks", async () => {
  const badStep3s = [
    [{ context: undefined }, "INCONCLUSIVE"],
    [{ context: { slot: 299999999 } }, "BLOCKED"],
    [{ value: { paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount(), makeSampleAccount()], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { owner: "11111111111111111111111111111111" } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { executable: true } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { executable: undefined } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { executable: "false" } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { data: "bad" } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { data: [makeValidSplTokenBase64(), "jsonParsed"] } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { data: ["!!!", "base64"] } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { data: [makeValidSplTokenBase64({ size: 164 }), "base64"] } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount({ account: { data: [makeValidSplTokenBase64({ mint: PROBE_CONSTANTS.SPL_TOKEN_PROGRAM }), "base64"] } })], paginationKey: null } }, "INCONCLUSIVE"],
    [{ value: { accounts: [makeSampleAccount()], paginationKey: "" } }, "INCONCLUSIVE"],
    [{ paginationKey: 123, value: { accounts: [makeSampleAccount()] } }, "INCONCLUSIVE"],
    [{ paginationKey: "a", value: { accounts: [makeSampleAccount()], paginationKey: "b" } }, "INCONCLUSIVE"],
    [{ paginationKey: "same", value: { accounts: [makeSampleAccount()], paginationKey: "same" } }, "INCONCLUSIVE"],
  ];
  for (const [override, expectedDisp] of badStep3s) {
    const { res, calls, env } = await runWithResponses([validStep1(), validStep2(300000000), validStep3(override)]);
    try { assert.equal(res.disposition, expectedDisp); assert.equal(calls, 3); } finally { env.cleanup(); }
  }
});

// 19-20. Existing guard & stale directory
await test("existing_guard_and_stale_dir_block", async () => {
  {
    const env = mkRunEnv();
    fs.writeFileSync(env.guardPath, '{"state":"STARTED"}\n', "utf8");
    let calls = 0;
    try {
      const res = await runProbe({ probeDir: env.probeDir, guardPath: env.guardPath, rpcUrl: VALID_URL, fetchImpl: async () => { calls++; return validStep1(); }, nowMs: () => IN_WINDOW_BASE_MS });
      assert.equal(res.disposition, "BLOCKED");
      assert.equal(calls, 0);
    } finally { env.cleanup(); }
  }
  {
    const env = mkRunEnv();
    fs.writeFileSync(path.join(env.probeDir, "raw/stale.json"), "{}\n", "utf8");
    let calls = 0;
    try {
      const res = await runProbe({ probeDir: env.probeDir, guardPath: env.guardPath, rpcUrl: VALID_URL, fetchImpl: async () => { calls++; return validStep1(); }, nowMs: () => IN_WINDOW_BASE_MS });
      assert.equal(res.disposition, "BLOCKED");
      assert.equal(calls, 0);
    } finally { env.cleanup(); }
  }
});

// 21-29. Phase 3 strict reconciliation, orphan artifacts, path traversal, symlink, redaction & SHA tamper
await test("phase3_schema_scope_orphan_traversal_symlink_and_lifecycle_reconciliation", async () => {
  const { env } = await runWithResponses([validStep1(), validStep2(), validStep3()]);
  const summaryPath = path.join(env.probeDir, "logs/probe-summary.json");
  const origSummary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  const restore = () => {
    fs.writeFileSync(summaryPath, JSON.stringify(origSummary, null, 2) + "\n", "utf8");
    try { fs.unlinkSync(path.join(env.probeDir, "hashes/SHA256SUMS")); } catch {}
  };
  try {
    // Wrong schema_version
    fs.writeFileSync(summaryPath, JSON.stringify({ ...origSummary, schema_version: "wrong-v1" }, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    assert.equal(fs.existsSync(path.join(env.probeDir, "hashes/SHA256SUMS")), false);
    restore();

    // Wrong scope_binding
    fs.writeFileSync(summaryPath, JSON.stringify({ ...origSummary, scope_binding: "wrong-scope" }, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    restore();

    // Missing required field (decision_id)
    const noDec = { ...origSummary };
    delete noDec.decision_id;
    fs.writeFileSync(summaryPath, JSON.stringify(noDec, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    restore();

    // Orphaned prepared artifact
    const orphanPrep = path.join(env.probeDir, "raw/99_orphan.prepared.json");
    fs.writeFileSync(orphanPrep, '{"artifact_type":"prepared_request"}\n');
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    fs.unlinkSync(orphanPrep);

    // Orphaned outcome artifact
    const orphanOut = path.join(env.probeDir, "raw/99_orphan.outcome.redacted.json");
    fs.writeFileSync(orphanOut, '{"artifact_type":"provider_response_evidence"}\n');
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    fs.unlinkSync(orphanOut);

    // Path traversal in summary artifact path
    const trav = structuredClone(origSummary);
    trav.operations[0].prepared_file = "raw/../logs/probe-summary.json";
    fs.writeFileSync(summaryPath, JSON.stringify(trav, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    restore();

    // Duplicate artifact reference
    const dup = structuredClone(origSummary);
    dup.operations[1].prepared_file = dup.operations[0].prepared_file;
    fs.writeFileSync(summaryPath, JSON.stringify(dup, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    restore();

    // Inconsistent lifecycle: transport failure misclassified as provider_http_response_received
    const out1Path = path.join(env.probeDir, "raw/01_genesis_hash.outcome.redacted.json");
    const origOut1 = fs.readFileSync(out1Path, "utf8");
    const badOut1 = JSON.parse(origOut1);
    badOut1.artifact_type = "transport_failure_evidence";
    fs.writeFileSync(out1Path, JSON.stringify(badOut1, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    fs.writeFileSync(out1Path, origOut1);

    // Missing SNAPSHOTTER_RPC_URL refuses REDACTION_CLEAN
    assert.notEqual(runPhase3(env.probeDir, { SNAPSHOTTER_RPC_URL: undefined }).status, 0);

    // Symlink in raw/ fails closed
    const sym = path.join(env.probeDir, "raw/link.json");
    fs.symlinkSync(out1Path, sym);
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    fs.unlinkSync(sym);

    // Valid Phase 3 then SHA-256 tamper fails verification
    assert.equal(runPhase3(env.probeDir).status, 0);
    fs.appendFileSync(out1Path, " ");
    const v = spawnSync("sha256sum", ["-c", "hashes/SHA256SUMS"], { cwd: env.probeDir, encoding: "utf8" });
    assert.notEqual(v.status, 0);
  } finally { env.cleanup(); }
});

// 30. Phase 3 rejects fabricated outcome artifact when fetch_attempted or dispatch_intent_recorded is false
await test("phase3_rejects_outcome_artifact_without_fetch_or_dispatch_intent", async () => {
  const { env } = await runWithResponses([async () => { throw new Error("ECONNRESET"); }]);
  const summaryPath = path.join(env.probeDir, "logs/probe-summary.json");
  const origSummary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  try {
    // Case A: outcome_artifact_persisted=true with fetch_attempted=false
    const noFetch = structuredClone(origSummary);
    noFetch.fetch_attempts = 0;
    noFetch.operations[0].fetch_attempted = false;
    fs.writeFileSync(summaryPath, JSON.stringify(noFetch, null, 2));
    const r1 = runPhase3(env.probeDir);
    assert.notEqual(r1.status, 0);
    assert.equal(fs.existsSync(path.join(env.probeDir, "hashes/SHA256SUMS")), false);

    // Case B: outcome_artifact_persisted=true with dispatch_intent_recorded=false and fetch_attempted=false
    const noIntent = structuredClone(origSummary);
    noIntent.dispatch_intents_recorded = 0;
    noIntent.fetch_attempts = 0;
    noIntent.operations[0].dispatch_intent_recorded = false;
    noIntent.operations[0].fetch_attempted = false;
    fs.unlinkSync(path.join(env.probeDir, "raw/01_genesis_hash.dispatch-intent.json"));
    fs.writeFileSync(summaryPath, JSON.stringify(noIntent, null, 2));
    const r2 = runPhase3(env.probeDir);
    assert.notEqual(r2.status, 0);
    assert.equal(fs.existsSync(path.join(env.probeDir, "hashes/SHA256SUMS")), false);
  } finally { env.cleanup(); }
});

// 31. Phase 3 rejects string-valued lifecycle flags, array operation entries, and non-integer counters
await test("phase3_strict_type_validation_flags_entries_and_counters", async () => {
  const { env } = await runWithResponses([validStep1(), validStep2(), validStep3()]);
  const summaryPath = path.join(env.probeDir, "logs/probe-summary.json");
  const origSummary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  try {
    // String-valued lifecycle flag ("false" / "true")
    const strFlag = structuredClone(origSummary);
    strFlag.operations[0].fetch_attempted = "false";
    fs.writeFileSync(summaryPath, JSON.stringify(strFlag, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);
    assert.equal(fs.existsSync(path.join(env.probeDir, "hashes/SHA256SUMS")), false);

    // Array operation entry
    const arrOp = structuredClone(origSummary);
    arrOp.operations = [[]];
    fs.writeFileSync(summaryPath, JSON.stringify(arrOp, null, 2));
    assert.notEqual(runPhase3(env.probeDir).status, 0);

    // Non-integer / string / negative summary counters
    for (const badVal of ["3", 1.5, -1, null, true]) {
      const badCnt = structuredClone(origSummary);
      badCnt.requests_prepared = badVal;
      fs.writeFileSync(summaryPath, JSON.stringify(badCnt, null, 2));
      assert.notEqual(runPhase3(env.probeDir).status, 0);
    }
  } finally { env.cleanup(); }
});

console.log(`OFFLINE_BEHAVIORAL_TESTS_PASSED=${passed} FAILED=0`);
```

### 6.2 Observed Offline Verification Transcript (Zero Network Access)

- **Fixture Suite Storage & Invocation:** Extracted directly from §3.4 (`probe_schema_v2.mjs`), §5 (`phase3.sh`), and §6.1 (`offline_behavioral_tests.mjs`) of this document into an ephemeral temporary directory outside the repository (`mktemp -d`), then invoked with `node "$TMPDIR/offline_behavioral_tests.mjs" "$TMPDIR/probe_schema_v2.mjs" "$TMPDIR/phase3.sh"`. No external or unpublished test files were used; any reviewer can reproduce the exact run by extracting those three blocks from this file.
- **Exact Extracted Digests (SHA-256):**
  - `probe_schema_v2.mjs`: `cfef190884cef98fd301571cee8a8109401f1c50c682f71793bb1dec5d0adc55`
  - `offline_behavioral_tests.mjs`: `1a16986ae9725f0318f09c79fa87ef6c72d9c58fc474b28823f3d2a1c23e6254`
- **Runtime & Tool Versions:**
  - `node`: `v18.20.4`
  - `bash`: `GNU bash, version 5.2.15(1)-release (x86_64-pc-linux-gnu)`
  - `sha256sum`: `sha256sum (GNU coreutils) 9.1`
- **Zero-Network Guarantee:** `globalThis.fetch` was poisoned at test startup to throw `NETWORK_ACCESS_FORBIDDEN`; all HTTP/transport paths used local in-memory mocked `fetchImpl` responses and ephemeral local directories only.
- **Actually Executed Offline Checks & Observed Results:**
  1. `node --check "$TMPDIR/probe_schema_v2.mjs"` → exit `0` (`SYNTAX_OK`)
  2. `node --check "$TMPDIR/offline_behavioral_tests.mjs"` → exit `0` (`SYNTAX_OK`)
  3. `bash -n "$TMPDIR"/block_*.sh` (all `6` embedded Bash blocks) → exit `0` (`SYNTAX_OK`)
  4. `node "$TMPDIR/offline_behavioral_tests.mjs" "$TMPDIR/probe_schema_v2.mjs" "$TMPDIR/phase3.sh"` → exit `0` (`OFFLINE_BEHAVIORAL_TESTS_PASSED=15 FAILED=0`, covering valid 1-account & 0-account runs, atomic non-overwriting `linkSync`, directory `fsync` failures on guard and dispatch intent, JSON-RPC 2.0 envelope/error/transport/HTTP/redirect/timeout/oversized-body, all 7 endpoint URL rejections, all 17 Step 3 structure/cardinality/165-byte SPL/cursor cases, existing guard & stale directory, and all 11 Phase 3 reconciliation/orphan/path-traversal/symlink/redaction/SHA-tamper cases)
  5. `node --test scripts/d1/ext01_offline_validator.test.mjs` → exit `0` (`106` tests, `18` suites, `106` pass, `0` fail, `0` skipped)
- **Not Executed (Prohibited Prior to Window):** Live execution of `probe_schema_v2.mjs` against `mainnet.helius-rpc.com` and live Termux device clock/filesystem preflight (§3.1–§3.3) remain unexecuted until owner sign-off and the approved December 13, 2026 `08:00–08:15 UTC` window.

---

## 7. Post-Probe Review Boundary

After Phase 3 reports `REDACTION_CLEAN`, `RECONCILE_OK`, and `SHA256SUMS` verifies cleanly, review `logs/probe-summary.json` offline to compare the observed `getProgramAccountsV2` envelope (`accounts_at_result_value`, `accounts_returned_count`, `sample_account_observed`, `sample_account_layout_compatibility`, `context_location`, `observed_context_slot`, `paginationKey_location`, `paginationKey_at_result_value`, `paginationKey_at_result_top`, `sample_account_shape`) against `scripts/d1/ext01_offline_validator.mjs` and `EXT-01-operator-runbook.md` before deciding whether the separate December 14 EXT-01 window requires any pre-window adjustment.

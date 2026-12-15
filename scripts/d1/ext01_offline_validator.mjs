// SPDX-License-Identifier: Apache-2.0
//
// GraveYield Protocol — D-1-FISHIN-RO-001-EXT-01 Offline Validator
//
// Strictly offline, deterministic validator for captured or synthetic
// Helius `getProgramAccountsV2` FISHIN LP-token account enumeration bundles.
// Zero network imports, zero RPC calls, zero credentials required.

import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const EXT01_CONSTANTS = Object.freeze({
  AUTH_ID: "D-1-FISHIN-RO-001-EXT-01",
  OPERATOR: "sethoshi18",
  EXECUTION_ENVIRONMENT: "owner-controlled Termux workspace",
  WINDOW_START_UTC: "2026-12-15T10:00:00Z",
  WINDOW_END_UTC: "2026-12-15T11:00:00Z",
  WINDOW_START_MS: Date.UTC(2026, 11, 15, 10, 0, 0, 0),
  WINDOW_END_MS: Date.UTC(2026, 11, 15, 11, 0, 0, 0),
  NETWORK: "solana:mainnet-beta",
  MAINNET_GENESIS_HASH: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  PROVIDER: "helius",
  ENDPOINT_SECRET_REF: "SNAPSHOTTER_RPC_URL",
  // Finding 5 (RESOLVED via D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01):
  // Owner explicitly confirmed exact bare lowercase Helius hostname "mainnet.helius-rpc.com"
  // for SNAPSHOTTER_RPC_URL in docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md.
  APPROVED_HELIUS_HOSTNAMES: Object.freeze(["mainnet.helius-rpc.com"]),
  APPROVED_HOSTNAME_REF: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01",
  PROVIDER_HOSTNAME_APPROVAL_STATUS: "OWNER_APPROVED_VIA_AMENDMENT_01",
  GENESIS_METHOD: "getGenesisHash",
  METHOD: "getProgramAccountsV2",
  SUPPLY_METHOD: "getTokenSupply",
  COMMITMENT: "finalized",
  ENCODING: "base64",
  POOL_ADDRESS: "B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP",
  AMM_PROGRAM_ID: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  BASE_MINT: "CwoUyDERehjuMVuPQdWFLrYKXahFWDxeoJC2gxNjtW1Z",
  QUOTE_MINT: "So11111111111111111111111111111111111111112",
  LP_MINT: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB",
  SPL_TOKEN_PROGRAM_ID: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  SPL_TOKEN_ACCOUNT_SIZE: 165,
  SPL_TOKEN_MAX_DECIMALS: 255,
  // Finding 3 (RESOLVED via D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01):
  // Owner explicitly approved limit=1000 and max_pages=20 in
  // docs/ops/d1-fishin-ro-001/D-1-FISHIN-RO-001-EXT-01-amendment-01-2026-12-11.md.
  APPROVED_LIMIT: 1000,
  APPROVED_MAX_PAGES: 20,
  APPROVED_PAGINATION_LIMITS_REF: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01",
  PAGINATION_LIMITS_APPROVAL_STATUS: "OWNER_APPROVED_VIA_AMENDMENT_01",
});

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map([...BASE58_ALPHABET].map((ch, idx) => [ch, idx]));
const U64_MAX = (1n << 64n) - 1n;
const ISO_UTC_PARTS_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/;
const BARE_HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const SHA256_LINE_RE = /^([0-9a-f]{64})  (.+)$/;
const SECRET_OR_URL_RE = /(?:https?:\/\/|api[-_]?key|token=|bearer\s|authorization\s*[:=]|[?&#@:/\\])/i;
const REQUEST_ARTIFACT_SECRET_RE =
  /(?:https?:\/\/|api[-_]?key|\bbearer\s+\S+|\bauthorization\s*[:=]|\bx-api-key\b|\b(?:access|auth|api|secret|session)?[_-]?token\s*[:=]|\b(?:secret|password|passwd|credential|private[_-]?key)\s*[:=]|\.helius-rpc\.com[/?]|\.g\.alchemy\.com)/i;

const ALLOWED_CONFIG_KEYS = new Set([
  "cluster",
  "expected_genesis_hash",
  "provider",
  "endpoint_secret_ref",
  "method",
  "commitment",
  "encoding",
  "pool_address",
  "token_program",
  "lp_mint",
  "filters",
  "with_context",
  "min_context_slot",
  "limit",
  "max_pages",
  "pagination_limits_approval_ref",
  "data_size_filter",
]);

const ALLOWED_PROVIDER_IDENTITY_KEYS = new Set([
  "provider",
  "endpoint_secret_ref",
  "classification_method",
  "endpoint_hostname",
  "hostname_approval_ref",
]);

const ALLOWED_GENESIS_KEYS = new Set([
  "request",
  "request_timestamp_utc",
  "response_timestamp_utc",
  "httpStatus",
  "result",
  "error",
  "timeout",
  "operation_sequence",
]);

const ALLOWED_GENESIS_REQUEST_KEYS = new Set(["provider", "method"]);

const ALLOWED_ANCHOR_PROVENANCE_KEYS = new Set([
  "method",
  "commitment",
  "lp_mint",
  "response_context_slot",
  "timestamp_utc",
]);

// Canonical request schemas only — legacy/duplicate aliases are rejected fail-closed.
const ALLOWED_INITIAL_SUPPLY_REQUEST_KEYS = new Set([
  "provider",
  "method",
  "lp_mint",
  "commitment",
]);

const ALLOWED_FINAL_SUPPLY_REQUEST_KEYS = new Set([
  "provider",
  "method",
  "lp_mint",
  "commitment",
  "minContextSlot",
]);

const ALLOWED_PAGE_REQUEST_KEYS = new Set([
  "provider",
  "method",
  "commitment",
  "encoding",
  "token_program",
  "lp_mint",
  "filters",
  "withContext",
  "minContextSlot",
  "limit",
  "paginationKey",
]);

const ALLOWED_EVIDENCE_BINDING_KEYS = new Set([
  "sha256sums_file",
  "bundle_file",
  "genesis_file",
  "initial_supply_file",
  "page_files",
  "final_supply_file",
  "request_files",
  "request_capture_mode",
]);

const ALLOWED_REQUEST_FILES_KEYS = new Set([
  "genesis_file",
  "initial_supply_file",
  "page_files",
  "final_supply_file",
]);

const ALLOWED_REQUEST_ARTIFACT_KEYS = new Set([
  "operation_id",
  "operation_sequence",
  "request_timestamp_utc",
  "method",
  "commitment",
  "encoding",
  "token_program",
  "lp_mint",
  "filters",
  "withContext",
  "minContextSlot",
  "limit",
  "paginationKey",
]);

const REJECTED_PAGE_REQUEST_ALIASES = Object.freeze({
  programId: "token_program",
  with_context: "withContext",
  min_context_slot: "minContextSlot",
  pagination_key: "paginationKey",
});

const REJECTED_FINAL_SUPPLY_ALIASES = Object.freeze({
  min_context_slot: "minContextSlot",
});

function rejectUnknownKeys(obj, allowedSet, code, label, fail, aliasMap = null) {
  for (const key of Object.keys(obj)) {
    if (aliasMap && Object.prototype.hasOwnProperty.call(aliasMap, key)) {
      const canonical = aliasMap[key];
      const hasCanonical = Object.prototype.hasOwnProperty.call(obj, canonical);
      fail(
        hasCanonical ? "conflicting_request_alias" : "non_canonical_request_alias",
        `${label} uses disallowed alias "${key}" (canonical field is "${canonical}")`,
      );
      continue;
    }
    if (!allowedSet.has(key)) {
      fail(code, `${label} contains unapproved field "${key}"`);
    }
  }
}

/**
 * Strictly parse an ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:MM:SS[.fff...]Z`)
 * and validate that it represents a real Gregorian calendar date and wall-clock time.
 * Completely independent of machine local timezone.
 * Returns UTC epoch milliseconds (number) or null if invalid.
 */
export function parseStrictUtcTimestampMs(ts) {
  if (typeof ts !== "string") return null;
  const m = ISO_UTC_PARTS_RE.exec(ts);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const fracRaw = m[7] ?? "";

  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;
  if (second < 0 || second > 59) return null;

  const millis = fracRaw.length > 0 ? Number(fracRaw.slice(0, 3).padEnd(3, "0")) : 0;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  if (!Number.isFinite(ms)) return null;

  const d = new Date(ms);
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day ||
    d.getUTCHours() !== hour ||
    d.getUTCMinutes() !== minute ||
    d.getUTCSeconds() !== second
  ) {
    return null;
  }
  return ms;
}

function isInsideApprovedWindow(ms) {
  return ms >= EXT01_CONSTANTS.WINDOW_START_MS && ms < EXT01_CONSTANTS.WINDOW_END_MS;
}

function validateOperationTimestamps(obj, label, fail) {
  if (!obj || typeof obj !== "object") {
    return { ok: false, reqMs: null, respMs: null };
  }
  const reqMs = parseStrictUtcTimestampMs(obj.request_timestamp_utc);
  const respMs = parseStrictUtcTimestampMs(obj.response_timestamp_utc);
  let ok = true;

  if (reqMs === null) {
    fail(
      "invalid_timestamp",
      `${label}.request_timestamp_utc must be a valid calendar UTC ISO-8601 timestamp, got ${String(obj.request_timestamp_utc)}`,
    );
    ok = false;
  } else if (!isInsideApprovedWindow(reqMs)) {
    fail(
      "outside_execution_window",
      `${label}.request_timestamp_utc (${obj.request_timestamp_utc}) is outside approved window [${EXT01_CONSTANTS.WINDOW_START_UTC}, ${EXT01_CONSTANTS.WINDOW_END_UTC})`,
    );
    ok = false;
  }

  if (respMs === null) {
    fail(
      "invalid_timestamp",
      `${label}.response_timestamp_utc must be a valid calendar UTC ISO-8601 timestamp, got ${String(obj.response_timestamp_utc)}`,
    );
    ok = false;
  } else if (!isInsideApprovedWindow(respMs)) {
    fail(
      "outside_execution_window",
      `${label}.response_timestamp_utc (${obj.response_timestamp_utc}) is outside approved window [${EXT01_CONSTANTS.WINDOW_START_UTC}, ${EXT01_CONSTANTS.WINDOW_END_UTC})`,
    );
    ok = false;
  }

  if (reqMs !== null && respMs !== null && reqMs > respMs) {
    fail(
      "non_monotonic_timestamp",
      `${label}.request_timestamp_utc (${obj.request_timestamp_utc}) is after response_timestamp_utc (${obj.response_timestamp_utc})`,
    );
    ok = false;
  }

  return { ok, reqMs, respMs };
}

/** Decode a Base58 string to bytes; returns null if invalid. */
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
  const out = new Uint8Array(leadingZeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[leadingZeros + i] = bytes[bytes.length - 1 - i];
  }
  if (str.length === leadingZeros) {
    return new Uint8Array(leadingZeros);
  }
  return out;
}

/** Encode a 32-byte buffer to Base58. */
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

export function parseRawU64(val) {
  if (typeof val === "bigint") {
    return val >= 0n && val <= U64_MAX ? val : null;
  }
  if (typeof val !== "string" || !/^\d+$/.test(val)) return null;
  const n = BigInt(val);
  return n >= 0n && n <= U64_MAX ? n : null;
}

function isApprovedMintFilterList(filters) {
  if (!Array.isArray(filters) || filters.length !== 1) return false;
  const f = filters[0];
  if (!f || typeof f !== "object" || Array.isArray(f)) return false;
  const fKeys = Object.keys(f);
  if (fKeys.length !== 1 || fKeys[0] !== "memcmp") return false;
  const m = f.memcmp;
  if (!m || typeof m !== "object" || Array.isArray(m)) return false;
  const mKeys = Object.keys(m);
  if (mKeys.length !== 2 || !mKeys.includes("offset") || !mKeys.includes("bytes")) return false;
  return m.offset === 0 && m.bytes === EXT01_CONSTANTS.LP_MINT;
}

/**
 * Validate and decode one SPL Token account record.
 * Strictly pinned to raw base64 tuple `[base64String, "base64"]` (165-byte SPL Token layout)
 * with `account.executable === false`. Unbound `jsonParsed`, `base58`, or `base64+zstd`
 * encodings are rejected fail-closed.
 */
export function validateTokenAccountRecord(record, expectedLpMint = EXT01_CONSTANTS.LP_MINT) {
  if (!record || typeof record !== "object") {
    return { ok: false, reason: "malformed_account_entry" };
  }
  const pubkey = record.pubkey;
  if (!isValidPubkey(pubkey)) {
    return { ok: false, pubkey: String(pubkey ?? ""), reason: "invalid_token_account_address" };
  }
  const acct = record.account;
  if (!acct || typeof acct !== "object") {
    return { ok: false, pubkey, reason: "missing_account_object" };
  }
  if (acct.owner !== EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID) {
    return { ok: false, pubkey, reason: `wrong_program_owner:${String(acct.owner)}` };
  }
  if (acct.executable !== false) {
    return {
      ok: false,
      pubkey,
      reason: acct.executable === true ? "executable_token_account" : "missing_or_invalid_executable_flag",
    };
  }

  // Strictly pinned raw base64 tuple only
  if (!Array.isArray(acct.data)) {
    return { ok: false, pubkey, reason: "unsupported_or_malformed_account_data" };
  }
  if (acct.data.length !== 2 || typeof acct.data[0] !== "string" || acct.data[1] !== EXT01_CONSTANTS.ENCODING) {
    return { ok: false, pubkey, reason: "malformed_base64_data_tuple" };
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(acct.data[0]) || acct.data[0].length === 0 || acct.data[0].length % 4 !== 0) {
    return { ok: false, pubkey, reason: "invalid_base64_encoding" };
  }
  const raw = Buffer.from(acct.data[0], "base64");
  if (raw.length === 0 || raw.toString("base64") !== acct.data[0]) {
    return { ok: false, pubkey, reason: "invalid_base64_encoding" };
  }
  if (raw.length !== EXT01_CONSTANTS.SPL_TOKEN_ACCOUNT_SIZE) {
    return {
      ok: false,
      pubkey,
      reason:
        raw.length > EXT01_CONSTANTS.SPL_TOKEN_ACCOUNT_SIZE
          ? `unsupported_account_data_length:${raw.length}`
          : `malformed_token_account_layout:${raw.length}`,
    };
  }
  const mint = encodeBase58(raw.subarray(0, 32));
  if (mint !== expectedLpMint) {
    return { ok: false, pubkey, reason: `wrong_lp_mint:${mint}` };
  }
  const tokenOwner = encodeBase58(raw.subarray(32, 64));
  const amount = raw.readBigUInt64LE(64);
  const stateByte = raw[108];
  let state;
  if (stateByte === 1) state = "initialized";
  else if (stateByte === 2) state = "frozen";
  else {
    return { ok: false, pubkey, reason: `invalid_account_state:${stateByte}` };
  }
  return { ok: true, pubkey, tokenOwner, mint, state, amount };
}

function validateGenesisOperation(genesis, fail) {
  // Finding 2: Reject legacy plain-string bypass; require structured genesis operation evidence.
  if (!genesis || typeof genesis !== "object" || Array.isArray(genesis)) {
    fail(
      "invalid_genesis_operation",
      "bundle.genesis_hash must be a structured getGenesisHash operation object (plain-string genesis_hash is rejected)",
    );
    return { ok: false, reqMs: null, respMs: null };
  }
  rejectUnknownKeys(genesis, ALLOWED_GENESIS_KEYS, "unapproved_genesis_field", "bundle.genesis_hash", fail);

  // Validate genesis.request metadata
  const req = genesis.request;
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    fail("missing_genesis_request_metadata", "genesis_hash is missing required request metadata object (provider, method)");
  } else {
    rejectUnknownKeys(req, ALLOWED_GENESIS_REQUEST_KEYS, "unapproved_genesis_request_field", "genesis_hash.request", fail);
    if (req.provider !== EXT01_CONSTANTS.PROVIDER) {
      fail("genesis_request_config_mismatch", `genesis_hash.request.provider must be ${EXT01_CONSTANTS.PROVIDER}, got ${String(req.provider)}`);
    }
    if (req.method !== EXT01_CONSTANTS.GENESIS_METHOD) {
      fail(
        "genesis_request_config_mismatch",
        `genesis_hash.request.method must be ${EXT01_CONSTANTS.GENESIS_METHOD}, got ${String(req.method)}`,
      );
    }
  }

  if (genesis.timeout === true) {
    fail("genesis_timeout", "genesis_hash operation timed out");
  }
  if (typeof genesis.httpStatus !== "number" || !Number.isInteger(genesis.httpStatus)) {
    fail(
      "genesis_missing_or_invalid_http_status",
      `genesis_hash must have explicit numeric httpStatus === 200, got ${typeof genesis.httpStatus === "string" ? JSON.stringify(genesis.httpStatus) : String(genesis.httpStatus)}`,
    );
  } else if (genesis.httpStatus !== 200) {
    fail("genesis_http_error", `genesis_hash returned non-200 HTTP status ${genesis.httpStatus}`);
  }
  if (genesis.error !== undefined && genesis.error !== null) {
    fail("genesis_rpc_error", "genesis_hash returned an RPC error");
  }
  if (genesis.result !== EXT01_CONSTANTS.MAINNET_GENESIS_HASH) {
    fail(
      "cluster_mismatch",
      `Expected Mainnet-Beta genesis ${EXT01_CONSTANTS.MAINNET_GENESIS_HASH}, got ${String(genesis.result)}`,
    );
  }

  const ts = validateOperationTimestamps(genesis, "genesis_hash", fail);
  return { ok: ts.ok && genesis.httpStatus === 200 && genesis.result === EXT01_CONSTANTS.MAINNET_GENESIS_HASH, ...ts };
}

function validateSupplyResponse(resp, label, minSlot = null) {
  if (!resp || typeof resp !== "object") {
    return { ok: false, reason: `${label}_malformed_response` };
  }
  if (resp.timeout === true) {
    return { ok: false, reason: `${label}_timeout` };
  }
  if (typeof resp.httpStatus !== "number" || !Number.isInteger(resp.httpStatus)) {
    return { ok: false, reason: `${label}_missing_or_invalid_http_status` };
  }
  if (resp.httpStatus !== 200) {
    return { ok: false, reason: `${label}_http_error_${resp.httpStatus}` };
  }
  if (resp.error !== undefined && resp.error !== null) {
    return { ok: false, reason: `${label}_rpc_error` };
  }
  const slot = resp.result?.context?.slot;
  if (!Number.isSafeInteger(slot) || slot < 0) {
    return { ok: false, reason: `${label}_missing_or_invalid_context_slot` };
  }
  if (minSlot !== null && slot < minSlot) {
    return { ok: false, reason: `${label}_slot_below_anchor:${slot}<${minSlot}` };
  }
  const amount = parseRawU64(resp.result?.value?.amount);
  if (amount === null) {
    return { ok: false, reason: `${label}_invalid_supply_amount` };
  }
  const decimals = resp.result?.value?.decimals;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > EXT01_CONSTANTS.SPL_TOKEN_MAX_DECIMALS) {
    return { ok: false, reason: `${label}_invalid_decimals` };
  }
  return { ok: true, amount, decimals, slot };
}

function validateSupplyRequestEvidence(req, label, requiredMinContextSlot, fail) {
  const missingCode = `missing_${label}_request_metadata`;
  const mismatchCode = `${label}_request_config_mismatch`;
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    fail(missingCode, `${label} is missing required request metadata object`);
    return;
  }
  const isFinal = requiredMinContextSlot !== undefined;
  const allowedKeys = isFinal ? ALLOWED_FINAL_SUPPLY_REQUEST_KEYS : ALLOWED_INITIAL_SUPPLY_REQUEST_KEYS;
  const aliasMap = isFinal ? REJECTED_FINAL_SUPPLY_ALIASES : null;
  rejectUnknownKeys(req, allowedKeys, `unapproved_${label}_request_field`, `${label}.request`, fail, aliasMap);

  if (req.provider !== EXT01_CONSTANTS.PROVIDER) {
    fail(mismatchCode, `${label} request provider must be ${EXT01_CONSTANTS.PROVIDER}, got ${String(req.provider)}`);
  }
  if (req.method !== EXT01_CONSTANTS.SUPPLY_METHOD) {
    fail(mismatchCode, `${label} request method must be ${EXT01_CONSTANTS.SUPPLY_METHOD}, got ${String(req.method)}`);
  }
  if (req.lp_mint !== EXT01_CONSTANTS.LP_MINT) {
    fail(mismatchCode, `${label} request lp_mint must be ${EXT01_CONSTANTS.LP_MINT}, got ${String(req.lp_mint)}`);
  }
  if (req.commitment !== EXT01_CONSTANTS.COMMITMENT) {
    fail(mismatchCode, `${label} request commitment must be ${EXT01_CONSTANTS.COMMITMENT}, got ${String(req.commitment)}`);
  }
  if (isFinal) {
    if (!Number.isSafeInteger(req.minContextSlot) || req.minContextSlot < 0) {
      fail(mismatchCode, `${label} request minContextSlot must be a non-negative integer, got ${String(req.minContextSlot)}`);
    } else if (requiredMinContextSlot !== null && req.minContextSlot !== requiredMinContextSlot) {
      fail(mismatchCode, `${label} request minContextSlot (${req.minContextSlot}) !== anchor_slot (${requiredMinContextSlot})`);
    }
  }
}

/**
 * Mandatory per-page request evidence and sequential cursor-chain validation.
 * Every page must supply a complete canonical request object proving the approved
 * parameters, pinned base64 encoding, and exact cursor continuity from the preceding page.
 */
function validatePageRequestEvidence(req, pageNum, anchorSlot, expectedInputCursor, targetLimit, fail) {
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    fail("missing_page_request_metadata", `Page ${pageNum} is missing required request metadata object`);
    return;
  }
  rejectUnknownKeys(
    req,
    ALLOWED_PAGE_REQUEST_KEYS,
    "unapproved_page_request_field",
    `Page ${pageNum} request`,
    fail,
    REJECTED_PAGE_REQUEST_ALIASES,
  );

  if (req.provider !== EXT01_CONSTANTS.PROVIDER) {
    fail("page_request_config_mismatch", `Page ${pageNum} request provider must be ${EXT01_CONSTANTS.PROVIDER}, got ${String(req.provider)}`);
  }
  if (req.method !== EXT01_CONSTANTS.METHOD) {
    fail("page_request_config_mismatch", `Page ${pageNum} request method must be ${EXT01_CONSTANTS.METHOD}, got ${String(req.method)}`);
  }
  if (req.commitment !== EXT01_CONSTANTS.COMMITMENT) {
    fail("page_request_config_mismatch", `Page ${pageNum} request commitment must be ${EXT01_CONSTANTS.COMMITMENT}, got ${String(req.commitment)}`);
  }
  if (req.encoding !== EXT01_CONSTANTS.ENCODING) {
    fail("page_request_config_mismatch", `Page ${pageNum} request encoding must be ${EXT01_CONSTANTS.ENCODING}, got ${String(req.encoding)}`);
  }
  if (req.token_program !== EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID) {
    fail(
      "page_request_config_mismatch",
      `Page ${pageNum} request token_program must be ${EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID}, got ${String(req.token_program)}`,
    );
  }
  if (req.lp_mint !== EXT01_CONSTANTS.LP_MINT) {
    fail("page_request_config_mismatch", `Page ${pageNum} request lp_mint must be ${EXT01_CONSTANTS.LP_MINT}, got ${String(req.lp_mint)}`);
  }
  if (req.withContext !== true) {
    fail("page_request_config_mismatch", `Page ${pageNum} request withContext must be true, got ${String(req.withContext)}`);
  }
  if (!isApprovedMintFilterList(req.filters)) {
    fail("page_request_config_mismatch", `Page ${pageNum} request filters must be exact LP mint memcmp at offset 0 with no dataSize filter`);
  }
  if (!Number.isInteger(req.limit) || req.limit !== targetLimit) {
    fail("page_request_config_mismatch", `Page ${pageNum} request limit must be ${targetLimit}, got ${String(req.limit)}`);
  }
  if (!Number.isSafeInteger(req.minContextSlot) || req.minContextSlot < 0) {
    fail("page_request_config_mismatch", `Page ${pageNum} request minContextSlot must be a non-negative integer, got ${String(req.minContextSlot)}`);
  } else if (anchorSlot !== null && req.minContextSlot !== anchorSlot) {
    fail("page_request_config_mismatch", `Page ${pageNum} request minContextSlot (${req.minContextSlot}) !== anchor_slot (${anchorSlot})`);
  }

  // Sequential cursor-chain continuity (canonical paginationKey only)
  const inputCursor = req.paginationKey;
  if (pageNum === 1) {
    if (inputCursor !== undefined && inputCursor !== null) {
      fail("invalid_page1_input_cursor", `Page 1 request must have no input paginationKey (omitted or null), got ${String(inputCursor)}`);
    }
  } else {
    if (typeof inputCursor !== "string" || inputCursor.trim() === "") {
      fail("missing_or_invalid_input_cursor", `Page ${pageNum} request must supply non-empty string paginationKey from page ${pageNum - 1}`);
    } else if (inputCursor !== expectedInputCursor) {
      fail(
        "cursor_chain_mismatch",
        `Page ${pageNum} request paginationKey (${inputCursor}) does not match page ${pageNum - 1} returned paginationKey (${String(expectedInputCursor)})`,
      );
    }
  }
}

function stableCanonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableCanonicalJson(v)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableCanonicalJson(value[k])}`).join(",")}}`;
}

/**
 * Strictly resolve a canonical relative path inside evidenceRootReal.
 * Rejects absolute paths, backslashes, `..`, `./`, non-canonical paths, and symlinks
 * anywhere along the directory chain or at the target file.
 */
function resolveSafeEvidencePath(evidenceRootReal, relPath) {
  if (typeof relPath !== "string" || relPath.trim() === "" || isAbsolute(relPath)) {
    return null;
  }
  if (relPath.includes("\\") || relPath.startsWith("./") || relPath.endsWith("/") || relPath.includes("//")) {
    return null;
  }
  const norm = normalize(relPath).replace(/\\/g, "/");
  if (norm !== relPath || norm === "." || norm === ".." || norm.startsWith("../") || norm.includes("/../")) {
    return null;
  }
  const segments = norm.split("/");
  let current = evidenceRootReal;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg || seg === "." || seg === "..") return null;
    current = resolve(current, seg);
    let lst;
    try {
      lst = lstatSync(current);
    } catch {
      return null;
    }
    if (lst.isSymbolicLink()) return null;
    if (i < segments.length - 1) {
      if (!lst.isDirectory()) return null;
    } else {
      if (!lst.isFile()) return null;
    }
  }
  try {
    const real = realpathSync(current);
    const realRel = relative(evidenceRootReal, real).replace(/\\/g, "/");
    if (realRel !== norm || realRel.startsWith("..") || isAbsolute(realRel)) return null;
    return { absPath: real, relPath: norm };
  } catch {
    return null;
  }
}

/**
 * Resolve an external CLI `--input` path into a canonical relative path inside evidenceRootReal,
 * rejecting any symlink component or escape outside evidenceRootReal.
 */
function resolveSafeInputPathWithinEvidenceDir(evidenceRootReal, inputPath) {
  if (typeof inputPath !== "string" || inputPath.trim() === "") return null;
  let absInput;
  try {
    absInput = resolve(inputPath);
    const lst = lstatSync(absInput);
    if (lst.isSymbolicLink() || !lst.isFile()) return null;
    const realInput = realpathSync(absInput);
    const rel = relative(evidenceRootReal, realInput).replace(/\\/g, "/");
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
    // Re-validate via segment-by-segment symlink-free resolution from evidenceRootReal
    const safe = resolveSafeEvidencePath(evidenceRootReal, rel);
    if (!safe || safe.absPath !== realInput) return null;
    // Ensure the raw inputPath itself did not traverse a symlinked parent dir that differs from realInput
    const expectedFull = evidenceRootReal + sep + rel.split("/").join(sep);
    if (realInput !== expectedFull) return null;
    return safe;
  } catch {
    return null;
  }
}

function validateSingleRequestArtifact({
  artifact,
  rawText,
  relPath,
  expectedOpLabel,
  expectedSequence,
  expectedTimestamp,
  expectedMethod,
  expectedRequestObj,
  seenOpIds,
  fail,
}) {
  if (REQUEST_ARTIFACT_SECRET_RE.test(rawText)) {
    fail(
      "unsafe_request_artifact_secret",
      `Request artifact "${relPath}" (${expectedOpLabel}) contains a prohibited URL, API key, or credential pattern`,
    );
    return;
  }
  if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) {
    fail("malformed_request_artifact", `Request artifact "${relPath}" (${expectedOpLabel}) must be a JSON object`);
    return;
  }
  rejectUnknownKeys(
    artifact,
    ALLOWED_REQUEST_ARTIFACT_KEYS,
    "unapproved_request_artifact_field",
    `request artifact ${relPath}`,
    fail,
  );

  if (typeof artifact.operation_id !== "string" || artifact.operation_id.trim() === "") {
    fail("malformed_request_artifact", `Request artifact "${relPath}" (${expectedOpLabel}) must have a non-empty operation_id`);
  } else if (seenOpIds.has(artifact.operation_id)) {
    fail(
      "duplicate_request_operation_id",
      `Request artifact "${relPath}" duplicates operation_id "${artifact.operation_id}"`,
    );
  } else {
    seenOpIds.add(artifact.operation_id);
  }

  if (!Number.isInteger(artifact.operation_sequence) || artifact.operation_sequence !== expectedSequence) {
    fail(
      "invalid_request_operation_sequence",
      `Request artifact "${relPath}" (${expectedOpLabel}) operation_sequence must be ${expectedSequence}, got ${String(artifact.operation_sequence)}`,
    );
  }

  if (artifact.request_timestamp_utc !== expectedTimestamp) {
    fail(
      "request_artifact_mismatch",
      `Request artifact "${relPath}" (${expectedOpLabel}) request_timestamp_utc (${String(artifact.request_timestamp_utc)}) !== bundle (${String(expectedTimestamp)})`,
    );
  }

  if (artifact.method !== expectedMethod) {
    fail(
      "request_artifact_mismatch",
      `Request artifact "${relPath}" (${expectedOpLabel}) method (${String(artifact.method)}) !== ${expectedMethod}`,
    );
  }

  if (!expectedRequestObj || typeof expectedRequestObj !== "object") {
    return;
  }

  if (expectedMethod === EXT01_CONSTANTS.SUPPLY_METHOD) {
    if (artifact.commitment !== expectedRequestObj.commitment) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) commitment mismatch`);
    }
    if (artifact.lp_mint !== expectedRequestObj.lp_mint) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) lp_mint mismatch`);
    }
    if (expectedRequestObj.minContextSlot !== undefined && artifact.minContextSlot !== expectedRequestObj.minContextSlot) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) minContextSlot mismatch`);
    }
  } else if (expectedMethod === EXT01_CONSTANTS.METHOD) {
    if (artifact.commitment !== expectedRequestObj.commitment) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) commitment mismatch`);
    }
    if (artifact.encoding !== expectedRequestObj.encoding) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) encoding mismatch`);
    }
    if (artifact.token_program !== expectedRequestObj.token_program) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) token_program mismatch`);
    }
    if (artifact.lp_mint !== expectedRequestObj.lp_mint) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) lp_mint mismatch`);
    }
    if (stableCanonicalJson(artifact.filters) !== stableCanonicalJson(expectedRequestObj.filters)) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) filters mismatch`);
    }
    if (artifact.limit !== expectedRequestObj.limit) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) limit mismatch`);
    }
    if (artifact.withContext !== expectedRequestObj.withContext) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) withContext mismatch`);
    }
    if (artifact.minContextSlot !== expectedRequestObj.minContextSlot) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) minContextSlot mismatch`);
    }
    const expectedCursor = expectedRequestObj.paginationKey ?? null;
    const actualCursor = artifact.paginationKey ?? null;
    if (actualCursor !== expectedCursor) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) paginationKey mismatch`);
    }
  }
}

function validateEvidenceBinding(bundle, evidenceDir, opts, fail) {
  const failedResult = (verifiedFiles = 0) => ({
    status: "VERIFICATION_FAILED",
    fileIntegrityVerified: false,
    responseConsistencyVerified: false,
    requestArtifactBinding: "FAILED",
    verifiedFiles,
  });

  if (typeof evidenceDir !== "string" || evidenceDir.trim() === "") {
    fail("invalid_evidence_dir", "evidenceDir must be a non-empty directory path");
    return failedResult(0);
  }
  let rootReal;
  try {
    const st = statSync(evidenceDir);
    if (!st.isDirectory()) {
      fail("invalid_evidence_dir", "evidenceDir is not a directory");
      return failedResult(0);
    }
    rootReal = realpathSync(evidenceDir);
  } catch {
    fail("invalid_evidence_dir", "evidenceDir does not exist or is unreadable");
    return failedResult(0);
  }

  const binding = bundle.evidence_binding;
  if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
    fail("missing_evidence_binding", "bundle.evidence_binding is required when verifying against --evidence-dir");
    return failedResult(0);
  }
  rejectUnknownKeys(binding, ALLOWED_EVIDENCE_BINDING_KEYS, "unapproved_evidence_binding_field", "bundle.evidence_binding", fail);

  const sumsRel = binding.sha256sums_file ?? "hashes/SHA256SUMS";
  const sumsResolved = resolveSafeEvidencePath(rootReal, sumsRel);
  if (!sumsResolved) {
    fail("missing_sha256sums", `SHA256SUMS file "${String(sumsRel)}" is missing, invalid, or outside evidenceDir`);
    return failedResult(0);
  }

  const shaMap = new Map();
  let sumsRaw;
  try {
    sumsRaw = readFileSync(sumsResolved.absPath, "utf8");
  } catch {
    fail("invalid_sha256sums", "Failed to read SHA256SUMS file");
    return failedResult(0);
  }

  const lines = sumsRaw.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) {
    fail("invalid_sha256sums", "SHA256SUMS file is empty");
    return failedResult(0);
  }
  for (const line of lines) {
    const m = SHA256_LINE_RE.exec(line);
    if (!m) {
      fail("invalid_sha256sums", "Malformed line in SHA256SUMS");
      continue;
    }
    const digest = m[1];
    const rawRel = m[2];
    const norm = normalize(rawRel).replace(/\\/g, "/");
    if (
      rawRel !== norm ||
      isAbsolute(rawRel) ||
      rawRel.includes("\\") ||
      rawRel.startsWith("./") ||
      norm === "." ||
      norm === ".." ||
      norm.startsWith("../") ||
      norm.includes("/../")
    ) {
      fail("invalid_sha256sums", `Unsafe or non-canonical path in SHA256SUMS: ${rawRel}`);
      continue;
    }
    if (norm === sumsResolved.relPath) {
      fail("invalid_sha256sums", "SHA256SUMS must not hash itself");
      continue;
    }
    if (shaMap.has(norm)) {
      fail("invalid_sha256sums", `Duplicate SHA256SUMS entry for ${norm}`);
      continue;
    }
    shaMap.set(norm, digest);
  }

  // Verify every file listed in SHA256SUMS exists safely inside evidenceDir and matches its SHA-256 digest
  const verifiedDigestMap = new Map();
  let verifiedFiles = 0;
  for (const [rel, expectedDigest] of shaMap.entries()) {
    const resolved = resolveSafeEvidencePath(rootReal, rel);
    if (!resolved) {
      fail("missing_evidence_file", `Evidence file listed in SHA256SUMS is missing or unsafe: ${rel}`);
      continue;
    }
    const fileBytes = readFileSync(resolved.absPath);
    const actualDigest = createHash("sha256").update(fileBytes).digest("hex");
    if (actualDigest !== expectedDigest) {
      fail("sha256_mismatch", `SHA-256 digest mismatch for ${rel}`);
      continue;
    }
    verifiedDigestMap.set(rel, actualDigest);
    verifiedFiles++;
  }

  // Finding 1: Require exact input bundle to be inside evidenceDir, covered by SHA256SUMS,
  // digest-verified, and identical to the parsed bundle content.
  const bundleRelFromBinding = binding.bundle_file;
  const bundleResolved = resolveSafeEvidencePath(rootReal, bundleRelFromBinding);
  if (!bundleResolved) {
    fail(
      "missing_bundle_file_binding",
      `evidence_binding.bundle_file "${String(bundleRelFromBinding)}" is missing, invalid, symlinked, or outside evidenceDir`,
    );
  } else {
    if (opts.inputPath !== undefined) {
      const safeInput = resolveSafeInputPathWithinEvidenceDir(rootReal, opts.inputPath);
      if (!safeInput) {
        fail(
          "unsafe_input_bundle_path",
          `--input path "${String(opts.inputPath)}" does not resolve unambiguously to a regular non-symlink file inside evidenceDir`,
        );
      } else if (safeInput.relPath !== bundleResolved.relPath) {
        fail(
          "input_bundle_path_mismatch",
          `--input path resolves to "${safeInput.relPath}" but evidence_binding.bundle_file is "${bundleResolved.relPath}"`,
        );
      }
    }
    if (!shaMap.has(bundleResolved.relPath)) {
      fail(
        "missing_bundle_sha256_entry",
        `Input bundle "${bundleResolved.relPath}" is not covered by SHA256SUMS`,
      );
    } else if (verifiedDigestMap.has(bundleResolved.relPath)) {
      const diskBytes = readFileSync(bundleResolved.absPath);
      if (opts.inputRawBytes instanceof Uint8Array) {
        const parsedDigest = createHash("sha256").update(opts.inputRawBytes).digest("hex");
        const diskDigest = verifiedDigestMap.get(bundleResolved.relPath);
        if (parsedDigest !== diskDigest) {
          fail(
            "input_bundle_content_mismatch",
            `Parsed --input bytes digest does not match SHA256SUMS-verified "${bundleResolved.relPath}"`,
          );
        }
      }
      try {
        const diskBundle = JSON.parse(diskBytes.toString("utf8"));
        if (stableCanonicalJson(diskBundle) !== stableCanonicalJson(bundle)) {
          fail(
            "input_bundle_content_mismatch",
            `Parsed bundle content does not match SHA256SUMS-verified "${bundleResolved.relPath}"`,
          );
        }
      } catch {
        fail("malformed_evidence_json", `Input bundle "${bundleResolved.relPath}" is not valid JSON`);
      }
    }
  }

  const boundPaths = new Set();
  if (bundleResolved) boundPaths.add(bundleResolved.relPath);

  const readAndBindJson = (relPath, label, { allowDuplicatePath = false } = {}) => {
    const resolved = resolveSafeEvidencePath(rootReal, relPath);
    if (!resolved) {
      fail("missing_evidence_file", `${label} file "${String(relPath)}" is missing or unsafe`);
      return null;
    }
    if (!allowDuplicatePath && boundPaths.has(resolved.relPath)) {
      fail("duplicate_bound_evidence_file", `${label} reuses already-bound file "${resolved.relPath}"`);
    }
    boundPaths.add(resolved.relPath);
    if (!shaMap.has(resolved.relPath)) {
      fail("missing_sha256_entry", `${label} file "${resolved.relPath}" is not covered by SHA256SUMS`);
    }
    try {
      const rawText = readFileSync(resolved.absPath, "utf8");
      return { parsed: JSON.parse(rawText), rawText, relPath: resolved.relPath };
    } catch {
      fail("malformed_evidence_json", `${label} file "${resolved.relPath}" is not valid JSON`);
      return null;
    }
  };

  // Bind genesis_hash raw response
  const genesisRaw = readAndBindJson(binding.genesis_file, "genesis_file");
  if (genesisRaw !== null && bundle.genesis_hash && typeof bundle.genesis_hash === "object") {
    const rawResult = genesisRaw.parsed && typeof genesisRaw.parsed === "object" ? genesisRaw.parsed.result : undefined;
    if (rawResult !== bundle.genesis_hash.result) {
      fail("evidence_payload_mismatch", "genesis_file result does not match bundle.genesis_hash.result");
    }
  }

  // Bind initial_supply raw response
  const initRaw = readAndBindJson(binding.initial_supply_file, "initial_supply_file");
  if (initRaw !== null && bundle.initial_supply && typeof bundle.initial_supply === "object") {
    if (stableCanonicalJson(initRaw.parsed?.result) !== stableCanonicalJson(bundle.initial_supply.result)) {
      fail("evidence_payload_mismatch", "initial_supply_file result does not match bundle.initial_supply.result");
    }
  }

  // Bind every page raw response
  const pages = Array.isArray(bundle.pages) ? bundle.pages : [];
  if (!Array.isArray(binding.page_files) || binding.page_files.length !== pages.length) {
    fail(
      "invalid_evidence_binding",
      `evidence_binding.page_files length (${Array.isArray(binding.page_files) ? binding.page_files.length : "non-array"}) must equal bundle.pages.length (${pages.length})`,
    );
  } else {
    for (let i = 0; i < pages.length; i++) {
      const pageRaw = readAndBindJson(binding.page_files[i], `page_files[${i}]`);
      if (pageRaw !== null && pages[i] && typeof pages[i] === "object") {
        if (stableCanonicalJson(pageRaw.parsed?.result) !== stableCanonicalJson(pages[i].result)) {
          fail("evidence_payload_mismatch", `page_files[${i}] result does not match bundle.pages[${i}].result`);
        }
      }
    }
  }

  // Bind final_supply raw response
  const finalRaw = readAndBindJson(binding.final_supply_file, "final_supply_file");
  if (finalRaw !== null && bundle.final_supply && typeof bundle.final_supply === "object") {
    if (stableCanonicalJson(finalRaw.parsed?.result) !== stableCanonicalJson(bundle.final_supply.result)) {
      fail("evidence_payload_mismatch", "final_supply_file result does not match bundle.final_supply.result");
    }
  }

  // Finding 6: Sanitized request artifact binding vs. operator-recorded-only mode
  const captureMode = binding.request_capture_mode;
  if (
    captureMode !== undefined &&
    captureMode !== "CAPTURED_SANITIZED_ARTIFACTS" &&
    captureMode !== "OPERATOR_RECORDED_ONLY"
  ) {
    fail(
      "invalid_request_capture_mode",
      `evidence_binding.request_capture_mode must be "CAPTURED_SANITIZED_ARTIFACTS" or "OPERATOR_RECORDED_ONLY", got ${String(captureMode)}`,
    );
  }

  let requestArtifactBinding = "OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED";
  const hasRequestFiles = binding.request_files !== undefined && binding.request_files !== null;

  if (captureMode === "OPERATOR_RECORDED_ONLY" && hasRequestFiles) {
    fail(
      "conflicting_request_capture_mode",
      "evidence_binding.request_capture_mode is OPERATOR_RECORDED_ONLY but request_files was supplied",
    );
  } else if (captureMode === "CAPTURED_SANITIZED_ARTIFACTS" && !hasRequestFiles) {
    fail(
      "missing_request_artifact",
      "evidence_binding.request_capture_mode is CAPTURED_SANITIZED_ARTIFACTS but request_files is missing",
    );
  } else if (hasRequestFiles) {
    const rf = binding.request_files;
    if (typeof rf !== "object" || Array.isArray(rf)) {
      fail("invalid_request_artifact_binding", "evidence_binding.request_files must be an object");
      requestArtifactBinding = "FAILED";
    } else {
      rejectUnknownKeys(rf, ALLOWED_REQUEST_FILES_KEYS, "unapproved_request_files_field", "bundle.evidence_binding.request_files", fail);
      const seenOpIds = new Set();
      let seq = 1;

      const genReq = readAndBindJson(rf.genesis_file, "request_files.genesis_file");
      if (genReq !== null) {
        validateSingleRequestArtifact({
          artifact: genReq.parsed,
          rawText: genReq.rawText,
          relPath: genReq.relPath,
          expectedOpLabel: "genesis_hash",
          expectedSequence: seq,
          expectedTimestamp: bundle.genesis_hash?.request_timestamp_utc,
          expectedMethod: EXT01_CONSTANTS.GENESIS_METHOD,
          expectedRequestObj: bundle.genesis_hash?.request,
          seenOpIds,
          fail,
        });
      }
      seq++;

      const initReq = readAndBindJson(rf.initial_supply_file, "request_files.initial_supply_file");
      if (initReq !== null) {
        validateSingleRequestArtifact({
          artifact: initReq.parsed,
          rawText: initReq.rawText,
          relPath: initReq.relPath,
          expectedOpLabel: "initial_supply",
          expectedSequence: seq,
          expectedTimestamp: bundle.initial_supply?.request_timestamp_utc,
          expectedMethod: EXT01_CONSTANTS.SUPPLY_METHOD,
          expectedRequestObj: bundle.initial_supply?.request,
          seenOpIds,
          fail,
        });
      }
      seq++;

      if (!Array.isArray(rf.page_files) || rf.page_files.length !== pages.length) {
        fail(
          "missing_request_artifact",
          `evidence_binding.request_files.page_files length (${Array.isArray(rf.page_files) ? rf.page_files.length : "non-array"}) must equal bundle.pages.length (${pages.length})`,
        );
      } else {
        for (let i = 0; i < pages.length; i++) {
          const pageReq = readAndBindJson(rf.page_files[i], `request_files.page_files[${i}]`);
          if (pageReq !== null) {
            validateSingleRequestArtifact({
              artifact: pageReq.parsed,
              rawText: pageReq.rawText,
              relPath: pageReq.relPath,
              expectedOpLabel: `pages[${i}]`,
              expectedSequence: seq,
              expectedTimestamp: pages[i]?.request_timestamp_utc,
              expectedMethod: EXT01_CONSTANTS.METHOD,
              expectedRequestObj: pages[i]?.request,
              seenOpIds,
              fail,
            });
          }
          seq++;
        }
      }

      const finalReq = readAndBindJson(rf.final_supply_file, "request_files.final_supply_file");
      if (finalReq !== null) {
        validateSingleRequestArtifact({
          artifact: finalReq.parsed,
          rawText: finalReq.rawText,
          relPath: finalReq.relPath,
          expectedOpLabel: "final_supply",
          expectedSequence: seq,
          expectedTimestamp: bundle.final_supply?.request_timestamp_utc,
          expectedMethod: EXT01_CONSTANTS.SUPPLY_METHOD,
          expectedRequestObj: bundle.final_supply?.request,
          seenOpIds,
          fail,
        });
      }

      requestArtifactBinding = "VERIFIED_AGAINST_CAPTURED_REQUEST_ARTIFACTS";
    }
  }

  return {
    status: hasRequestFiles
      ? "VERIFIED_AGAINST_SUPPLIED_MANIFEST"
      : "VERIFIED_RESPONSE_FILES_ONLY_REQUESTS_OPERATOR_RECORDED",
    fileIntegrityVerified: true,
    responseConsistencyVerified: true,
    requestArtifactBinding,
    verifiedFiles,
  };
}

/**
 * Validate a complete EXT-01 run bundle offline.
 * Returns a deterministic classification:
 *   - "PARTIALLY VERIFIED" (maximum possible ceiling for EXT-01)
 *   - "BLOCKED" (any failure, anomaly, missing owner approval, incomplete pagination, or mismatch)
 */
export function validateExt01Bundle(bundle, opts = {}) {
  const failures = [];
  const fail = (code, detail) => {
    failures.push({ code, detail });
  };

  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
    return {
      classification: "BLOCKED",
      valid: false,
      failures: [{ code: "malformed_bundle", detail: "Bundle must be a JSON object" }],
    };
  }

  // Resolve governance approval policies:
  // - Finding 3 (pagination limits): canonically owner-approved via D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01.
  // - Finding 5 (Helius hostname): canonically owner-approved via D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01.
  const defaultLimitsPolicy =
    EXT01_CONSTANTS.APPROVED_PAGINATION_LIMITS_REF !== null
      ? {
          approval_ref: EXT01_CONSTANTS.APPROVED_PAGINATION_LIMITS_REF,
          limit: EXT01_CONSTANTS.APPROVED_LIMIT,
          max_pages: EXT01_CONSTANTS.APPROVED_MAX_PAGES,
        }
      : null;

  const limitsPolicy =
    opts.approvedPaginationLimits === null
      ? null
      : opts.approvedPaginationLimits &&
          typeof opts.approvedPaginationLimits === "object" &&
          typeof opts.approvedPaginationLimits.approval_ref === "string" &&
          opts.approvedPaginationLimits.approval_ref.trim() !== "" &&
          Number.isInteger(opts.approvedPaginationLimits.limit) &&
          opts.approvedPaginationLimits.limit >= 1 &&
          Number.isInteger(opts.approvedPaginationLimits.max_pages) &&
          opts.approvedPaginationLimits.max_pages >= 1
        ? opts.approvedPaginationLimits
        : defaultLimitsPolicy;

  const targetLimit = limitsPolicy ? limitsPolicy.limit : EXT01_CONSTANTS.APPROVED_LIMIT;
  const targetMaxPages = limitsPolicy ? limitsPolicy.max_pages : EXT01_CONSTANTS.APPROVED_MAX_PAGES;

  const defaultHostnamePolicy =
    EXT01_CONSTANTS.APPROVED_HOSTNAME_REF !== null && EXT01_CONSTANTS.APPROVED_HELIUS_HOSTNAMES.length > 0
      ? {
          approval_ref: EXT01_CONSTANTS.APPROVED_HOSTNAME_REF,
          allowlist: EXT01_CONSTANTS.APPROVED_HELIUS_HOSTNAMES,
        }
      : null;

  const hostnamePolicy =
    opts.approvedProviderHostname === null
      ? null
      : opts.approvedProviderHostname &&
          typeof opts.approvedProviderHostname === "object" &&
          typeof opts.approvedProviderHostname.approval_ref === "string" &&
          opts.approvedProviderHostname.approval_ref.trim() !== "" &&
          typeof opts.approvedProviderHostname.hostname === "string" &&
          BARE_HOSTNAME_RE.test(opts.approvedProviderHostname.hostname)
        ? {
            approval_ref: opts.approvedProviderHostname.approval_ref,
            allowlist: [opts.approvedProviderHostname.hostname],
          }
        : defaultHostnamePolicy;

  // 0. Caller option bounds — never permit overriding active pagination limits
  if (opts.maxPages !== undefined) {
    if (!Number.isInteger(opts.maxPages) || opts.maxPages < 1) {
      fail("caller_max_pages_override_rejected", `Caller maxPages must equal ${targetMaxPages}, got ${String(opts.maxPages)}`);
    } else if (opts.maxPages > targetMaxPages) {
      fail(
        "caller_max_pages_exceeds_cap",
        `Caller maxPages ${opts.maxPages} exceeds configured cap ${targetMaxPages}`,
      );
    } else if (opts.maxPages !== targetMaxPages) {
      fail(
        "caller_max_pages_override_rejected",
        `Caller maxPages ${opts.maxPages} cannot alter configured cap ${targetMaxPages}`,
      );
    }
  }
  if (opts.limit !== undefined) {
    if (!Number.isInteger(opts.limit) || opts.limit < 1) {
      fail("caller_limit_override_rejected", `Caller limit must equal ${targetLimit}, got ${String(opts.limit)}`);
    } else if (opts.limit > targetLimit) {
      fail(
        "caller_limit_exceeds_cap",
        `Caller limit ${opts.limit} exceeds configured limit ${targetLimit}`,
      );
    } else if (opts.limit !== targetLimit) {
      fail(
        "caller_limit_override_rejected",
        `Caller limit ${opts.limit} cannot alter configured limit ${targetLimit}`,
      );
    }
  }

  // 1. Authorization, Operator, Execution Environment & Structured Cluster Identity Gate
  if (bundle.authorization_id !== EXT01_CONSTANTS.AUTH_ID) {
    fail("invalid_authorization_id", `Expected authorization_id ${EXT01_CONSTANTS.AUTH_ID}, got ${String(bundle.authorization_id)}`);
  }
  if (bundle.operator !== EXT01_CONSTANTS.OPERATOR) {
    fail("invalid_operator", `Expected operator ${EXT01_CONSTANTS.OPERATOR}, got ${String(bundle.operator)}`);
  }
  if (bundle.execution_environment !== EXT01_CONSTANTS.EXECUTION_ENVIRONMENT) {
    fail(
      "invalid_execution_environment",
      `Expected execution_environment "${EXT01_CONSTANTS.EXECUTION_ENVIRONMENT}", got ${String(bundle.execution_environment)}`,
    );
  }

  // Finding 2: Structured Mainnet-Beta genesis operation (cluster identity only; distinct from provider identity)
  const genesisCheck = validateGenesisOperation(bundle.genesis_hash, fail);

  // Finding 5: Safe Provider Identity Gate (distinct from cluster genesis hash; fail closed without owner hostname approval)
  let providerHostnameApprovalStatus = hostnamePolicy ? "UNVERIFIED_OR_MISMATCHED" : "UNAPPROVED_PENDING_OWNER_CONFIRMATION";
  const pid = bundle.provider_identity;
  if (!pid || typeof pid !== "object" || Array.isArray(pid)) {
    fail("missing_provider_identity", "bundle.provider_identity is required (provider, endpoint_secret_ref, classification_method, endpoint_hostname)");
  } else {
    rejectUnknownKeys(pid, ALLOWED_PROVIDER_IDENTITY_KEYS, "unapproved_provider_identity_field", "bundle.provider_identity", fail);
    if (pid.provider !== EXT01_CONSTANTS.PROVIDER) {
      fail("invalid_provider_identity", `provider_identity.provider must be ${EXT01_CONSTANTS.PROVIDER}, got ${String(pid.provider)}`);
    }
    if (pid.endpoint_secret_ref !== EXT01_CONSTANTS.ENDPOINT_SECRET_REF) {
      fail(
        "invalid_provider_identity",
        `provider_identity.endpoint_secret_ref must be ${EXT01_CONSTANTS.ENDPOINT_SECRET_REF}, got ${String(pid.endpoint_secret_ref)}`,
      );
    }
    if (pid.classification_method !== "hostname_allowlist") {
      fail(
        "invalid_provider_identity",
        `provider_identity.classification_method must be "hostname_allowlist", got ${String(pid.classification_method)}`,
      );
    }
    if (typeof pid.endpoint_hostname !== "string" || pid.endpoint_hostname.trim() === "") {
      fail("invalid_provider_identity", "provider_identity.endpoint_hostname must be a non-empty bare lowercase hostname");
    } else if (SECRET_OR_URL_RE.test(pid.endpoint_hostname) || !BARE_HOSTNAME_RE.test(pid.endpoint_hostname)) {
      fail(
        "unsafe_endpoint_value",
        "provider_identity.endpoint_hostname must be a bare lowercase hostname with no URL scheme, port, path, query, or credentials",
      );
    } else if (!hostnamePolicy) {
      fail(
        "provider_hostname_approval_missing",
        "No source-backed owner approval exists for the Helius endpoint hostname; explicit owner confirmation of the exact hostname is required",
      );
    } else {
      if (typeof pid.hostname_approval_ref !== "string" || pid.hostname_approval_ref.trim() === "") {
        fail("missing_provider_hostname_approval_ref", "provider_identity.hostname_approval_ref is required");
      } else if (pid.hostname_approval_ref !== hostnamePolicy.approval_ref) {
        fail(
          "invalid_provider_hostname_approval_ref",
          `provider_identity.hostname_approval_ref "${pid.hostname_approval_ref}" does not match approved reference "${hostnamePolicy.approval_ref}"`,
        );
      }
      if (!hostnamePolicy.allowlist.includes(pid.endpoint_hostname)) {
        fail(
          "unapproved_provider_hostname",
          `provider_identity.endpoint_hostname "${pid.endpoint_hostname}" is not in owner-approved Helius allowlist (${hostnamePolicy.allowlist.join(", ")})`,
        );
      } else if (pid.hostname_approval_ref === hostnamePolicy.approval_ref) {
        providerHostnameApprovalStatus =
          hostnamePolicy === defaultHostnamePolicy
            ? EXT01_CONSTANTS.PROVIDER_HOSTNAME_APPROVAL_STATUS
            : "APPROVED_VIA_EXPLICIT_POLICY";
      }
    }
  }

  // 2. Complete Approved Request Configuration Gate (fail closed on missing/mismatched fields)
  let paginationLimitsApprovalStatus = limitsPolicy ? "UNVERIFIED_OR_MISMATCHED" : "UNAPPROVED_PROPOSED_PENDING_OWNER_AMENDMENT";
  const cfg = bundle.config;
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
    fail("missing_config", "Complete bundle.config object is required");
  } else {
    rejectUnknownKeys(cfg, ALLOWED_CONFIG_KEYS, "unapproved_config_field", "bundle.config", fail);
    if (cfg.data_size_filter !== undefined && cfg.data_size_filter !== null) {
      fail("prohibited_data_size_filter", `config.data_size_filter must be null or omitted, got ${String(cfg.data_size_filter)}`);
    }
    if (cfg.cluster !== EXT01_CONSTANTS.NETWORK) {
      fail("invalid_cluster", `Expected cluster ${EXT01_CONSTANTS.NETWORK}, got ${String(cfg.cluster)}`);
    }
    if (cfg.expected_genesis_hash !== undefined && cfg.expected_genesis_hash !== EXT01_CONSTANTS.MAINNET_GENESIS_HASH) {
      fail(
        "cluster_mismatch",
        `config.expected_genesis_hash (${String(cfg.expected_genesis_hash)}) !== ${EXT01_CONSTANTS.MAINNET_GENESIS_HASH}`,
      );
    }
    if (typeof cfg.provider !== "string" || cfg.provider.trim() === "") {
      fail("missing_provider", "config.provider is required");
    } else if (cfg.provider !== EXT01_CONSTANTS.PROVIDER) {
      fail("invalid_provider", `Expected provider ${EXT01_CONSTANTS.PROVIDER}, got ${cfg.provider}`);
    }
    if (typeof cfg.endpoint_secret_ref !== "string" || cfg.endpoint_secret_ref.trim() === "") {
      fail("missing_endpoint_secret_ref", `config.endpoint_secret_ref must be ${EXT01_CONSTANTS.ENDPOINT_SECRET_REF}`);
    } else if (SECRET_OR_URL_RE.test(cfg.endpoint_secret_ref)) {
      fail("unsafe_endpoint_value", "config.endpoint_secret_ref must be the secret reference name only, never a URL or credential");
    } else if (cfg.endpoint_secret_ref !== EXT01_CONSTANTS.ENDPOINT_SECRET_REF) {
      fail(
        "invalid_endpoint_secret_ref",
        `Expected endpoint_secret_ref ${EXT01_CONSTANTS.ENDPOINT_SECRET_REF}, got ${cfg.endpoint_secret_ref}`,
      );
    }
    if (typeof cfg.method !== "string" || cfg.method.trim() === "") {
      fail("missing_method", "config.method is required");
    } else if (cfg.method !== EXT01_CONSTANTS.METHOD) {
      fail("invalid_method", `Expected method ${EXT01_CONSTANTS.METHOD}, got ${cfg.method}`);
    }
    if (cfg.commitment !== EXT01_CONSTANTS.COMMITMENT) {
      fail("invalid_commitment", `Expected commitment ${EXT01_CONSTANTS.COMMITMENT}, got ${String(cfg.commitment)}`);
    }
    if (cfg.encoding !== EXT01_CONSTANTS.ENCODING) {
      fail("invalid_encoding", `Expected encoding ${EXT01_CONSTANTS.ENCODING}, got ${String(cfg.encoding)}`);
    }
    if (cfg.token_program !== EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID) {
      fail("invalid_token_program", `Expected SPL Token program ${EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID}, got ${String(cfg.token_program)}`);
    }
    if (cfg.lp_mint !== EXT01_CONSTANTS.LP_MINT) {
      fail("invalid_lp_mint", `Expected LP mint ${EXT01_CONSTANTS.LP_MINT}, got ${String(cfg.lp_mint)}`);
    }
    if (cfg.pool_address !== undefined && cfg.pool_address !== EXT01_CONSTANTS.POOL_ADDRESS) {
      fail("invalid_pool_address", `Expected pool ${EXT01_CONSTANTS.POOL_ADDRESS}, got ${String(cfg.pool_address)}`);
    }
    if (cfg.with_context !== true) {
      fail("invalid_with_context", `Expected config.with_context === true, got ${String(cfg.with_context)}`);
    }

    // Filters: require exact LP mint memcmp at offset 0 and prohibit any dataSize filter
    if (!Array.isArray(cfg.filters) || cfg.filters.length === 0) {
      fail("invalid_mint_filter", "config.filters must contain the LP mint memcmp filter at offset 0");
    } else {
      const hasDataSize = cfg.filters.some((f) => f && typeof f === "object" && Object.prototype.hasOwnProperty.call(f, "dataSize"));
      if (hasDataSize) {
        fail("prohibited_data_size_filter", "Fixed dataSize filter is prohibited under EXT-01");
      }
      if (!isApprovedMintFilterList(cfg.filters)) {
        fail("invalid_mint_filter", `config.filters must be exactly [{ memcmp: { offset: 0, bytes: "${EXT01_CONSTANTS.LP_MINT}" } }]`);
      }
    }

    // Finding 3: Pagination limits governance approval gate + strict numeric validation
    if (!limitsPolicy) {
      fail(
        "pagination_limits_unapproved",
        `Numeric pagination limits (limit=${EXT01_CONSTANTS.APPROVED_LIMIT}, max_pages=${EXT01_CONSTANTS.APPROVED_MAX_PAGES}) lack a canonical owner approval reference amending ${EXT01_CONSTANTS.AUTH_ID}`,
      );
    } else {
      if (typeof cfg.pagination_limits_approval_ref !== "string" || cfg.pagination_limits_approval_ref.trim() === "") {
        fail("missing_pagination_limits_approval_ref", "config.pagination_limits_approval_ref is required");
      } else if (cfg.pagination_limits_approval_ref !== limitsPolicy.approval_ref) {
        fail(
          "invalid_pagination_limits_approval_ref",
          `config.pagination_limits_approval_ref "${cfg.pagination_limits_approval_ref}" does not match approved reference "${limitsPolicy.approval_ref}"`,
        );
      } else {
        paginationLimitsApprovalStatus =
          limitsPolicy === defaultLimitsPolicy
            ? EXT01_CONSTANTS.PAGINATION_LIMITS_APPROVAL_STATUS
            : "APPROVED_VIA_EXPLICIT_POLICY";
      }
    }

    if (!Number.isInteger(cfg.limit) || cfg.limit < 1) {
      fail("invalid_limit", `config.limit must be a positive integer equal to ${targetLimit}, got ${String(cfg.limit)}`);
    } else if (cfg.limit > targetLimit) {
      fail("limit_exceeds_cap", `config.limit ${cfg.limit} exceeds configured limit ${targetLimit}`);
    } else if (cfg.limit !== targetLimit) {
      fail("invalid_limit", `config.limit ${cfg.limit} does not match configured limit ${targetLimit}`);
    }

    if (!Number.isInteger(cfg.max_pages) || cfg.max_pages < 1) {
      fail("invalid_max_pages", `config.max_pages must be a positive integer equal to ${targetMaxPages}, got ${String(cfg.max_pages)}`);
    } else if (cfg.max_pages > targetMaxPages) {
      fail("max_pages_exceeds_cap", `config.max_pages ${cfg.max_pages} exceeds configured cap ${targetMaxPages}`);
    } else if (cfg.max_pages !== targetMaxPages) {
      fail("invalid_max_pages", `config.max_pages ${cfg.max_pages} does not match configured cap ${targetMaxPages}`);
    }
  }

  // 3. Initial Supply & Standardized Anchor-Slot Provenance
  // Anchor slot MUST be derived strictly from initial finalized getTokenSupply result.context.slot.
  let initTs = { ok: false, reqMs: null, respMs: null };
  if (bundle.initial_supply && typeof bundle.initial_supply === "object") {
    validateSupplyRequestEvidence(bundle.initial_supply.request, "initial_supply", undefined, fail);
    initTs = validateOperationTimestamps(bundle.initial_supply, "initial_supply", fail);
    // Finding 2: Enforce genesis operation precedes initial supply anchoring
    if (genesisCheck.respMs !== null && initTs.reqMs !== null && initTs.reqMs < genesisCheck.respMs) {
      fail(
        "non_monotonic_timestamp",
        `initial_supply.request_timestamp_utc (${bundle.initial_supply.request_timestamp_utc}) precedes genesis_hash.response_timestamp_utc (${bundle.genesis_hash.response_timestamp_utc})`,
      );
    }
  }
  const initSupply = validateSupplyResponse(bundle.initial_supply, "initial_supply", null);
  if (!initSupply.ok) {
    fail("initial_supply_failed", initSupply.reason);
  }
  const anchorSlot = initSupply.ok ? initSupply.slot : null;

  if (anchorSlot === null) {
    fail("missing_anchor_slot", "Valid integer anchor slot from initial finalized getTokenSupply result.context.slot is required");
  } else {
    if (bundle.anchor_slot !== undefined && bundle.anchor_slot !== anchorSlot) {
      fail(
        "anchor_slot_mismatch",
        `bundle.anchor_slot (${String(bundle.anchor_slot)}) does not match initial finalized getTokenSupply result.context.slot (${anchorSlot})`,
      );
    }
  }

  // Validate explicit anchor_provenance record (method, commitment, lp_mint, response_context_slot, timestamp_utc)
  const prov = bundle.anchor_provenance;
  if (!prov || typeof prov !== "object" || Array.isArray(prov)) {
    fail(
      "missing_anchor_provenance",
      "bundle.anchor_provenance is required (method, commitment, lp_mint, response_context_slot, timestamp_utc)",
    );
  } else {
    rejectUnknownKeys(prov, ALLOWED_ANCHOR_PROVENANCE_KEYS, "unapproved_anchor_provenance_field", "bundle.anchor_provenance", fail);
    if (prov.method !== EXT01_CONSTANTS.SUPPLY_METHOD) {
      fail("invalid_anchor_provenance", `anchor_provenance.method must be ${EXT01_CONSTANTS.SUPPLY_METHOD}, got ${String(prov.method)}`);
    }
    if (prov.commitment !== EXT01_CONSTANTS.COMMITMENT) {
      fail("invalid_anchor_provenance", `anchor_provenance.commitment must be ${EXT01_CONSTANTS.COMMITMENT}, got ${String(prov.commitment)}`);
    }
    if (prov.lp_mint !== EXT01_CONSTANTS.LP_MINT) {
      fail("invalid_anchor_provenance", `anchor_provenance.lp_mint must be ${EXT01_CONSTANTS.LP_MINT}, got ${String(prov.lp_mint)}`);
    }
    if (!Number.isSafeInteger(prov.response_context_slot) || (anchorSlot !== null && prov.response_context_slot !== anchorSlot)) {
      fail(
        "anchor_slot_mismatch",
        `anchor_provenance.response_context_slot (${String(prov.response_context_slot)}) must match initial getTokenSupply result.context.slot (${String(anchorSlot)})`,
      );
    }
    const anchorTsMs = parseStrictUtcTimestampMs(prov.timestamp_utc);
    if (anchorTsMs === null) {
      fail("invalid_anchor_provenance", `anchor_provenance.timestamp_utc must be a valid calendar UTC ISO-8601 timestamp, got ${String(prov.timestamp_utc)}`);
    } else if (!isInsideApprovedWindow(anchorTsMs)) {
      fail(
        "outside_execution_window",
        `anchor_provenance.timestamp_utc (${prov.timestamp_utc}) is outside approved window [${EXT01_CONSTANTS.WINDOW_START_UTC}, ${EXT01_CONSTANTS.WINDOW_END_UTC})`,
      );
    } else if (initTs.reqMs !== null && initTs.respMs !== null && (anchorTsMs < initTs.reqMs || anchorTsMs > initTs.respMs)) {
      fail(
        "invalid_anchor_provenance",
        `anchor_provenance.timestamp_utc (${prov.timestamp_utc}) must fall within initial_supply request/response interval`,
      );
    }
  }

  // Validate config.min_context_slot matches the derived anchor_slot
  if (cfg && typeof cfg === "object" && !Array.isArray(cfg)) {
    if (!Number.isSafeInteger(cfg.min_context_slot) || cfg.min_context_slot < 0) {
      fail("missing_or_invalid_min_context_slot", `config.min_context_slot must be a non-negative integer, got ${String(cfg.min_context_slot)}`);
    } else if (anchorSlot !== null && cfg.min_context_slot !== anchorSlot) {
      fail(
        "min_context_slot_mismatch",
        `config.min_context_slot (${cfg.min_context_slot}) must equal anchor_slot (${anchorSlot})`,
      );
    }
  }

  // 4. Sequential Paginated Enumeration
  const effectiveMaxPages = targetMaxPages;
  const pages = bundle.pages;
  if (!Array.isArray(pages) || pages.length === 0) {
    fail("missing_pages", "pages array must be non-empty");
  }

  const seenCursors = new Set();
  const seenPubkeys = new Set();
  const duplicatePubkeys = [];
  let initializedCount = 0;
  let initializedSum = 0n;
  let frozenCount = 0;
  let frozenSum = 0n;
  let totalEnumeratedSum = 0n;
  let paginationCompletedCleanly = false;
  let minObservedSlot = null;
  let maxObservedSlot = null;
  let lastCursor = null;
  let prevStepEndMs = initTs.respMs;

  if (Array.isArray(pages)) {
    for (let i = 0; i < pages.length; i++) {
      const pageNum = i + 1;
      if (pageNum > effectiveMaxPages) {
        fail("page_cap_exceeded", `Exceeded max_pages=${effectiveMaxPages}`);
        break;
      }
      const p = pages[i];
      if (!p || typeof p !== "object") {
        fail("malformed_provider_response", `Page ${pageNum} is not an object`);
        break;
      }

      // Mandatory per-page request evidence, window timestamps, and sequential cursor-chain validation
      validatePageRequestEvidence(p.request, pageNum, anchorSlot, lastCursor, targetLimit, fail);
      const pageTs = validateOperationTimestamps(p, `pages[${i}]`, fail);
      if (prevStepEndMs !== null && pageTs.reqMs !== null && pageTs.reqMs < prevStepEndMs) {
        fail(
          "non_monotonic_timestamp",
          `Page ${pageNum} request_timestamp_utc (${p.request_timestamp_utc}) precedes previous operation response_timestamp_utc`,
        );
      }
      if (pageTs.respMs !== null) {
        prevStepEndMs = pageTs.respMs;
      }

      if (p.timeout === true) {
        fail("rpc_timeout", `Page ${pageNum} timed out`);
        break;
      }
      if (typeof p.httpStatus !== "number" || !Number.isInteger(p.httpStatus)) {
        fail("missing_or_invalid_http_status", `Page ${pageNum} must have explicit numeric httpStatus === 200, got ${String(p.httpStatus)}`);
        break;
      }
      if (p.httpStatus !== 200) {
        fail("rpc_http_error", `Page ${pageNum} returned HTTP ${p.httpStatus}`);
        break;
      }
      if (p.error !== undefined && p.error !== null) {
        fail("rpc_error", `Page ${pageNum} returned RPC error`);
        break;
      }

      const res = p.result;
      if (!res || typeof res !== "object" || !res.context || typeof res.context !== "object" || !res.value || typeof res.value !== "object") {
        fail("malformed_provider_response", `Page ${pageNum} missing result.context or result.value`);
        break;
      }
      const ctxSlot = res.context.slot;
      if (!Number.isSafeInteger(ctxSlot) || ctxSlot < 0) {
        fail("malformed_provider_response", `Page ${pageNum} invalid result.context.slot`);
        break;
      }
      if (anchorSlot !== null && ctxSlot < anchorSlot) {
        fail("slot_below_anchor", `Page ${pageNum} context slot ${ctxSlot} < anchor_slot ${anchorSlot}`);
      }
      minObservedSlot = minObservedSlot === null ? ctxSlot : Math.min(minObservedSlot, ctxSlot);
      maxObservedSlot = maxObservedSlot === null ? ctxSlot : Math.max(maxObservedSlot, ctxSlot);

      const accounts = res.value.accounts;
      if (!Array.isArray(accounts)) {
        fail("malformed_provider_response", `Page ${pageNum} result.value.accounts is not an array`);
        break;
      }
      if (!Object.prototype.hasOwnProperty.call(res.value, "paginationKey")) {
        fail("malformed_cursor", `Page ${pageNum} missing paginationKey property`);
        break;
      }
      const nextCursor = res.value.paginationKey;
      if (nextCursor !== null && (typeof nextCursor !== "string" || nextCursor.trim() === "")) {
        fail("malformed_cursor", `Page ${pageNum} malformed paginationKey`);
        break;
      }

      if (accounts.length === 0 && nextCursor !== null) {
        fail("empty_page_with_non_null_cursor", `Page ${pageNum} returned 0 accounts with non-null cursor`);
        break;
      }

      // Check repeated / cyclic cursor
      if (nextCursor !== null) {
        if (nextCursor === lastCursor) {
          fail("repeated_cursor", `Page ${pageNum} repeated cursor ${nextCursor}`);
          break;
        }
        if (seenCursors.has(nextCursor)) {
          fail("cyclic_cursor", `Page ${pageNum} cyclic cursor ${nextCursor}`);
          break;
        }
        seenCursors.add(nextCursor);
      }
      lastCursor = nextCursor;

      // Validate accounts on this page
      for (const acct of accounts) {
        const v = validateTokenAccountRecord(acct);
        if (!v.ok) {
          fail("invalid_account_record", `Page ${pageNum}: ${v.reason} (${v.pubkey ?? "unknown"})`);
          continue;
        }
        if (seenPubkeys.has(v.pubkey)) {
          duplicatePubkeys.push(v.pubkey);
          fail("duplicate_account_address", `Page ${pageNum}: duplicate pubkey ${v.pubkey}`);
          continue;
        }
        seenPubkeys.add(v.pubkey);
        totalEnumeratedSum += v.amount;
        if (v.state === "initialized") {
          initializedCount++;
          initializedSum += v.amount;
        } else if (v.state === "frozen") {
          frozenCount++;
          frozenSum += v.amount;
        }
      }

      if (nextCursor === null) {
        paginationCompletedCleanly = true;
        if (i < pages.length - 1) {
          fail("trailing_pages_after_null_cursor", `Found ${pages.length - 1 - i} extra page(s) after null cursor`);
        }
        break;
      } else if (pageNum === effectiveMaxPages) {
        fail("page_cap_exhausted", `Reached max_pages=${effectiveMaxPages} with non-null paginationKey`);
        break;
      } else if (i === pages.length - 1) {
        fail("incomplete_pagination", `Pagination ended at page ${pageNum} with non-null paginationKey`);
        break;
      }
    }
  }

  // 5. Final Supply Read
  if (bundle.final_supply && typeof bundle.final_supply === "object") {
    validateSupplyRequestEvidence(bundle.final_supply.request, "final_supply", anchorSlot, fail);
    const finalTs = validateOperationTimestamps(bundle.final_supply, "final_supply", fail);
    if (prevStepEndMs !== null && finalTs.reqMs !== null && finalTs.reqMs < prevStepEndMs) {
      fail(
        "non_monotonic_timestamp",
        `final_supply.request_timestamp_utc (${bundle.final_supply.request_timestamp_utc}) precedes previous operation response_timestamp_utc`,
      );
    }
  }
  const finalSupply = validateSupplyResponse(bundle.final_supply, "final_supply", anchorSlot);
  if (!finalSupply.ok) {
    fail("final_supply_failed", finalSupply.reason);
  }

  // 6. Supply Reconciliation (BigInt exact + decimals reconciliation)
  let initialSupplyMatch = false;
  let finalSupplyMatch = false;
  let supplyDriftDetected = false;
  let decimalsMatch = false;

  if (initSupply.ok) {
    initialSupplyMatch = totalEnumeratedSum === initSupply.amount;
    if (!initialSupplyMatch) {
      fail("initial_supply_mismatch", `Enumerated ${totalEnumeratedSum} !== initial_supply ${initSupply.amount}`);
    }
  }
  if (finalSupply.ok) {
    finalSupplyMatch = totalEnumeratedSum === finalSupply.amount;
    if (!finalSupplyMatch) {
      fail("final_supply_mismatch", `Enumerated ${totalEnumeratedSum} !== final_supply ${finalSupply.amount}`);
    }
  }
  if (initSupply.ok && finalSupply.ok) {
    if (initSupply.amount !== finalSupply.amount) {
      supplyDriftDetected = true;
      fail("supply_drift", `initial_supply ${initSupply.amount} !== final_supply ${finalSupply.amount}`);
    }
    decimalsMatch = initSupply.decimals === finalSupply.decimals;
    if (!decimalsMatch) {
      fail("supply_decimals_mismatch", `initial_supply decimals (${initSupply.decimals}) !== final_supply decimals (${finalSupply.decimals})`);
    }
  }

  // 7. Evidence File Integrity & Payload Binding (--evidence-dir)
  // Finding 1 & Finding 6: Never overstate integrity as provider/source or request authenticity.
  let evidenceBindingStatus = "UNBOUND_STRUCTURAL_ONLY";
  let evidenceFileIntegrityVerified = false;
  let verifiedEvidenceFileCount = 0;
  const evidenceGuarantees = {
    file_integrity_against_supplied_manifest: "NOT_CHECKED",
    bundle_raw_response_consistency: "NOT_CHECKED",
    request_artifact_binding: "OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED",
    provider_source_authenticity: "UNVERIFIED",
    actual_rpc_request_authenticity: "UNVERIFIED",
    operator_recorded_metadata: "OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED",
  };

  if (opts.evidenceDir !== undefined) {
    const beforeCount = failures.length;
    const bindRes = validateEvidenceBinding(bundle, opts.evidenceDir, opts, fail);
    verifiedEvidenceFileCount = bindRes.verifiedFiles;
    if (failures.length === beforeCount && bindRes.fileIntegrityVerified) {
      evidenceBindingStatus = bindRes.status;
      evidenceFileIntegrityVerified = true;
      evidenceGuarantees.file_integrity_against_supplied_manifest = "VERIFIED";
      evidenceGuarantees.bundle_raw_response_consistency = "VERIFIED";
      evidenceGuarantees.request_artifact_binding = bindRes.requestArtifactBinding;
    } else {
      evidenceBindingStatus = "VERIFICATION_FAILED";
      evidenceFileIntegrityVerified = false;
      evidenceGuarantees.file_integrity_against_supplied_manifest = "FAILED";
      evidenceGuarantees.bundle_raw_response_consistency = "FAILED";
      evidenceGuarantees.request_artifact_binding = "FAILED";
    }
  }

  const passed = failures.length === 0 && paginationCompletedCleanly;
  // Strict EXT-01 ceiling: never "VERIFIED"
  const classification = passed ? "PARTIALLY VERIFIED" : "BLOCKED";

  const evidenceIntegrityNotice = evidenceFileIntegrityVerified
    ? evidenceGuarantees.request_artifact_binding === "VERIFIED_AGAINST_CAPTURED_REQUEST_ARTIFACTS"
      ? "Supplied files (including the input bundle, raw response JSON, and sanitized request artifacts) matched the supplied SHA256SUMS manifest and bundle fields. This checks internal file integrity only and does NOT prove provider/source authenticity, independent manifest trustworthiness, or that the remote provider actually received or executed the recorded requests."
      : "Supplied files (including the input bundle and raw response JSON) matched the supplied SHA256SUMS manifest and bundle response payloads; request parameters are operator-recorded metadata only (OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED). This checks internal file integrity only and does NOT prove provider/source authenticity or actual RPC request authenticity."
    : opts.evidenceDir !== undefined
      ? "Evidence file integrity or binding verification against the supplied SHA256SUMS manifest FAILED. Provider/source authenticity and actual RPC request authenticity remain UNVERIFIED."
      : "Standalone bundle validation checked internal structure and reconciliation only (UNBOUND_STRUCTURAL_ONLY); file integrity against SHA256SUMS was not checked, and provider/source authenticity and actual RPC request authenticity remain UNVERIFIED.";

  return {
    classification,
    valid: passed,
    evidence_binding_status: evidenceBindingStatus,
    evidence_file_integrity_verified: evidenceFileIntegrityVerified,
    verified_evidence_file_count: verifiedEvidenceFileCount,
    evidence_guarantees: evidenceGuarantees,
    evidence_integrity_notice: evidenceIntegrityNotice,
    governance_approval_status: {
      pagination_limits: paginationLimitsApprovalStatus,
      provider_hostname: providerHostnameApprovalStatus,
    },
    pagination_completed: paginationCompletedCleanly,
    pages_processed: Array.isArray(pages) ? pages.length : 0,
    limit: targetLimit,
    max_pages: effectiveMaxPages,
    anchor_slot: anchorSlot,
    observed_slot_range: { min: minObservedSlot, max: maxObservedSlot },
    initial_supply_raw: initSupply.ok ? initSupply.amount.toString() : null,
    initial_supply_decimals: initSupply.ok ? initSupply.decimals : null,
    final_supply_raw: finalSupply.ok ? finalSupply.amount.toString() : null,
    final_supply_decimals: finalSupply.ok ? finalSupply.decimals : null,
    unique_account_count: seenPubkeys.size,
    duplicate_count: duplicatePubkeys.length,
    enumerated_sum_raw: totalEnumeratedSum.toString(),
    breakdown: {
      initialized_count: initializedCount,
      initialized_sum_raw: initializedSum.toString(),
      frozen_count: frozenCount,
      frozen_sum_raw: frozenSum.toString(),
    },
    reconciliation: {
      initial_supply_match: initialSupplyMatch,
      final_supply_match: finalSupplyMatch,
      supply_drift_detected: supplyDriftDetected,
      decimals_match: decimalsMatch,
    },
    non_atomic_notice:
      "Multi-page getProgramAccountsV2 enumeration is not an atomic snapshot; matching pre/post supply does not rule out transfers during pagination.",
    failures,
  };
}

function printUsage(stream = process.stdout) {
  stream.write(
    [
      "Usage: node scripts/d1/ext01_offline_validator.mjs --input <bundle.json> [--evidence-dir <dir>]",
      "       node scripts/d1/ext01_offline_validator.mjs --help",
      "",
      "Strictly offline validator for D-1-FISHIN-RO-001-EXT-01 enumeration bundles.",
      "Without --evidence-dir, validates bundle structure and reconciliation only (UNBOUND_STRUCTURAL_ONLY).",
      "With --evidence-dir, verifies SHA256SUMS integrity for the exact --input bundle, raw response JSON,",
      "and optional sanitized request artifacts. Integrity checks do NOT establish provider or request authenticity.",
      "Exit codes: 0 = PARTIALLY VERIFIED, 1 = BLOCKED, 2 = invalid CLI usage.",
      "",
    ].join("\n"),
  );
}

// CLI entrypoint (offline file inspection only)
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    printUsage(process.stdout);
    process.exit(0);
  }
  const inputIdx = process.argv.indexOf("--input");
  if (inputIdx === -1 || !process.argv[inputIdx + 1]) {
    printUsage(process.stderr);
    process.exit(2);
  }
  const inputArg = process.argv[inputIdx + 1];
  const opts = { inputPath: inputArg };
  const evIdx = process.argv.indexOf("--evidence-dir");
  if (evIdx !== -1) {
    if (!process.argv[evIdx + 1]) {
      printUsage(process.stderr);
      process.exit(2);
    }
    opts.evidenceDir = process.argv[evIdx + 1];
  }
  const rawBytes = readFileSync(inputArg);
  opts.inputRawBytes = rawBytes;
  const bundle = JSON.parse(rawBytes.toString("utf8"));
  const report = validateExt01Bundle(bundle, opts);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.classification === "PARTIALLY VERIFIED" ? 0 : 1);
}

// SPDX-License-Identifier: Apache-2.0
//
// GraveYield Protocol — D-1-FISHIN-RO-001-EXT-01 Offline Validator (Amendment 07 / Option B2)
//
// Strictly offline, deterministic validator for captured or synthetic
// Hybrid Option B2 FISHIN LP-token account enumeration bundles:
//   1. getGenesisHash (Mainnet-Beta cluster identity)
//   2. Initial getTokenSupply (finalized; sole anchor_slot source)
//   3. Helius DAS getTokenAccounts (mint-indexed pubkey discovery; watermark >= anchor_slot)
//   4. Core RPC getMultipleAccounts (finalized, base64, minContextSlot = anchor_slot; authoritative 165-byte SPL verification)
//   5. Final getTokenSupply (finalized, minContextSlot = anchor_slot; zero-drift reconciliation)
// Zero network imports, zero RPC calls, zero credentials required.

import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const EXT01_CONSTANTS = Object.freeze({
  AUTH_ID: "D-1-FISHIN-RO-001-EXT-01",
  OPERATOR: "sethoshi18",
  EXECUTION_ENVIRONMENT: "owner-controlled Termux workspace",
  WINDOW_START_UTC: "2026-12-16T02:00:00Z",
  WINDOW_END_UTC: "2026-12-16T05:00:00Z",
  WINDOW_START_MS: Date.UTC(2026, 11, 16, 2, 0, 0, 0),
  WINDOW_END_MS: Date.UTC(2026, 11, 16, 5, 0, 0, 0),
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
  SUPPLY_METHOD: "getTokenSupply",
  DISCOVERY_METHOD: "getTokenAccounts",
  VERIFICATION_METHOD: "getMultipleAccounts",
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
  // Amendment 07 (Option B2 — Hybrid DAS discovery + finalized getMultipleAccounts verification):
  APPROVED_DAS_LIMIT: 1000,
  APPROVED_MAX_DAS_PAGES: 20,
  APPROVED_GMA_BATCH_SIZE: 100,
  APPROVED_MAX_GMA_BATCHES: 200,
  APPROVED_TECHNICAL_SCOPE_REF: "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07",
  TECHNICAL_SCOPE_APPROVAL_STATUS: "OWNER_APPROVED_VIA_AMENDMENT_07",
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
  "discovery_method",
  "verification_method",
  "commitment",
  "encoding",
  "pool_address",
  "token_program",
  "lp_mint",
  "show_zero_balance",
  "min_context_slot",
  "das_limit",
  "max_das_pages",
  "gma_batch_size",
  "max_gma_batches",
  "technical_scope_approval_ref",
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

const ALLOWED_DAS_PAGE_REQUEST_KEYS = new Set([
  "provider",
  "method",
  "mint",
  "limit",
  "cursor",
  "options",
]);

const ALLOWED_DAS_OPTIONS_KEYS = new Set(["showZeroBalance"]);

const ALLOWED_GMA_BATCH_REQUEST_KEYS = new Set([
  "provider",
  "method",
  "pubkeys",
  "commitment",
  "encoding",
  "minContextSlot",
]);

const ALLOWED_EVIDENCE_BINDING_KEYS = new Set([
  "sha256sums_file",
  "bundle_file",
  "genesis_file",
  "initial_supply_file",
  "das_page_files",
  "gma_batch_files",
  "final_supply_file",
  "request_files",
  "request_capture_mode",
]);

const ALLOWED_REQUEST_FILES_KEYS = new Set([
  "genesis_file",
  "initial_supply_file",
  "das_page_files",
  "gma_batch_files",
  "final_supply_file",
]);

const ALLOWED_REQUEST_ARTIFACT_KEYS = new Set([
  "operation_id",
  "operation_sequence",
  "request_timestamp_utc",
  "method",
  "commitment",
  "encoding",
  "lp_mint",
  "mint",
  "limit",
  "cursor",
  "options",
  "pubkeys",
  "minContextSlot",
]);

const REJECTED_FINAL_SUPPLY_ALIASES = Object.freeze({
  min_context_slot: "minContextSlot",
});

const REJECTED_GMA_REQUEST_ALIASES = Object.freeze({
  min_context_slot: "minContextSlot",
  addresses: "pubkeys",
});

function codepointCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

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
  if (typeof val === "number") {
    if (!Number.isSafeInteger(val) || val < 0) return null;
    const n = BigInt(val);
    return n >= 0n && n <= U64_MAX ? n : null;
  }
  if (typeof val !== "string" || !/^\d+$/.test(val)) return null;
  const n = BigInt(val);
  return n >= 0n && n <= U64_MAX ? n : null;
}

/**
 * Validate and decode one Classic SPL Token account record.
 * Strictly pinned to raw base64 tuple `[base64String, "base64"]` (165-byte SPL Token layout)
 * with `account.owner === Tokenkeg...` and `account.executable === false`.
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
  if (!genesis || typeof genesis !== "object" || Array.isArray(genesis)) {
    fail(
      "invalid_genesis_operation",
      "bundle.genesis_hash must be a structured getGenesisHash operation object (plain-string genesis_hash is rejected)",
    );
    return { ok: false, reqMs: null, respMs: null };
  }
  rejectUnknownKeys(genesis, ALLOWED_GENESIS_KEYS, "unapproved_genesis_field", "bundle.genesis_hash", fail);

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
  const rawAmt = resp.result?.value?.amount;
  const amount = typeof rawAmt === "string" ? parseRawU64(rawAmt) : null;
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

function validateDasPageRequestEvidence(req, pageNum, expectedInputCursor, targetDasLimit, fail) {
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    fail("missing_das_page_request_metadata", `DAS page ${pageNum} is missing required request metadata object`);
    return;
  }
  rejectUnknownKeys(req, ALLOWED_DAS_PAGE_REQUEST_KEYS, "unapproved_das_page_request_field", `DAS page ${pageNum} request`, fail);

  if (req.provider !== EXT01_CONSTANTS.PROVIDER) {
    fail("das_request_config_mismatch", `DAS page ${pageNum} request provider must be ${EXT01_CONSTANTS.PROVIDER}, got ${String(req.provider)}`);
  }
  if (req.method !== EXT01_CONSTANTS.DISCOVERY_METHOD) {
    fail("das_request_config_mismatch", `DAS page ${pageNum} request method must be ${EXT01_CONSTANTS.DISCOVERY_METHOD}, got ${String(req.method)}`);
  }
  if (req.mint !== EXT01_CONSTANTS.LP_MINT) {
    fail("das_request_config_mismatch", `DAS page ${pageNum} request mint must be ${EXT01_CONSTANTS.LP_MINT}, got ${String(req.mint)}`);
  }
  if (!Number.isInteger(req.limit) || req.limit !== targetDasLimit) {
    fail("das_request_config_mismatch", `DAS page ${pageNum} request limit must be ${targetDasLimit}, got ${String(req.limit)}`);
  }
  if (!req.options || typeof req.options !== "object" || Array.isArray(req.options)) {
    fail("das_request_config_mismatch", `DAS page ${pageNum} request options must be { showZeroBalance: true }`);
  } else {
    rejectUnknownKeys(req.options, ALLOWED_DAS_OPTIONS_KEYS, "unapproved_das_options_field", `DAS page ${pageNum} request.options`, fail);
    if (req.options.showZeroBalance !== true) {
      fail("das_request_config_mismatch", `DAS page ${pageNum} request options.showZeroBalance must be true`);
    }
  }

  const inputCursor = req.cursor;
  if (pageNum === 1) {
    if (inputCursor !== undefined && inputCursor !== null) {
      fail("invalid_das_page1_input_cursor", `DAS page 1 request must have no input cursor (omitted or null), got ${String(inputCursor)}`);
    }
  } else {
    if (typeof inputCursor !== "string" || inputCursor.trim() === "") {
      fail("missing_or_invalid_das_input_cursor", `DAS page ${pageNum} request must supply non-empty string cursor from page ${pageNum - 1}`);
    } else if (inputCursor !== expectedInputCursor) {
      fail(
        "das_cursor_chain_mismatch",
        `DAS page ${pageNum} request cursor (${inputCursor}) does not match page ${pageNum - 1} returned cursor (${String(expectedInputCursor)})`,
      );
    }
  }
}

function validateGmaBatchRequestEvidence(req, batchNum, anchorSlot, expectedBatchPubkeys, targetGmaBatchSize, fail) {
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    fail("missing_gma_batch_request_metadata", `GMA batch ${batchNum} is missing required request metadata object`);
    return;
  }
  rejectUnknownKeys(
    req,
    ALLOWED_GMA_BATCH_REQUEST_KEYS,
    "unapproved_gma_batch_request_field",
    `GMA batch ${batchNum} request`,
    fail,
    REJECTED_GMA_REQUEST_ALIASES,
  );

  if (req.provider !== EXT01_CONSTANTS.PROVIDER) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request provider must be ${EXT01_CONSTANTS.PROVIDER}, got ${String(req.provider)}`);
  }
  if (req.method !== EXT01_CONSTANTS.VERIFICATION_METHOD) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request method must be ${EXT01_CONSTANTS.VERIFICATION_METHOD}, got ${String(req.method)}`);
  }
  if (req.commitment !== EXT01_CONSTANTS.COMMITMENT) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request commitment must be ${EXT01_CONSTANTS.COMMITMENT}, got ${String(req.commitment)}`);
  }
  if (req.encoding !== EXT01_CONSTANTS.ENCODING) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request encoding must be ${EXT01_CONSTANTS.ENCODING}, got ${String(req.encoding)}`);
  }
  if (!Number.isSafeInteger(req.minContextSlot) || req.minContextSlot < 0) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request minContextSlot must be a non-negative integer, got ${String(req.minContextSlot)}`);
  } else if (anchorSlot !== null && req.minContextSlot !== anchorSlot) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request minContextSlot (${req.minContextSlot}) !== anchor_slot (${anchorSlot})`);
  }

  if (!Array.isArray(req.pubkeys) || req.pubkeys.length === 0) {
    fail("gma_request_config_mismatch", `GMA batch ${batchNum} request pubkeys must be a non-empty array`);
  } else if (req.pubkeys.length > targetGmaBatchSize) {
    fail("gma_batch_size_exceeded", `GMA batch ${batchNum} request pubkeys length (${req.pubkeys.length}) exceeds cap ${targetGmaBatchSize}`);
  } else if (expectedBatchPubkeys !== null) {
    if (
      req.pubkeys.length !== expectedBatchPubkeys.length ||
      req.pubkeys.some((pk, idx) => pk !== expectedBatchPubkeys[idx])
    ) {
      fail(
        "gma_pubkey_coverage_mismatch",
        `GMA batch ${batchNum} request pubkeys do not match the deterministic codepoint-sorted slice of DAS-discovered pubkeys`,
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
  const keys = Object.keys(value).sort(codepointCompare);
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableCanonicalJson(value[k])}`).join(",")}}`;
}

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
    const safe = resolveSafeEvidencePath(evidenceRootReal, rel);
    if (!safe || safe.absPath !== realInput) return null;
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
  } else if (expectedMethod === EXT01_CONSTANTS.DISCOVERY_METHOD) {
    if (artifact.mint !== expectedRequestObj.mint) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) mint mismatch`);
    }
    if (artifact.limit !== expectedRequestObj.limit) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) limit mismatch`);
    }
    if (stableCanonicalJson(artifact.options) !== stableCanonicalJson(expectedRequestObj.options)) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) options mismatch`);
    }
    const expectedCursor = expectedRequestObj.cursor ?? null;
    const actualCursor = artifact.cursor ?? null;
    if (actualCursor !== expectedCursor) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) cursor mismatch`);
    }
  } else if (expectedMethod === EXT01_CONSTANTS.VERIFICATION_METHOD) {
    if (artifact.commitment !== expectedRequestObj.commitment) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) commitment mismatch`);
    }
    if (artifact.encoding !== expectedRequestObj.encoding) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) encoding mismatch`);
    }
    if (artifact.minContextSlot !== expectedRequestObj.minContextSlot) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) minContextSlot mismatch`);
    }
    if (stableCanonicalJson(artifact.pubkeys) !== stableCanonicalJson(expectedRequestObj.pubkeys)) {
      fail("request_artifact_mismatch", `Request artifact "${relPath}" (${expectedOpLabel}) pubkeys mismatch`);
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
      fail("missing_bundle_sha256_entry", `Input bundle "${bundleResolved.relPath}" is not covered by SHA256SUMS`);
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

  // Bind every DAS discovery page raw response
  const dasPages = Array.isArray(bundle.das_pages) ? bundle.das_pages : [];
  if (!Array.isArray(binding.das_page_files) || binding.das_page_files.length !== dasPages.length) {
    fail(
      "invalid_evidence_binding",
      `evidence_binding.das_page_files length (${Array.isArray(binding.das_page_files) ? binding.das_page_files.length : "non-array"}) must equal bundle.das_pages.length (${dasPages.length})`,
    );
  } else {
    for (let i = 0; i < dasPages.length; i++) {
      const pageRaw = readAndBindJson(binding.das_page_files[i], `das_page_files[${i}]`);
      if (pageRaw !== null && dasPages[i] && typeof dasPages[i] === "object") {
        if (stableCanonicalJson(pageRaw.parsed?.result) !== stableCanonicalJson(dasPages[i].result)) {
          fail("evidence_payload_mismatch", `das_page_files[${i}] result does not match bundle.das_pages[${i}].result`);
        }
      }
    }
  }

  // Bind every GMA verification batch raw response
  const gmaBatches = Array.isArray(bundle.gma_batches) ? bundle.gma_batches : [];
  if (!Array.isArray(binding.gma_batch_files) || binding.gma_batch_files.length !== gmaBatches.length) {
    fail(
      "invalid_evidence_binding",
      `evidence_binding.gma_batch_files length (${Array.isArray(binding.gma_batch_files) ? binding.gma_batch_files.length : "non-array"}) must equal bundle.gma_batches.length (${gmaBatches.length})`,
    );
  } else {
    for (let i = 0; i < gmaBatches.length; i++) {
      const batchRaw = readAndBindJson(binding.gma_batch_files[i], `gma_batch_files[${i}]`);
      if (batchRaw !== null && gmaBatches[i] && typeof gmaBatches[i] === "object") {
        if (stableCanonicalJson(batchRaw.parsed?.result) !== stableCanonicalJson(gmaBatches[i].result)) {
          fail("evidence_payload_mismatch", `gma_batch_files[${i}] result does not match bundle.gma_batches[${i}].result`);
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

  // Sanitized request artifact binding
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

      if (!Array.isArray(rf.das_page_files) || rf.das_page_files.length !== dasPages.length) {
        fail(
          "missing_request_artifact",
          `evidence_binding.request_files.das_page_files length (${Array.isArray(rf.das_page_files) ? rf.das_page_files.length : "non-array"}) must equal bundle.das_pages.length (${dasPages.length})`,
        );
      } else {
        for (let i = 0; i < dasPages.length; i++) {
          const pageReq = readAndBindJson(rf.das_page_files[i], `request_files.das_page_files[${i}]`);
          if (pageReq !== null) {
            validateSingleRequestArtifact({
              artifact: pageReq.parsed,
              rawText: pageReq.rawText,
              relPath: pageReq.relPath,
              expectedOpLabel: `das_pages[${i}]`,
              expectedSequence: seq,
              expectedTimestamp: dasPages[i]?.request_timestamp_utc,
              expectedMethod: EXT01_CONSTANTS.DISCOVERY_METHOD,
              expectedRequestObj: dasPages[i]?.request,
              seenOpIds,
              fail,
            });
          }
          seq++;
        }
      }

      if (!Array.isArray(rf.gma_batch_files) || rf.gma_batch_files.length !== gmaBatches.length) {
        fail(
          "missing_request_artifact",
          `evidence_binding.request_files.gma_batch_files length (${Array.isArray(rf.gma_batch_files) ? rf.gma_batch_files.length : "non-array"}) must equal bundle.gma_batches.length (${gmaBatches.length})`,
        );
      } else {
        for (let i = 0; i < gmaBatches.length; i++) {
          const batchReq = readAndBindJson(rf.gma_batch_files[i], `request_files.gma_batch_files[${i}]`);
          if (batchReq !== null) {
            validateSingleRequestArtifact({
              artifact: batchReq.parsed,
              rawText: batchReq.rawText,
              relPath: batchReq.relPath,
              expectedOpLabel: `gma_batches[${i}]`,
              expectedSequence: seq,
              expectedTimestamp: gmaBatches[i]?.request_timestamp_utc,
              expectedMethod: EXT01_CONSTANTS.VERIFICATION_METHOD,
              expectedRequestObj: gmaBatches[i]?.request,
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
 * Validate a complete EXT-01 Amendment 07 (Option B2) run bundle offline.
 * Returns a deterministic classification:
 *   - "PARTIALLY VERIFIED" (maximum possible ceiling for EXT-01)
 *   - "BLOCKED" (any failure, anomaly, missing owner approval, lag, incomplete pagination, or mismatch)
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

  const defaultScopePolicy = {
    approval_ref: EXT01_CONSTANTS.APPROVED_TECHNICAL_SCOPE_REF,
    das_limit: EXT01_CONSTANTS.APPROVED_DAS_LIMIT,
    max_das_pages: EXT01_CONSTANTS.APPROVED_MAX_DAS_PAGES,
    gma_batch_size: EXT01_CONSTANTS.APPROVED_GMA_BATCH_SIZE,
    max_gma_batches: EXT01_CONSTANTS.APPROVED_MAX_GMA_BATCHES,
  };

  const scopePolicy =
    opts.approvedTechnicalScope === null
      ? null
      : opts.approvedTechnicalScope &&
          typeof opts.approvedTechnicalScope === "object" &&
          typeof opts.approvedTechnicalScope.approval_ref === "string" &&
          opts.approvedTechnicalScope.approval_ref.trim() !== "" &&
          Number.isInteger(opts.approvedTechnicalScope.das_limit) &&
          opts.approvedTechnicalScope.das_limit >= 1 &&
          Number.isInteger(opts.approvedTechnicalScope.max_das_pages) &&
          opts.approvedTechnicalScope.max_das_pages >= 1 &&
          Number.isInteger(opts.approvedTechnicalScope.gma_batch_size) &&
          opts.approvedTechnicalScope.gma_batch_size >= 1 &&
          Number.isInteger(opts.approvedTechnicalScope.max_gma_batches) &&
          opts.approvedTechnicalScope.max_gma_batches >= 1
        ? opts.approvedTechnicalScope
        : defaultScopePolicy;

  const targetDasLimit = scopePolicy ? scopePolicy.das_limit : EXT01_CONSTANTS.APPROVED_DAS_LIMIT;
  const targetMaxDasPages = scopePolicy ? scopePolicy.max_das_pages : EXT01_CONSTANTS.APPROVED_MAX_DAS_PAGES;
  const targetGmaBatchSize = scopePolicy ? scopePolicy.gma_batch_size : EXT01_CONSTANTS.APPROVED_GMA_BATCH_SIZE;
  const targetMaxGmaBatches = scopePolicy ? scopePolicy.max_gma_batches : EXT01_CONSTANTS.APPROVED_MAX_GMA_BATCHES;

  const defaultHostnamePolicy = {
    approval_ref: EXT01_CONSTANTS.APPROVED_HOSTNAME_REF,
    allowlist: EXT01_CONSTANTS.APPROVED_HELIUS_HOSTNAMES,
  };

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

  // 0. Caller option bounds — never permit overriding active Amendment 07 bounds
  if (opts.maxDasPages !== undefined && opts.maxDasPages !== targetMaxDasPages) {
    fail("caller_max_das_pages_override_rejected", `Caller maxDasPages must equal ${targetMaxDasPages}, got ${String(opts.maxDasPages)}`);
  }
  if (opts.dasLimit !== undefined && opts.dasLimit !== targetDasLimit) {
    fail("caller_das_limit_override_rejected", `Caller dasLimit must equal ${targetDasLimit}, got ${String(opts.dasLimit)}`);
  }
  if (opts.gmaBatchSize !== undefined && opts.gmaBatchSize !== targetGmaBatchSize) {
    fail("caller_gma_batch_size_override_rejected", `Caller gmaBatchSize must equal ${targetGmaBatchSize}, got ${String(opts.gmaBatchSize)}`);
  }
  if (opts.maxGmaBatches !== undefined && opts.maxGmaBatches !== targetMaxGmaBatches) {
    fail("caller_max_gma_batches_override_rejected", `Caller maxGmaBatches must equal ${targetMaxGmaBatches}, got ${String(opts.maxGmaBatches)}`);
  }

  // 1. Authorization, Operator, Execution Environment & Cluster Identity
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

  const genesisCheck = validateGenesisOperation(bundle.genesis_hash, fail);

  // Safe Provider Identity Gate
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
      fail("invalid_provider_identity", `provider_identity.endpoint_secret_ref must be ${EXT01_CONSTANTS.ENDPOINT_SECRET_REF}, got ${String(pid.endpoint_secret_ref)}`);
    }
    if (pid.classification_method !== "hostname_allowlist") {
      fail("invalid_provider_identity", `provider_identity.classification_method must be "hostname_allowlist", got ${String(pid.classification_method)}`);
    }
    if (typeof pid.endpoint_hostname !== "string" || pid.endpoint_hostname.trim() === "") {
      fail("invalid_provider_identity", "provider_identity.endpoint_hostname must be a non-empty bare lowercase hostname");
    } else if (SECRET_OR_URL_RE.test(pid.endpoint_hostname) || !BARE_HOSTNAME_RE.test(pid.endpoint_hostname)) {
      fail(
        "unsafe_endpoint_value",
        "provider_identity.endpoint_hostname must be a bare lowercase hostname with no URL scheme, port, path, query, or credentials",
      );
    } else if (!hostnamePolicy) {
      fail("provider_hostname_approval_missing", "No source-backed owner approval exists for the Helius endpoint hostname");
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

  // 2. Approved Option B2 Technical-Scope Configuration Gate
  let technicalScopeApprovalStatus = scopePolicy ? "UNVERIFIED_OR_MISMATCHED" : "UNAPPROVED_PENDING_OWNER_AMENDMENT";
  const cfg = bundle.config;
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
    fail("missing_config", "Complete bundle.config object is required");
  } else {
    rejectUnknownKeys(cfg, ALLOWED_CONFIG_KEYS, "unapproved_config_field", "bundle.config", fail);
    if (cfg.cluster !== EXT01_CONSTANTS.NETWORK) {
      fail("invalid_cluster", `Expected cluster ${EXT01_CONSTANTS.NETWORK}, got ${String(cfg.cluster)}`);
    }
    if (cfg.expected_genesis_hash !== undefined && cfg.expected_genesis_hash !== EXT01_CONSTANTS.MAINNET_GENESIS_HASH) {
      fail("cluster_mismatch", `config.expected_genesis_hash (${String(cfg.expected_genesis_hash)}) !== ${EXT01_CONSTANTS.MAINNET_GENESIS_HASH}`);
    }
    if (cfg.provider !== EXT01_CONSTANTS.PROVIDER) {
      fail("invalid_provider", `Expected provider ${EXT01_CONSTANTS.PROVIDER}, got ${String(cfg.provider)}`);
    }
    if (typeof cfg.endpoint_secret_ref !== "string" || cfg.endpoint_secret_ref.trim() === "") {
      fail("missing_endpoint_secret_ref", `config.endpoint_secret_ref must be ${EXT01_CONSTANTS.ENDPOINT_SECRET_REF}`);
    } else if (SECRET_OR_URL_RE.test(cfg.endpoint_secret_ref)) {
      fail("unsafe_endpoint_value", "config.endpoint_secret_ref must be the secret reference name only, never a URL or credential");
    } else if (cfg.endpoint_secret_ref !== EXT01_CONSTANTS.ENDPOINT_SECRET_REF) {
      fail("invalid_endpoint_secret_ref", `Expected endpoint_secret_ref ${EXT01_CONSTANTS.ENDPOINT_SECRET_REF}, got ${cfg.endpoint_secret_ref}`);
    }
    if (cfg.discovery_method !== EXT01_CONSTANTS.DISCOVERY_METHOD) {
      fail("invalid_discovery_method", `Expected discovery_method ${EXT01_CONSTANTS.DISCOVERY_METHOD}, got ${String(cfg.discovery_method)}`);
    }
    if (cfg.verification_method !== EXT01_CONSTANTS.VERIFICATION_METHOD) {
      fail("invalid_verification_method", `Expected verification_method ${EXT01_CONSTANTS.VERIFICATION_METHOD}, got ${String(cfg.verification_method)}`);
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
    if (cfg.show_zero_balance !== true) {
      fail("invalid_show_zero_balance", `Expected config.show_zero_balance === true, got ${String(cfg.show_zero_balance)}`);
    }

    if (!scopePolicy) {
      fail("technical_scope_unapproved", "Option B2 technical scope lacks a canonical owner approval reference");
    } else {
      if (typeof cfg.technical_scope_approval_ref !== "string" || cfg.technical_scope_approval_ref.trim() === "") {
        fail("missing_technical_scope_approval_ref", "config.technical_scope_approval_ref is required");
      } else if (cfg.technical_scope_approval_ref !== scopePolicy.approval_ref) {
        fail(
          "invalid_technical_scope_approval_ref",
          `config.technical_scope_approval_ref "${cfg.technical_scope_approval_ref}" does not match approved reference "${scopePolicy.approval_ref}"`,
        );
      } else {
        technicalScopeApprovalStatus =
          scopePolicy === defaultScopePolicy
            ? EXT01_CONSTANTS.TECHNICAL_SCOPE_APPROVAL_STATUS
            : "APPROVED_VIA_EXPLICIT_POLICY";
      }
    }

    if (!Number.isInteger(cfg.das_limit) || cfg.das_limit !== targetDasLimit) {
      fail("invalid_das_limit", `config.das_limit must equal ${targetDasLimit}, got ${String(cfg.das_limit)}`);
    }
    if (!Number.isInteger(cfg.max_das_pages) || cfg.max_das_pages !== targetMaxDasPages) {
      fail("invalid_max_das_pages", `config.max_das_pages must equal ${targetMaxDasPages}, got ${String(cfg.max_das_pages)}`);
    }
    if (!Number.isInteger(cfg.gma_batch_size) || cfg.gma_batch_size !== targetGmaBatchSize) {
      fail("invalid_gma_batch_size", `config.gma_batch_size must equal ${targetGmaBatchSize}, got ${String(cfg.gma_batch_size)}`);
    }
    if (!Number.isInteger(cfg.max_gma_batches) || cfg.max_gma_batches !== targetMaxGmaBatches) {
      fail("invalid_max_gma_batches", `config.max_gma_batches must equal ${targetMaxGmaBatches}, got ${String(cfg.max_gma_batches)}`);
    }
  }

  // 3. Initial Supply & Standardized Anchor-Slot Provenance
  let initTs = { ok: false, reqMs: null, respMs: null };
  if (bundle.initial_supply && typeof bundle.initial_supply === "object") {
    validateSupplyRequestEvidence(bundle.initial_supply.request, "initial_supply", undefined, fail);
    initTs = validateOperationTimestamps(bundle.initial_supply, "initial_supply", fail);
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
  } else if (bundle.anchor_slot !== undefined && bundle.anchor_slot !== anchorSlot) {
    fail(
      "anchor_slot_mismatch",
      `bundle.anchor_slot (${String(bundle.anchor_slot)}) does not match initial finalized getTokenSupply result.context.slot (${anchorSlot})`,
    );
  }

  const prov = bundle.anchor_provenance;
  if (!prov || typeof prov !== "object" || Array.isArray(prov)) {
    fail("missing_anchor_provenance", "bundle.anchor_provenance is required (method, commitment, lp_mint, response_context_slot, timestamp_utc)");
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
      fail("invalid_anchor_provenance", `anchor_provenance.timestamp_utc (${prov.timestamp_utc}) must fall within initial_supply request/response interval`);
    }
  }

  if (cfg && typeof cfg === "object" && !Array.isArray(cfg)) {
    if (!Number.isSafeInteger(cfg.min_context_slot) || cfg.min_context_slot < 0) {
      fail("missing_or_invalid_min_context_slot", `config.min_context_slot must be a non-negative integer, got ${String(cfg.min_context_slot)}`);
    } else if (anchorSlot !== null && cfg.min_context_slot !== anchorSlot) {
      fail("min_context_slot_mismatch", `config.min_context_slot (${cfg.min_context_slot}) must equal anchor_slot (${anchorSlot})`);
    }
  }

  // 4. Step 3 — Helius DAS getTokenAccounts Mint-Indexed Pubkey Discovery
  const dasPages = bundle.das_pages;
  if (!Array.isArray(dasPages) || dasPages.length === 0) {
    fail("missing_das_pages", "das_pages array must be non-empty");
  }

  const seenDasCursors = new Set();
  const discoveredPubkeysSet = new Set();
  const dasDiagnosticAmounts = new Map();
  let dasPaginationCompletedCleanly = false;
  let minDasIndexedSlot = null;
  let maxDasIndexedSlot = null;
  let lastDasCursor = null;
  let prevStepEndMs = initTs.respMs;

  if (Array.isArray(dasPages)) {
    for (let i = 0; i < dasPages.length; i++) {
      const pageNum = i + 1;
      if (pageNum > targetMaxDasPages) {
        fail("das_page_cap_exceeded", `Exceeded max_das_pages=${targetMaxDasPages}`);
        break;
      }
      const p = dasPages[i];
      if (!p || typeof p !== "object") {
        fail("malformed_das_response", `DAS page ${pageNum} is not an object`);
        break;
      }

      validateDasPageRequestEvidence(p.request, pageNum, lastDasCursor, targetDasLimit, fail);
      const pageTs = validateOperationTimestamps(p, `das_pages[${i}]`, fail);
      if (prevStepEndMs !== null && pageTs.reqMs !== null && pageTs.reqMs < prevStepEndMs) {
        fail(
          "non_monotonic_timestamp",
          `DAS page ${pageNum} request_timestamp_utc (${p.request_timestamp_utc}) precedes previous operation response_timestamp_utc`,
        );
      }
      if (pageTs.respMs !== null) {
        prevStepEndMs = pageTs.respMs;
      }

      if (p.timeout === true) {
        fail("das_timeout", `DAS page ${pageNum} timed out`);
        break;
      }
      if (typeof p.httpStatus !== "number" || !Number.isInteger(p.httpStatus)) {
        fail("missing_or_invalid_http_status", `DAS page ${pageNum} must have explicit numeric httpStatus === 200, got ${String(p.httpStatus)}`);
        break;
      }
      if (p.httpStatus !== 200) {
        fail("das_http_error", `DAS page ${pageNum} returned HTTP ${p.httpStatus}`);
        break;
      }
      if (p.error !== undefined && p.error !== null) {
        fail("das_rpc_error", `DAS page ${pageNum} returned RPC error`);
        break;
      }

      const res = p.result;
      if (!res || typeof res !== "object") {
        fail("malformed_das_response", `DAS page ${pageNum} missing result object`);
        break;
      }
      const indexedSlot = res.last_indexed_slot;
      if (!Number.isSafeInteger(indexedSlot) || indexedSlot < 0) {
        fail("malformed_das_response", `DAS page ${pageNum} missing or invalid result.last_indexed_slot`);
        break;
      }
      if (anchorSlot !== null && indexedSlot < anchorSlot) {
        fail("das_watermark_below_anchor", `DAS page ${pageNum} last_indexed_slot (${indexedSlot}) < anchor_slot (${anchorSlot})`);
      }
      minDasIndexedSlot = minDasIndexedSlot === null ? indexedSlot : Math.min(minDasIndexedSlot, indexedSlot);
      maxDasIndexedSlot = maxDasIndexedSlot === null ? indexedSlot : Math.max(maxDasIndexedSlot, indexedSlot);

      const tokenAccounts = res.token_accounts;
      if (!Array.isArray(tokenAccounts)) {
        fail("malformed_das_response", `DAS page ${pageNum} result.token_accounts is not an array`);
        break;
      }

      const rawCursor = res.cursor;
      let nextCursor = null;
      if (rawCursor === undefined || rawCursor === null || rawCursor === "") {
        nextCursor = null;
      } else if (typeof rawCursor === "string" && rawCursor.trim() !== "") {
        nextCursor = rawCursor;
      } else {
        fail("malformed_das_cursor", `DAS page ${pageNum} malformed cursor`);
        break;
      }

      if (tokenAccounts.length === 0 && nextCursor !== null) {
        fail("das_empty_page_with_cursor", `DAS page ${pageNum} returned 0 token_accounts with non-null cursor`);
        break;
      }

      if (nextCursor !== null) {
        if (nextCursor === lastDasCursor) {
          fail("das_repeated_cursor", `DAS page ${pageNum} repeated cursor ${nextCursor}`);
          break;
        }
        if (seenDasCursors.has(nextCursor)) {
          fail("das_cyclic_cursor", `DAS page ${pageNum} cyclic cursor ${nextCursor}`);
          break;
        }
        seenDasCursors.add(nextCursor);
      }
      lastDasCursor = nextCursor;

      for (const ta of tokenAccounts) {
        if (!ta || typeof ta !== "object") {
          fail("invalid_das_account_record", `DAS page ${pageNum}: malformed token_account entry`);
          continue;
        }
        if (!isValidPubkey(ta.address)) {
          fail("invalid_das_account_record", `DAS page ${pageNum}: invalid token account address ${String(ta.address)}`);
          continue;
        }
        if (ta.mint !== EXT01_CONSTANTS.LP_MINT) {
          fail("das_wrong_lp_mint", `DAS page ${pageNum}: token account ${ta.address} has mint ${String(ta.mint)} !== ${EXT01_CONSTANTS.LP_MINT}`);
          continue;
        }
        if (!isValidPubkey(ta.owner)) {
          fail("invalid_das_account_record", `DAS page ${pageNum}: invalid owner ${String(ta.owner)} for ${ta.address}`);
          continue;
        }
        if (discoveredPubkeysSet.has(ta.address)) {
          fail("duplicate_das_account_address", `DAS page ${pageNum}: duplicate pubkey ${ta.address}`);
          continue;
        }
        discoveredPubkeysSet.add(ta.address);
        const diagAmt = parseRawU64(ta.amount);
        if (diagAmt !== null) {
          dasDiagnosticAmounts.set(ta.address, diagAmt);
        }
      }

      if (nextCursor === null) {
        dasPaginationCompletedCleanly = true;
        if (i < dasPages.length - 1) {
          fail("das_trailing_pages_after_end", `Found ${dasPages.length - 1 - i} extra DAS page(s) after pagination end`);
        }
        break;
      } else if (pageNum === targetMaxDasPages) {
        fail("das_page_cap_exhausted", `Reached max_das_pages=${targetMaxDasPages} with non-null cursor`);
        break;
      } else if (i === dasPages.length - 1) {
        fail("das_incomplete_pagination", `DAS pagination ended at page ${pageNum} with non-null cursor`);
        break;
      }
    }
  }

  // Deterministic codepoint-sorted pubkey list for Step 4
  const expectedSortedPubkeys = [...discoveredPubkeysSet].sort(codepointCompare);

  // 5. Step 4 — Authoritative Finalized Core RPC getMultipleAccounts Verification
  const gmaBatches = bundle.gma_batches;
  const expectedBatchCount =
    expectedSortedPubkeys.length === 0 ? 0 : Math.ceil(expectedSortedPubkeys.length / targetGmaBatchSize);

  const seenVerifiedPubkeys = new Set();
  const duplicateVerifiedPubkeys = [];
  let initializedCount = 0;
  let initializedSum = 0n;
  let frozenCount = 0;
  let frozenSum = 0n;
  let totalEnumeratedSum = 0n;
  let minGmaSlot = null;
  let maxGmaSlot = null;
  let dasGmaBalanceDeltaCount = 0;
  let gmaVerificationCompletedCleanly = false;

  if (!Array.isArray(gmaBatches)) {
    fail("missing_gma_batches", "gma_batches must be an array");
  } else if (expectedBatchCount > targetMaxGmaBatches) {
    fail("gma_batch_cap_exceeded", `Required GMA batch count (${expectedBatchCount}) exceeds max_gma_batches=${targetMaxGmaBatches}`);
  } else if (gmaBatches.length !== expectedBatchCount) {
    fail(
      "gma_batch_count_mismatch",
      `gma_batches length (${gmaBatches.length}) must equal expected batch count (${expectedBatchCount}) for ${expectedSortedPubkeys.length} discovered pubkeys`,
    );
  } else if (expectedBatchCount === 0) {
    gmaVerificationCompletedCleanly = true;
  } else {
    let allBatchesProcessed = true;
    for (let i = 0; i < gmaBatches.length; i++) {
      const batchNum = i + 1;
      if (batchNum > targetMaxGmaBatches) {
        fail("gma_batch_cap_exceeded", `Exceeded max_gma_batches=${targetMaxGmaBatches}`);
        allBatchesProcessed = false;
        break;
      }
      const b = gmaBatches[i];
      if (!b || typeof b !== "object") {
        fail("malformed_gma_response", `GMA batch ${batchNum} is not an object`);
        allBatchesProcessed = false;
        break;
      }

      const expectedSlice = expectedSortedPubkeys.slice(i * targetGmaBatchSize, (i + 1) * targetGmaBatchSize);
      validateGmaBatchRequestEvidence(b.request, batchNum, anchorSlot, expectedSlice, targetGmaBatchSize, fail);
      const batchTs = validateOperationTimestamps(b, `gma_batches[${i}]`, fail);
      if (prevStepEndMs !== null && batchTs.reqMs !== null && batchTs.reqMs < prevStepEndMs) {
        fail(
          "non_monotonic_timestamp",
          `GMA batch ${batchNum} request_timestamp_utc (${b.request_timestamp_utc}) precedes previous operation response_timestamp_utc`,
        );
      }
      if (batchTs.respMs !== null) {
        prevStepEndMs = batchTs.respMs;
      }

      if (b.timeout === true) {
        fail("gma_timeout", `GMA batch ${batchNum} timed out`);
        allBatchesProcessed = false;
        break;
      }
      if (typeof b.httpStatus !== "number" || !Number.isInteger(b.httpStatus)) {
        fail("missing_or_invalid_http_status", `GMA batch ${batchNum} must have explicit numeric httpStatus === 200, got ${String(b.httpStatus)}`);
        allBatchesProcessed = false;
        break;
      }
      if (b.httpStatus !== 200) {
        fail("gma_http_error", `GMA batch ${batchNum} returned HTTP ${b.httpStatus}`);
        allBatchesProcessed = false;
        break;
      }
      if (b.error !== undefined && b.error !== null) {
        fail("gma_rpc_error", `GMA batch ${batchNum} returned RPC error`);
        allBatchesProcessed = false;
        break;
      }

      const res = b.result;
      if (!res || typeof res !== "object" || !res.context || typeof res.context !== "object" || !Array.isArray(res.value)) {
        fail("malformed_gma_response", `GMA batch ${batchNum} missing result.context or result.value array`);
        allBatchesProcessed = false;
        break;
      }
      const ctxSlot = res.context.slot;
      if (!Number.isSafeInteger(ctxSlot) || ctxSlot < 0) {
        fail("malformed_gma_response", `GMA batch ${batchNum} invalid result.context.slot`);
        allBatchesProcessed = false;
        break;
      }
      if (anchorSlot !== null && ctxSlot < anchorSlot) {
        fail("gma_slot_below_anchor", `GMA batch ${batchNum} context slot ${ctxSlot} < anchor_slot ${anchorSlot}`);
      }
      minGmaSlot = minGmaSlot === null ? ctxSlot : Math.min(minGmaSlot, ctxSlot);
      maxGmaSlot = maxGmaSlot === null ? ctxSlot : Math.max(maxGmaSlot, ctxSlot);

      if (res.value.length !== expectedSlice.length) {
        fail(
          "gma_value_length_mismatch",
          `GMA batch ${batchNum} result.value length (${res.value.length}) !== requested pubkeys length (${expectedSlice.length})`,
        );
        allBatchesProcessed = false;
        break;
      }

      for (let j = 0; j < expectedSlice.length; j++) {
        const pubkey = expectedSlice[j];
        const acct = res.value[j];
        if (acct === null || acct === undefined) {
          fail("gma_null_account", `GMA batch ${batchNum}: account ${pubkey} returned null (closed or missing at finalized read)`);
          continue;
        }
        const v = validateTokenAccountRecord({ pubkey, account: acct });
        if (!v.ok) {
          fail("invalid_account_record", `GMA batch ${batchNum}: ${v.reason} (${pubkey})`);
          continue;
        }
        if (seenVerifiedPubkeys.has(v.pubkey)) {
          duplicateVerifiedPubkeys.push(v.pubkey);
          fail("duplicate_account_address", `GMA batch ${batchNum}: duplicate pubkey ${v.pubkey}`);
          continue;
        }
        seenVerifiedPubkeys.add(v.pubkey);
        totalEnumeratedSum += v.amount;
        if (v.state === "initialized") {
          initializedCount++;
          initializedSum += v.amount;
        } else if (v.state === "frozen") {
          frozenCount++;
          frozenSum += v.amount;
        }
        // Diagnostic-only comparison against DAS discovery amount (does not fail-closed)
        const dasAmt = dasDiagnosticAmounts.get(v.pubkey);
        if (dasAmt !== undefined && dasAmt !== v.amount) {
          dasGmaBalanceDeltaCount++;
        }
      }
    }
    if (allBatchesProcessed && seenVerifiedPubkeys.size === expectedSortedPubkeys.length) {
      gmaVerificationCompletedCleanly = true;
    }
  }

  // 6. Step 5 — Final Supply Read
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
  } else if (maxGmaSlot !== null && finalSupply.slot < maxGmaSlot) {
    fail("final_supply_slot_below_gma", `final_supply slot (${finalSupply.slot}) < max_gma_slot (${maxGmaSlot})`);
  }

  // 7. Supply Reconciliation (BigInt exact + decimals reconciliation)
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

  // 8. Evidence File Integrity & Payload Binding (--evidence-dir)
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

  const passed = failures.length === 0 && dasPaginationCompletedCleanly && gmaVerificationCompletedCleanly;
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
      technical_scope: technicalScopeApprovalStatus,
      provider_hostname: providerHostnameApprovalStatus,
    },
    das_discovery: {
      pagination_completed: dasPaginationCompletedCleanly,
      pages_processed: Array.isArray(dasPages) ? dasPages.length : 0,
      discovered_pubkey_count: discoveredPubkeysSet.size,
      das_limit: targetDasLimit,
      max_das_pages: targetMaxDasPages,
      last_indexed_slot_range: { min: minDasIndexedSlot, max: maxDasIndexedSlot },
    },
    gma_verification: {
      verification_completed: gmaVerificationCompletedCleanly,
      batches_processed: Array.isArray(gmaBatches) ? gmaBatches.length : 0,
      gma_batch_size: targetGmaBatchSize,
      max_gma_batches: targetMaxGmaBatches,
      observed_slot_range: { min: minGmaSlot, max: maxGmaSlot },
      das_vs_gma_balance_delta_count_diagnostic: dasGmaBalanceDeltaCount,
    },
    anchor_slot: anchorSlot,
    initial_supply_raw: initSupply.ok ? initSupply.amount.toString() : null,
    initial_supply_decimals: initSupply.ok ? initSupply.decimals : null,
    final_supply_raw: finalSupply.ok ? finalSupply.amount.toString() : null,
    final_supply_decimals: finalSupply.ok ? finalSupply.decimals : null,
    unique_account_count: seenVerifiedPubkeys.size,
    duplicate_count: duplicateVerifiedPubkeys.length,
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
      "Hybrid DAS getTokenAccounts discovery + batched finalized getMultipleAccounts verification is not an atomic single-slot snapshot; matching pre/post finalized supply does not rule out transfers between batches.",
    failures,
  };
}

function printUsage(stream = process.stdout) {
  stream.write(
    [
      "Usage: node scripts/d1/ext01_offline_validator.mjs --input <bundle.json> [--evidence-dir <dir>]",
      "       node scripts/d1/ext01_offline_validator.mjs --help",
      "",
      "Strictly offline validator for D-1-FISHIN-RO-001-EXT-01 Amendment 07 (Option B2) enumeration bundles.",
      "Without --evidence-dir, validates bundle structure and reconciliation only (UNBOUND_STRUCTURAL_ONLY).",
      "With --evidence-dir, verifies SHA256SUMS integrity for the exact --input bundle, raw response JSON,",
      "and optional sanitized request artifacts. Integrity checks do NOT establish provider or request authenticity.",
      "Exit codes: 0 = PARTIALLY VERIFIED, 1 = BLOCKED, 2 = invalid CLI usage.",
      "",
    ].join("\n"),
  );
}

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

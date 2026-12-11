// SPDX-License-Identifier: Apache-2.0
//
// GraveYield Protocol — D-1-FISHIN-RO-001-EXT-01 Offline Validator
//
// Strictly offline, deterministic validator for captured or synthetic
// Helius `getProgramAccountsV2` FISHIN LP-token account enumeration bundles.
// Zero network imports, zero RPC calls, zero credentials required.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const EXT01_CONSTANTS = Object.freeze({
  AUTH_ID: "D-1-FISHIN-RO-001-EXT-01",
  OPERATOR: "sethoshi18",
  NETWORK: "solana:mainnet-beta",
  MAINNET_GENESIS_HASH: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  PROVIDER: "helius",
  METHOD: "getProgramAccountsV2",
  COMMITMENT: "finalized",
  POOL_ADDRESS: "B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP",
  AMM_PROGRAM_ID: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  BASE_MINT: "CwoUyDERehjuMVuPQdWFLrYKXahFWDxeoJC2gxNjtW1Z",
  QUOTE_MINT: "So11111111111111111111111111111111111111112",
  LP_MINT: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB",
  SPL_TOKEN_PROGRAM_ID: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  SPL_TOKEN_ACCOUNT_SIZE: 165,
  FROZEN_LIMIT: 1000,
  FROZEN_MAX_PAGES: 20,
});

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map([...BASE58_ALPHABET].map((ch, idx) => [ch, idx]));
const U64_MAX = (1n << 64n) - 1n;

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
  // Handle all-'1' edge case where bytes=[0]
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

/**
 * Validate and decode one SPL Token account record.
 * Supports:
 *   1. Raw base64 tuple `[base64String, "base64"]` (strict 165-byte SPL Token layout)
 *   2. `jsonParsed` object `{ parsed: { type: "account", info: { ... } } }`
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

  // Case 1: base64 tuple
  if (Array.isArray(acct.data)) {
    if (acct.data.length !== 2 || typeof acct.data[0] !== "string" || acct.data[1] !== "base64") {
      return { ok: false, pubkey, reason: "malformed_base64_data_tuple" };
    }
    const raw = Buffer.from(acct.data[0], "base64");
    // Ensure strict base64 round-trip to reject corrupt non-base64 payloads
    if (raw.length === 0 || raw.toString("base64") !== acct.data[0].replace(/\s+/g, "")) {
      return { ok: false, pubkey, reason: "invalid_base64_encoding" };
    }
    if (raw.length !== EXT01_CONSTANTS.SPL_TOKEN_ACCOUNT_SIZE) {
      return {
        ok: false,
        pubkey,
        reason: raw.length > EXT01_CONSTANTS.SPL_TOKEN_ACCOUNT_SIZE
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

  // Case 2: jsonParsed
  if (acct.data && typeof acct.data === "object" && acct.data.parsed) {
    const parsed = acct.data.parsed;
    if (parsed.type !== "account" || !parsed.info || typeof parsed.info !== "object") {
      return { ok: false, pubkey, reason: "malformed_parsed_token_account" };
    }
    const info = parsed.info;
    if (Array.isArray(info.extensions) && info.extensions.length > 0) {
      return { ok: false, pubkey, reason: "unsupported_token_extensions" };
    }
    if (info.mint !== expectedLpMint) {
      return { ok: false, pubkey, reason: `wrong_lp_mint:${String(info.mint)}` };
    }
    if (!isValidPubkey(info.owner)) {
      return { ok: false, pubkey, reason: "invalid_token_owner" };
    }
    if (info.state !== "initialized" && info.state !== "frozen") {
      return { ok: false, pubkey, reason: `invalid_account_state:${String(info.state)}` };
    }
    const amount = parseRawU64(info.tokenAmount?.amount);
    if (amount === null) {
      return { ok: false, pubkey, reason: "invalid_raw_amount" };
    }
    return { ok: true, pubkey, tokenOwner: info.owner, mint: info.mint, state: info.state, amount };
  }

  return { ok: false, pubkey, reason: "unsupported_or_malformed_account_data" };
}

function validateSupplyResponse(resp, label, minSlot = null) {
  if (!resp || typeof resp !== "object") {
    return { ok: false, reason: `${label}_malformed_response` };
  }
  if (resp.timeout === true) {
    return { ok: false, reason: `${label}_timeout` };
  }
  if (typeof resp.httpStatus === "number" && resp.httpStatus !== 200) {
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
  if (!Number.isInteger(decimals) || decimals < 0) {
    return { ok: false, reason: `${label}_invalid_decimals` };
  }
  return { ok: true, amount, decimals, slot };
}

/**
 * Validate a complete EXT-01 run bundle offline.
 * Returns a deterministic classification:
 *   - "PARTIALLY VERIFIED" (maximum possible ceiling for EXT-01)
 *   - "BLOCKED" (any failure, anomaly, incomplete pagination, or mismatch)
 */
export function validateExt01Bundle(bundle, opts = {}) {
  const maxPages = opts.maxPages ?? bundle?.config?.max_pages ?? EXT01_CONSTANTS.FROZEN_MAX_PAGES;
  const expectedLimit = opts.limit ?? bundle?.config?.limit ?? EXT01_CONSTANTS.FROZEN_LIMIT;
  const failures = [];
  const fail = (code, detail) => {
    failures.push({ code, detail });
  };

  if (!bundle || typeof bundle !== "object") {
    return {
      classification: "BLOCKED",
      valid: false,
      failures: [{ code: "malformed_bundle", detail: "Bundle must be a JSON object" }],
    };
  }

  // 1. Metadata & Cluster Gate
  const genesis = bundle.genesis_hash;
  const genesisVal = typeof genesis === "string" ? genesis : genesis?.result;
  if (genesisVal !== EXT01_CONSTANTS.MAINNET_GENESIS_HASH) {
    fail("cluster_mismatch", `Expected Mainnet-Beta genesis ${EXT01_CONSTANTS.MAINNET_GENESIS_HASH}, got ${String(genesisVal)}`);
  }

  if (bundle.config) {
    if (bundle.config.commitment && bundle.config.commitment !== EXT01_CONSTANTS.COMMITMENT) {
      fail("invalid_commitment", `Expected finalized, got ${bundle.config.commitment}`);
    }
    if (bundle.config.token_program && bundle.config.token_program !== EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID) {
      fail("invalid_token_program", `Expected SPL Token program, got ${bundle.config.token_program}`);
    }
    if (bundle.config.lp_mint && bundle.config.lp_mint !== EXT01_CONSTANTS.LP_MINT) {
      fail("invalid_lp_mint", `Expected ${EXT01_CONSTANTS.LP_MINT}, got ${bundle.config.lp_mint}`);
    }
  }

  // 2. Initial Supply & Anchor Slot
  const initSupply = validateSupplyResponse(bundle.initial_supply, "initial_supply", null);
  if (!initSupply.ok) {
    fail("initial_supply_failed", initSupply.reason);
  }
  const anchorSlot = bundle.anchor_slot ?? (initSupply.ok ? initSupply.slot : null);
  if (!Number.isSafeInteger(anchorSlot) || anchorSlot < 0) {
    fail("missing_anchor_slot", "Valid integer anchor_slot is required");
  }

  // 3. Sequential Paginated Enumeration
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

  if (Array.isArray(pages)) {
    for (let i = 0; i < pages.length; i++) {
      const pageNum = i + 1;
      if (pageNum > maxPages) {
        fail("page_cap_exceeded", `Exceeded max_pages=${maxPages}`);
        break;
      }
      const p = pages[i];
      if (!p || typeof p !== "object") {
        fail("malformed_provider_response", `Page ${pageNum} is not an object`);
        break;
      }
      if (p.timeout === true) {
        fail("rpc_timeout", `Page ${pageNum} timed out`);
        break;
      }
      if (typeof p.httpStatus === "number" && p.httpStatus !== 200) {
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
      if (Number.isSafeInteger(anchorSlot) && ctxSlot < anchorSlot) {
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
      } else if (pageNum === maxPages) {
        fail("page_cap_exhausted", `Reached max_pages=${maxPages} with non-null paginationKey`);
        break;
      } else if (i === pages.length - 1) {
        fail("incomplete_pagination", `Pagination ended at page ${pageNum} with non-null paginationKey`);
        break;
      }
    }
  }

  // 4. Final Supply Read
  const finalSupply = validateSupplyResponse(
    bundle.final_supply,
    "final_supply",
    Number.isSafeInteger(anchorSlot) ? anchorSlot : null,
  );
  if (!finalSupply.ok) {
    fail("final_supply_failed", finalSupply.reason);
  }

  // 5. Supply Reconciliation (BigInt exact)
  let initialSupplyMatch = false;
  let finalSupplyMatch = false;
  let supplyDriftDetected = false;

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
  if (initSupply.ok && finalSupply.ok && initSupply.amount !== finalSupply.amount) {
    supplyDriftDetected = true;
    fail("supply_drift", `initial_supply ${initSupply.amount} !== final_supply ${finalSupply.amount}`);
  }

  const passed = failures.length === 0 && paginationCompletedCleanly;
  // Strict EXT-01 ceiling: never "VERIFIED"
  const classification = passed ? "PARTIALLY VERIFIED" : "BLOCKED";

  return {
    classification,
    valid: passed,
    pagination_completed: paginationCompletedCleanly,
    pages_processed: Array.isArray(pages) ? pages.length : 0,
    limit: expectedLimit,
    max_pages: maxPages,
    anchor_slot: anchorSlot,
    observed_slot_range: { min: minObservedSlot, max: maxObservedSlot },
    initial_supply_raw: initSupply.ok ? initSupply.amount.toString() : null,
    final_supply_raw: finalSupply.ok ? finalSupply.amount.toString() : null,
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
    },
    non_atomic_notice:
      "Multi-page getProgramAccountsV2 enumeration is not an atomic snapshot; matching pre/post supply does not rule out transfers during pagination.",
    failures,
  };
}

// CLI entrypoint (offline file inspection only)
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const inputIdx = process.argv.indexOf("--input");
  if (inputIdx === -1 || !process.argv[inputIdx + 1]) {
    console.error("Usage: node ext01_offline_validator.mjs --input <bundle.json>");
    process.exit(2);
  }
  const rawText = readFileSync(process.argv[inputIdx + 1], "utf8");
  const bundle = JSON.parse(rawText);
  const report = validateExt01Bundle(bundle);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.classification === "PARTIALLY VERIFIED" ? 0 : 1);
}

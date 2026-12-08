// SPDX-License-Identifier: Apache-2.0
//
// GraveYield Protocol — D-1-FISHIN-RO-001 Read-Only Verification Harness
//
// Strictly READ-ONLY Solana Mainnet-Beta verification harness for the
// provisional FISHIN/WSOL Raydium AMM V4 candidate.
//
// GOVERNANCE NOTICE:
//   * This script does NOT approve D-1-FISHIN-RO-001, OD-4, OD-3, D5, or salvage.
//   * Environment variables (`D1_AUTH_ID`, `D1_OWNER_APPROVAL`,
//     `D1_APPROVAL_TIMESTAMP_UTC`) are operator assertions only — never
//     independent cryptographic proof of owner approval.
//   * Zero transactions, zero signing, zero simulations, zero state mutations,
//     and zero credential/URL logging.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PublicKey } from "@solana/web3.js";

// ============================================================================
// Source-pinned constants (GraveYield/graveyield-protocol)
// ============================================================================

// Layer B — Chain-specific constants (Solana Mainnet-Beta only)
export const SOLANA_MAINNET_CHAIN = Object.freeze({
  CHAIN_ID: "solana:mainnet-beta",
  COMMITMENT: "finalized",
  // scripts/devnet/test/deploy_gate.test.mjs:1093
  GENESIS_HASH: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  WSOL_MINT: "So11111111111111111111111111111111111111112",
  SPL_TOKEN_PROGRAM_ID: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  TOKEN_ACCOUNT_SIZE: 165,
});

// Layer C — Protocol-adapter constants (Raydium AMM V4 only; NOT universal)
export const RAYDIUM_V4_PROTOCOL = Object.freeze({
  ADAPTER_ID: "raydium-amm-v4",
  // programs/grave-vault/src/constants.rs:87,92-93
  PROGRAM_ID: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  AMM_AUTHORITY: "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1",
  // programs/grave-scanner/src/adapters/raydium_v4.rs:43,57-61
  AMM_INFO_SIZE: 752,
  AMM_OFFSETS: Object.freeze({
    COIN_VAULT: 336,
    PC_VAULT: 368,
    COIN_VAULT_MINT: 400,
    PC_VAULT_MINT: 432,
    LP_MINT: 464,
  }),
});

// Layer C (Locker) — UNCX Raydium V4 locker constants (ratified UNCX-only boundary)
export const UNCX_RAYDIUM_V4_LOCKER = Object.freeze({
  ADAPTER_ID: "uncx-raydium-v4",
  // programs/grave-scanner/src/adapters/locker.rs:75-115 & snapshotter/src/locked.rs:42-83
  PROGRAM_ID: "GsSCS3vPWrtJ5Y9aEVVT65fmrex5P5RGHXdZvsdbWgfo",
  TOKEN_LOCK_DISC: Uint8Array.from([0x49, 0xe4, 0x90, 0xf1, 0x9a, 0x2c, 0x5d, 0xee]),
  TOKEN_LOCK_SEED: "uncx_locker",
  MARKER_SEED: "global_lp_tracker",
  TOKEN_LOCK_SIZE: 146,
  OFFSETS: Object.freeze({
    AMM_ID: 9,
    LP_MINT: 41,
    LOCK_GLOBAL_ID: 73,
    CURRENT_LOCKED_AMOUNT: 106,
    LOCK_OWNER: 114,
  }),
});

// Layer D — Eligibility policy profile (Solana M1 v1; not assumed transferable to other chains)
export const SOLANA_M1_POLICY_PROFILE = Object.freeze({
  PROFILE_ID: "solana-m1-v1",
  // docs/PROTOCOL_SPEC.md:362-364, docs/M1_EXECUTION_SPEC.md:64, programs/grave-scanner/src/constants.rs:34
  C1_MIN_INACTIVITY_SECONDS: 7_776_000,
  C3_MIN_RAW_WSOL: 500_000_000n,
  C4_DEFAULT_BURN_DUST_THRESHOLD_RAW: 1_000n,
});

// Candidate-specific binding (D-1-FISHIN-RO-001 §2)
export const FISHIN_WSOL_CANDIDATE = Object.freeze({
  AUTH_ID: "D-1-FISHIN-RO-001",
  POOL_ADDRESS: "B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP",
  EXPECTED_BASE_MINT: "CwoUyDERehjuMVuPQdWFLrYKXahFWDxeoJC2gxNjtW1Z",
  EXPECTED_QUOTE_MINT: SOLANA_MAINNET_CHAIN.WSOL_MINT,
  EXPECTED_LP_MINT: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB",
  OWNER_TREASURY_NOT_SINK: "HnrUCi2R1kgCa68ZvTKzxQeaX3b9MAyTnYXoqQdxHE5f",
});

// Backwards-compatible composed view for callers/tests
export const D1_CONSTANTS = Object.freeze({
  AUTH_ID: FISHIN_WSOL_CANDIDATE.AUTH_ID,
  COMMITMENT: SOLANA_MAINNET_CHAIN.COMMITMENT,
  MAINNET_GENESIS_HASH: SOLANA_MAINNET_CHAIN.GENESIS_HASH,
  POOL_ADDRESS: FISHIN_WSOL_CANDIDATE.POOL_ADDRESS,
  RAYDIUM_V4_PROGRAM_ID: RAYDIUM_V4_PROTOCOL.PROGRAM_ID,
  RAYDIUM_V4_AMM_AUTHORITY: RAYDIUM_V4_PROTOCOL.AMM_AUTHORITY,
  EXPECTED_BASE_MINT: FISHIN_WSOL_CANDIDATE.EXPECTED_BASE_MINT,
  EXPECTED_QUOTE_MINT: FISHIN_WSOL_CANDIDATE.EXPECTED_QUOTE_MINT,
  EXPECTED_LP_MINT: FISHIN_WSOL_CANDIDATE.EXPECTED_LP_MINT,
  SPL_TOKEN_PROGRAM_ID: SOLANA_MAINNET_CHAIN.SPL_TOKEN_PROGRAM_ID,
  AMM_INFO_SIZE: RAYDIUM_V4_PROTOCOL.AMM_INFO_SIZE,
  TOKEN_ACCOUNT_SIZE: SOLANA_MAINNET_CHAIN.TOKEN_ACCOUNT_SIZE,
  AMM_OFFSETS: RAYDIUM_V4_PROTOCOL.AMM_OFFSETS,
  UNCX_PROGRAM_ID: UNCX_RAYDIUM_V4_LOCKER.PROGRAM_ID,
  UNCX_TOKEN_LOCK_DISC: UNCX_RAYDIUM_V4_LOCKER.TOKEN_LOCK_DISC,
  UNCX_TOKEN_LOCK_SEED: UNCX_RAYDIUM_V4_LOCKER.TOKEN_LOCK_SEED,
  UNCX_MARKER_SEED: UNCX_RAYDIUM_V4_LOCKER.MARKER_SEED,
  UNCX_TOKEN_LOCK_SIZE: UNCX_RAYDIUM_V4_LOCKER.TOKEN_LOCK_SIZE,
  UNCX_OFFSETS: UNCX_RAYDIUM_V4_LOCKER.OFFSETS,
  C1_MIN_INACTIVITY_SECONDS: SOLANA_M1_POLICY_PROFILE.C1_MIN_INACTIVITY_SECONDS,
  C3_MIN_RAW_WSOL: SOLANA_M1_POLICY_PROFILE.C3_MIN_RAW_WSOL,
  C4_DEFAULT_BURN_DUST_THRESHOLD_RAW: SOLANA_M1_POLICY_PROFILE.C4_DEFAULT_BURN_DUST_THRESHOLD_RAW,
  OWNER_TREASURY_NOT_SINK: FISHIN_WSOL_CANDIDATE.OWNER_TREASURY_NOT_SINK,
});

export const ALLOWED_RPC_METHODS = new Set([
  "getGenesisHash",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenAccountBalance",
  "getTokenSupply",
  "getTokenLargestAccounts",
  "getTokenAccountsByOwner",
  "getProgramAccounts",
  "getSignaturesForAddress",
  "getTransaction",
  "getBlockTime",
  "getBlock",
]);

const ISO_UTC_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/;

// ============================================================================
// Pure validation & sanitization helpers
// ============================================================================

/** Validate a real UTC ISO-8601 calendar timestamp (rejects e.g. 2026-02-30T00:00:00Z). */
export function isValidUtcIsoTimestamp(value) {
  if (typeof value !== "string") return false;
  const m = ISO_UTC_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  if (!Number.isFinite(ms)) return false;
  const d = new Date(ms);
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day &&
    d.getUTCHours() === hour &&
    d.getUTCMinutes() === minute &&
    d.getUTCSeconds() === second
  );
}

/** Validate mock endpoint is strictly loopback HTTP (blocks public RPC in mock mode). */
export function assertLoopbackMockUrl(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.trim() === "") {
    throw new Error("BLOCKED: MOCK_RPC_URL is required in --mock mode.");
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("BLOCKED: MOCK_RPC_URL is not a valid URL.");
  }
  if (parsed.protocol !== "http:") {
    throw new Error("BLOCKED: --mock mode requires http:// loopback endpoint.");
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]" && host !== "::1") {
    throw new Error("BLOCKED: --mock mode rejects non-loopback endpoint.");
  }
  return parsed.toString();
}

/** Validate D-1 authorization gate before any network I/O. */
export function validateAuthorizationGate({ mockMode, env }) {
  if (mockMode) {
    const endpoint = assertLoopbackMockUrl(env.MOCK_RPC_URL ?? "");
    return {
      mode: "mock",
      endpoint,
      authorization: {
        id: "MOCK",
        ownerApproval: "MOCK_ONLY_NOT_OWNER_APPROVAL",
        approvalTimestampUtc: null,
        operatorAssertionOnly: true,
      },
    };
  }
  const authId = env.D1_AUTH_ID ?? "";
  const approval = env.D1_OWNER_APPROVAL ?? "";
  const approvalTs = env.D1_APPROVAL_TIMESTAMP_UTC ?? "";
  if (authId !== D1_CONSTANTS.AUTH_ID) {
    throw new Error(`BLOCKED: D1_AUTH_ID must equal ${D1_CONSTANTS.AUTH_ID}.`);
  }
  if (approval !== "APPROVED") {
    throw new Error("BLOCKED: D1_OWNER_APPROVAL must be explicitly set to APPROVED.");
  }
  if (!isValidUtcIsoTimestamp(approvalTs)) {
    throw new Error("BLOCKED: D1_APPROVAL_TIMESTAMP_UTC must be a valid UTC ISO-8601 date-time.");
  }
  const rpcUrl = env.MAINNET_RPC_URL ?? "";
  if (rpcUrl.trim() === "") {
    throw new Error("BLOCKED: MAINNET_RPC_URL is required in live mode.");
  }
  let parsed;
  try {
    parsed = new URL(rpcUrl);
  } catch {
    throw new Error("BLOCKED: MAINNET_RPC_URL is not a valid URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("BLOCKED: MAINNET_RPC_URL must use http or https.");
  }
  return {
    mode: "live",
    endpoint: rpcUrl,
    authorization: {
      id: authId,
      ownerApproval: approval,
      approvalTimestampUtc: approvalTs,
      operatorAssertionOnly: true,
      notice: "Environment variables are operator assertions, not independent cryptographic proof of owner approval.",
    },
  };
}

/** Validate bounded integer configuration to prevent unbounded loops/queries. */
export function parseBoundedInt(raw, fallback, min, max, name) {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Invalid ${name}: must be an integer in [${min}, ${max}].`);
  }
  return n;
}

/** Scrub any URL or query/credential fragment from error strings. */
export function sanitizeErrorMessage(message) {
  return String(message ?? "unknown error")
    .replace(/https?:\/\/[^\s'"]+/gi, "[REDACTED_URL]")
    .replace(/\/\/[^\s'"]+/g, "[REDACTED_URL]")
    .replace(/(api[_-]?key|token|secret|authorization)\s*[:=]\s*[^\s,'"]+/gi, "$1=[REDACTED]");
}

/** Decode 32-byte Pubkey via @solana/web3.js (canonical Base58, no hand-rolled codec). */

/** Byte-exact mirror of vendor/protocol/sdk/src/web3compat.ts findProgramAddressSync (works on Node 18+ and Node 24). */
export function findProgramAddressSync(seeds, programId) {
  const domain = Buffer.from("ProgramDerivedAddress", "utf8");
  for (let bump = 255; bump >= 0; bump--) {
    const hasher = createHash("sha256");
    for (const seed of seeds) hasher.update(seed);
    hasher.update(Uint8Array.of(bump));
    hasher.update(programId.toBytes());
    hasher.update(domain);
    const digest = hasher.digest();
    if (!PublicKey.isOnCurve(digest)) {
      return [new PublicKey(digest), bump];
    }
  }
  throw new Error("Unable to find viable PDA bump");
}

export function pubkeyAt(buf, offset) {
  return new PublicKey(buf.subarray(offset, offset + 32)).toBase58();
}

/** Validate and decode ONLY source-verified AmmInfo fields (752-byte Raydium V4 layout). */
export function decodeAmmInfo(accountValue) {
  if (!accountValue || !Array.isArray(accountValue.data) || typeof accountValue.data[0] !== "string") {
    return { ok: false, reason: "pool_account_missing_or_unreadable" };
  }
  const raw = Buffer.from(accountValue.data[0], "base64");
  const owner = accountValue.owner;
  const executable = Boolean(accountValue.executable);
  if (owner !== D1_CONSTANTS.RAYDIUM_V4_PROGRAM_ID) {
    return { ok: false, reason: "pool_owner_mismatch", owner, dataLen: raw.length, executable };
  }
  if (executable) {
    return { ok: false, reason: "pool_account_unexpectedly_executable", owner, dataLen: raw.length, executable };
  }
  if (raw.length !== D1_CONSTANTS.AMM_INFO_SIZE) {
    return { ok: false, reason: "pool_data_length_mismatch", owner, dataLen: raw.length, executable };
  }
  const o = D1_CONSTANTS.AMM_OFFSETS;
  const decoded = {
    owner,
    executable,
    dataLen: raw.length,
    coin_vault: pubkeyAt(raw, o.COIN_VAULT),
    pc_vault: pubkeyAt(raw, o.PC_VAULT),
    coin_mint: pubkeyAt(raw, o.COIN_VAULT_MINT),
    pc_mint: pubkeyAt(raw, o.PC_VAULT_MINT),
    lp_mint: pubkeyAt(raw, o.LP_MINT),
  };
  const mintChecks = {
    coinMintMatches: decoded.coin_mint === D1_CONSTANTS.EXPECTED_BASE_MINT,
    pcMintMatches: decoded.pc_mint === D1_CONSTANTS.EXPECTED_QUOTE_MINT,
    lpMintMatches: decoded.lp_mint === D1_CONSTANTS.EXPECTED_LP_MINT,
  };
  const ok = mintChecks.coinMintMatches && mintChecks.pcMintMatches && mintChecks.lpMintMatches;
  return { ok, reason: ok ? "ok" : "pool_mint_mismatch", decoded, mintChecks };
}

/** Validate an SPL vault account and its token balance against expected identity. */
export function validateVault(acctResult, balResult, expectedMint) {
  const value = acctResult?.value;
  const info = value?.data?.parsed?.info;
  const balVal = balResult?.value;
  if (!value || !info || !balVal || typeof balVal.amount !== "string" || !/^\d+$/.test(balVal.amount)) {
    return { ok: false, reason: "vault_account_or_balance_missing" };
  }
  const ownerProgramOk = value.owner === D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID;
  const mintOk = info.mint === expectedMint;
  const authorityOk = info.owner === D1_CONSTANTS.RAYDIUM_V4_AMM_AUTHORITY;
  const stateOk = info.state === "initialized";
  const decimalsOk = Number.isInteger(balVal.decimals) && balVal.decimals === info.tokenAmount?.decimals;
  const rawMatchOk = info.tokenAmount?.amount === balVal.amount;
  const ok = ownerProgramOk && mintOk && authorityOk && stateOk && decimalsOk && rawMatchOk;
  return {
    ok,
    reason: ok ? "ok" : "vault_validation_failed",
    checks: { ownerProgramOk, mintOk, authorityOk, stateOk, decimalsOk, rawMatchOk },
    ownerProgram: value.owner,
    authority: info.owner,
    mint: info.mint,
    state: info.state,
    decimals: balVal.decimals,
    rawAmount: BigInt(balVal.amount),
  };
}

/** Resolve full account key list for both legacy and v0 (ALT loadedAddresses) transactions. */
export function resolveTxAccountKeys(tx) {
  const baseKeys = (tx?.transaction?.message?.accountKeys ?? []).map((k) =>
    typeof k === "string" ? k : k?.pubkey
  );
  const loadedW = tx?.meta?.loadedAddresses?.writable ?? [];
  const loadedR = tx?.meta?.loadedAddresses?.readonly ?? [];
  return [...baseKeys, ...loadedW, ...loadedR].filter((k) => typeof k === "string");
}

/** Check whether Raydium V4 was explicitly invoked (top-level or inner ix) referencing the pool or both vaults. */
export function hasRaydiumV4PoolInvocation(tx, poolAddr, coinVault, pcVault) {
  const allKeys = resolveTxAccountKeys(tx);
  const checkIx = (ix) => {
    const programId =
      typeof ix?.programId === "string"
        ? ix.programId
        : Number.isInteger(ix?.programIdIndex)
          ? allKeys[ix.programIdIndex]
          : null;
    if (programId !== D1_CONSTANTS.RAYDIUM_V4_PROGRAM_ID) return false;
    const ixAccounts = (ix?.accounts ?? []).map((a) =>
      typeof a === "string" ? a : Number.isInteger(a) ? allKeys[a] : null
    );
    const hasPool = ixAccounts.includes(poolAddr);
    const hasBothVaults = ixAccounts.includes(coinVault) && ixAccounts.includes(pcVault);
    return hasPool || hasBothVaults;
  };
  const topLevel = tx?.transaction?.message?.instructions ?? [];
  if (topLevel.some(checkIx)) return true;
  const innerGroups = tx?.meta?.innerInstructions ?? [];
  for (const grp of innerGroups) {
    if ((grp?.instructions ?? []).some(checkIx)) return true;
  }
  return false;
}

/**
 * Classify a transaction as a qualifying Raydium V4 economic swap.
 * Requires ALL of:
 *   1. Non-failed tx (`meta.err === null`).
 *   2. Explicit Raydium V4 instruction invocation referencing the pool or both vaults.
 *   3. Both `coin_vault` and `pc_vault` present in account keys with valid pre & post token balances.
 *   4. Opposite-sign non-zero deltas across `coin_vault` and `pc_vault`.
 */
export function classifyRaydiumV4Swap(tx, poolAddr, coinVault, pcVault) {
  if (!tx || !tx.meta) return { isSwap: false, reason: "tx_missing_or_no_meta" };
  if (tx.meta.err !== null) return { isSwap: false, reason: "tx_failed" };
  const allKeys = resolveTxAccountKeys(tx);
  const invoked = hasRaydiumV4PoolInvocation(tx, poolAddr, coinVault, pcVault);
  if (!invoked) return { isSwap: false, reason: "no_raydium_v4_pool_instruction" };

  const vaultDelta = (vaultAddr) => {
    const idx = allKeys.indexOf(vaultAddr);
    if (idx < 0) return null;
    const pre = (tx.meta.preTokenBalances ?? []).find((b) => b.accountIndex === idx);
    const post = (tx.meta.postTokenBalances ?? []).find((b) => b.accountIndex === idx);
    if (!pre?.uiTokenAmount?.amount || !post?.uiTokenAmount?.amount) return null;
    if (!/^\d+$/.test(pre.uiTokenAmount.amount) || !/^\d+$/.test(post.uiTokenAmount.amount)) return null;
    const preAmt = BigInt(pre.uiTokenAmount.amount);
    const postAmt = BigInt(post.uiTokenAmount.amount);
    return { preAmt, postAmt, delta: postAmt - preAmt };
  };

  const dCoin = vaultDelta(coinVault);
  const dPc = vaultDelta(pcVault);
  if (!dCoin || !dPc) return { isSwap: false, reason: "missing_vault_pre_or_post_balances" };

  const oppositeSign = (dCoin.delta > 0n && dPc.delta < 0n) || (dCoin.delta < 0n && dPc.delta > 0n);
  if (!oppositeSign) {
    return { isSwap: false, reason: "non_swap_same_sign_or_zero_delta", dCoin, dPc };
  }
  return { isSwap: true, reason: "qualifying_raydium_v4_swap", dCoin, dPc };
}

/**
 * Exact BigInt rational decline calculation in basis points (no floating point):
 *   launch_ratio  = prePc / preCoin
 *   current_ratio = curPc / curCoin
 *   decline_bps   = floor(10_000 * (1 - current_ratio / launch_ratio))
 *                 = floor(10_000 - (curPc * preCoin * 10_000) / (curCoin * prePc))
 */
export function computeExactDeclineBps({ preCoin, prePc, curCoin, curPc }) {
  if (preCoin <= 0n || prePc <= 0n || curCoin <= 0n || curPc < 0n) return null;
  const num = curPc * preCoin * 10_000n;
  const den = curCoin * prePc;
  const retainedBps = num / den;
  return 10_000n - retainedBps;
}

// ============================================================================
// Bounded Read-Only RPC Client
// ============================================================================

export function createReadOnlyRpcClient({ endpoint, commitment = D1_CONSTANTS.COMMITMENT, maxRetries = 3, retryBaseMs = 250 }) {
  const log = [];
  let nextId = 1;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function call(method, params, scope) {
    if (!ALLOWED_RPC_METHODS.has(method)) {
      const errMsg = `PROHIBITED_RPC_METHOD: ${method}`;
      log.push({ ts: new Date().toISOString(), attempt: 0, method, scope, commitment, httpStatus: null, contextSlot: null, error: errMsg });
      throw new Error(errMsg);
    }

    let lastErr = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const ts = new Date().toISOString();
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
        });
        const httpStatus = res.status;
        let body = null;
        try {
          body = await res.json();
        } catch {
          body = { error: { code: -32700, message: "non-JSON RPC response" } };
        }
        const contextSlot = body?.result?.context?.slot ?? null;
        const sanitizedErr = body?.error ? sanitizeErrorMessage(JSON.stringify(body.error)) : null;
        log.push({ ts, attempt, method, scope, commitment, httpStatus, contextSlot, error: sanitizedErr });

        if (httpStatus === 200 && !body?.error) {
          return body.result;
        }
        // JSON-RPC application errors (HTTP 200 + body.error) and non-429 4xx are NOT retried.
        const retryable = httpStatus === 429 || (httpStatus >= 500 && httpStatus <= 599);
        lastErr = new Error(`${method} (${scope}) failed: HTTP ${httpStatus}${sanitizedErr ? ` ${sanitizedErr}` : ""}`);
        if (!retryable || attempt === maxRetries) {
          throw lastErr;
        }
      } catch (err) {
        const sanitized = sanitizeErrorMessage(err?.message ?? err);
        // Only retry transport errors if we didn't already log a non-retryable HTTP/JSON-RPC error
        if (lastErr === err) throw err;
        log.push({ ts, attempt, method, scope, commitment, httpStatus: null, contextSlot: null, error: sanitized });
        lastErr = new Error(`${method} (${scope}) transport error: ${sanitized}`);
        if (attempt === maxRetries) throw lastErr;
      }
      await sleep(retryBaseMs * (2 ** (attempt - 1)));
    }
    throw lastErr;
  }

  return { call, log };
}

// ============================================================================
// Detached SHA-256 Manifest Writer & Offline Verifier
// ============================================================================

export function writeDetachedManifest(outDir, filenames) {
  const sorted = [...new Set(filenames)].filter((f) => f !== "SHA256SUMS.txt").sort();
  const lines = sorted.map((f) => {
    const bytes = readFileSync(join(outDir, f));
    const digest = createHash("sha256").update(bytes).digest("hex");
    return `${digest}  ${f}`;
  });
  writeFileSync(join(outDir, "SHA256SUMS.txt"), lines.join("\n") + "\n", "utf8");
  return sorted;
}

export function verifyDetachedManifest(outDir) {
  const text = readFileSync(join(outDir, "SHA256SUMS.txt"), "utf8").trim();
  if (!text) return { ok: false, checked: 0, failures: ["empty manifest"] };
  const failures = [];
  let checked = 0;
  for (const line of text.split("\n")) {
    const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!m) {
      failures.push(`malformed line: ${line}`);
      continue;
    }
    const [, expected, file] = m;
    checked++;
    const actual = createHash("sha256").update(readFileSync(join(outDir, file))).digest("hex");
    if (actual !== expected) failures.push(`${file}: expected ${expected}, got ${actual}`);
  }
  return { ok: failures.length === 0, checked, failures };
}

// ============================================================================
// Main Verification Workflow
// ============================================================================

export async function runD1Verification({
  mockMode = false,
  env = process.env,
  outDir,
  nowUnixSeconds = Math.floor(Date.now() / 1000),
} = {}) {
  const gate = validateAuthorizationGate({ mockMode, env });
  const maxSigPages = parseBoundedInt(env.D1_MAX_SIG_PAGES, 15, 1, 50, "D1_MAX_SIG_PAGES");
  const maxTxInspect = parseBoundedInt(env.D1_MAX_TX_INSPECT, 100, 1, 500, "D1_MAX_TX_INSPECT");
  const maxLpHolders = parseBoundedInt(env.D1_MAX_LP_HOLDERS, 5000, 1, 50000, "D1_MAX_LP_HOLDERS");
  const maxRetries = parseBoundedInt(env.D1_MAX_RETRIES, 3, 1, 5, "D1_MAX_RETRIES");
  const retryBaseMs = parseBoundedInt(env.D1_RETRY_BASE_MS, mockMode ? 5 : 400, 1, 5000, "D1_RETRY_BASE_MS");

  const targetDir = outDir ?? env.D1_OUT_DIR ?? (mockMode ? "./d1-mock-evidence" : "./d1-fishin-ro-001-evidence");
  mkdirSync(targetDir, { recursive: true });

  const rpc = createReadOnlyRpcClient({
    endpoint: gate.endpoint,
    commitment: D1_CONSTANTS.COMMITMENT,
    maxRetries,
    retryBaseMs,
  });

  const writtenFiles = [];
  const writeJson = (filename, obj) => {
    const text = JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n";
    writeFileSync(join(targetDir, filename), text, "utf8");
    writtenFiles.push(filename);
  };

  // 1. Mainnet-Beta genesis hash gate
  const genesisHash = await rpc.call("getGenesisHash", [], "cluster:genesis");
  if (genesisHash !== D1_CONSTANTS.MAINNET_GENESIS_HASH) {
    writeJson("08_rpc_log.json", rpc.log);
    writeDetachedManifest(targetDir, writtenFiles);
    const err = new Error(`STOP: Genesis hash mismatch (${genesisHash} !== ${D1_CONSTANTS.MAINNET_GENESIS_HASH}).`);
    err.exitCode = 3;
    throw err;
  }

  // A. Pool Account Raw Verification
  const poolRes = await rpc.call(
    "getAccountInfo",
    [D1_CONSTANTS.POOL_ADDRESS, { encoding: "base64", commitment: D1_CONSTANTS.COMMITMENT }],
    `pool:${D1_CONSTANTS.POOL_ADDRESS}`
  );
  writeJson("01_pool_account.json", poolRes);
  const poolCheck = decodeAmmInfo(poolRes?.value);
  if (!poolCheck.ok) {
    writeJson("08_rpc_log.json", rpc.log);
    writeDetachedManifest(targetDir, writtenFiles);
    const err = new Error(`STOP: Pool identity validation failed (${poolCheck.reason}).`);
    err.exitCode = 4;
    throw err;
  }
  const pool = poolCheck.decoded;

  // B. Vaults & C3
  const [coinVaultAcct, coinVaultBal, pcVaultAcct, pcVaultBal] = await Promise.all([
    rpc.call("getAccountInfo", [pool.coin_vault, { encoding: "jsonParsed", commitment: D1_CONSTANTS.COMMITMENT }], `coin_vault:${pool.coin_vault}`),
    rpc.call("getTokenAccountBalance", [pool.coin_vault, { commitment: D1_CONSTANTS.COMMITMENT }], `coin_vault_bal:${pool.coin_vault}`),
    rpc.call("getAccountInfo", [pool.pc_vault, { encoding: "jsonParsed", commitment: D1_CONSTANTS.COMMITMENT }], `pc_vault:${pool.pc_vault}`),
    rpc.call("getTokenAccountBalance", [pool.pc_vault, { commitment: D1_CONSTANTS.COMMITMENT }], `pc_vault_bal:${pool.pc_vault}`),
  ]);
  const coinVaultVal = validateVault(coinVaultAcct, coinVaultBal, pool.coin_mint);
  const pcVaultVal = validateVault(pcVaultAcct, pcVaultBal, pool.pc_mint);
  const c3MeetsThreshold = pcVaultVal.ok && pcVaultVal.rawAmount >= D1_CONSTANTS.C3_MIN_RAW_WSOL;
  const c3Status = coinVaultVal.ok && pcVaultVal.ok && c3MeetsThreshold ? "VERIFIED" : "BLOCKED";
  writeJson("02_vaults.json", {
    coinVaultAcct, coinVaultBal, pcVaultAcct, pcVaultBal,
    validation: { coinVault: coinVaultVal, pcVault: pcVaultVal, c3MeetsThreshold, status: c3Status },
  });

  // C. LP Mint, Complete Holder Enumeration & C4
  const [lpMintAcct, lpSupplyRes, lpHoldersRaw] = await Promise.all([
    rpc.call("getAccountInfo", [pool.lp_mint, { encoding: "jsonParsed", commitment: D1_CONSTANTS.COMMITMENT }], `lp_mint:${pool.lp_mint}`),
    rpc.call("getTokenSupply", [pool.lp_mint, { commitment: D1_CONSTANTS.COMMITMENT }], `lp_supply:${pool.lp_mint}`),
    rpc.call("getProgramAccounts", [
      D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
      {
        commitment: D1_CONSTANTS.COMMITMENT,
        encoding: "jsonParsed",
        filters: [
          { dataSize: D1_CONSTANTS.TOKEN_ACCOUNT_SIZE },
          { memcmp: { offset: 0, bytes: pool.lp_mint } },
        ],
      },
    ], `lp_holders:${pool.lp_mint}`),
  ]);

  let enumerationComplete = Array.isArray(lpHoldersRaw) && lpHoldersRaw.length <= maxLpHolders;
  let holderValidationErrors = [];
  const holders = [];
  if (enumerationComplete) {
    for (const item of lpHoldersRaw) {
      const info = item?.account?.data?.parsed?.info;
      const amtStr = info?.tokenAmount?.amount;
      if (
        !item?.pubkey ||
        item?.account?.owner !== D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID ||
        info?.mint !== pool.lp_mint ||
        info?.state !== "initialized" ||
        typeof info?.owner !== "string" ||
        typeof amtStr !== "string" ||
        !/^\d+$/.test(amtStr)
      ) {
        holderValidationErrors.push(`invalid_holder_account:${item?.pubkey ?? "unknown"}`);
        enumerationComplete = false;
        continue;
      }
      holders.push({
        token_account: item.pubkey,
        owner: info.owner,
        raw_balance: amtStr,
        state: info.state,
      });
    }
    holders.sort((a, b) => a.token_account.localeCompare(b.token_account));
  } else {
    holderValidationErrors.push("enumeration_missing_or_exceeded_max_lp_holders");
  }

  const lpMintOwnerOk = lpMintAcct?.value?.owner === D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID;
  const lpSupplyRaw =
    typeof lpSupplyRes?.value?.amount === "string" && /^\d+$/.test(lpSupplyRes.value.amount)
      ? BigInt(lpSupplyRes.value.amount)
      : null;
  const enumeratedSum = holders.reduce((acc, h) => acc + BigInt(h.raw_balance), 0n);
  const supplyReconciled = enumerationComplete && lpSupplyRaw !== null && enumeratedSum === lpSupplyRaw;
  const c4NotFullyBurned = lpSupplyRaw !== null && lpSupplyRaw > 0n;
  const c4Gt1000Raw = lpSupplyRaw !== null && lpSupplyRaw > D1_CONSTANTS.C4_DEFAULT_BURN_DUST_THRESHOLD_RAW;
  // Governing default per docs/PROTOCOL_SPEC.md:362-364, docs/M1_EXECUTION_SPEC.md:64,
  // and programs/grave-scanner/src/criteria.rs:148 (strict > lp_burn_dust_threshold, default 1_000 raw).
  const c4Status = lpMintOwnerOk && supplyReconciled && c4Gt1000Raw ? "VERIFIED" : "BLOCKED";

  writeJson("03_lp_mint_and_holders.json", {
    lpMintAcct,
    lpSupply: lpSupplyRes,
    lpMintOwnerOk,
    enumerationComplete,
    holderValidationErrors,
    holderCount: holders.length,
    enumeratedSumRaw: enumeratedSum,
    lpSupplyRaw,
    supplyReconciled,
    c4SpecNote: {
      notFullyBurned: c4NotFullyBurned,
      exceedsDefault1000RawThreshold: c4Gt1000Raw,
      governingDefaultThresholdRaw: D1_CONSTANTS.C4_DEFAULT_BURN_DUST_THRESHOLD_RAW,
      governanceConfigurable: true,
      note: "docs/PROTOCOL_SPEC.md:362-364, docs/M1_EXECUTION_SPEC.md:64, and programs/grave-scanner/src/constants.rs:34 pin DEFAULT_LP_BURN_DUST_THRESHOLD = 1_000 raw (strict >), configurable via ProtocolConfig.lp_burn_dust_threshold.",
    },
    status: c4Status,
    holders,
  });

  // D. C1 Qualifying Swap Inactivity (Bounded Pagination)
  const allSigs = [];
  let before = undefined;
  let sigHistoryTruncated = false;
  for (let page = 1; page <= maxSigPages; page++) {
    const opts = { limit: 1000, commitment: D1_CONSTANTS.COMMITMENT, ...(before ? { before } : {}) };
    const batch = await rpc.call("getSignaturesForAddress", [D1_CONSTANTS.POOL_ADDRESS, opts], `sigs:${D1_CONSTANTS.POOL_ADDRESS}:p${page}`);
    if (!Array.isArray(batch)) {
      sigHistoryTruncated = true;
      break;
    }
    allSigs.push(...batch);
    if (batch.length < 1000) break;
    before = batch[batch.length - 1].signature;
    if (page === maxSigPages) sigHistoryTruncated = true;
  }

  let lastQualifyingSwap = null;
  let c1Inspected = 0;
  let c1SkippedFailed = 0;
  let c1SkippedNonSwap = 0;
  let c1FetchFailure = null;
  let c1HitInspectLimit = false;

  for (const sigInfo of allSigs) {
    if (sigInfo.err !== null) {
      c1SkippedFailed++;
      continue;
    }
    if (c1Inspected >= maxTxInspect) {
      c1HitInspectLimit = true;
      break;
    }
    c1Inspected++;
    let tx;
    try {
      tx = await rpc.call(
        "getTransaction",
        [sigInfo.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: D1_CONSTANTS.COMMITMENT }],
        `c1_tx:${sigInfo.signature}`
      );
    } catch (err) {
      c1FetchFailure = sanitizeErrorMessage(err?.message ?? err);
      break;
    }
    const cls = classifyRaydiumV4Swap(tx, D1_CONSTANTS.POOL_ADDRESS, pool.coin_vault, pool.pc_vault);
    if (!cls.isSwap) {
      c1SkippedNonSwap++;
      continue;
    }
    let blockTime = sigInfo.blockTime ?? tx?.blockTime ?? null;
    if (blockTime === null && Number.isInteger(sigInfo.slot)) {
      try {
        blockTime = await rpc.call("getBlockTime", [sigInfo.slot], `c1_blocktime:${sigInfo.slot}`);
      } catch {
        blockTime = null;
      }
    }
    lastQualifyingSwap = {
      signature: sigInfo.signature,
      slot: sigInfo.slot,
      blockTime,
      classification: cls,
    };
    break;
  }

  const inactivitySeconds =
    lastQualifyingSwap && typeof lastQualifyingSwap.blockTime === "number"
      ? nowUnixSeconds - lastQualifyingSwap.blockTime
      : null;
  const c1Status =
    !c1FetchFailure &&
    !c1HitInspectLimit &&
    lastQualifyingSwap !== null &&
    inactivitySeconds !== null &&
    inactivitySeconds >= D1_CONSTANTS.C1_MIN_INACTIVITY_SECONDS
      ? "VERIFIED"
      : "UNVERIFIED";

  writeJson("04_c1_inactivity.json", {
    totalSignaturesFetched: allSigs.length,
    sigHistoryTruncated,
    c1Inspected,
    c1SkippedFailed,
    c1SkippedNonSwap,
    c1HitInspectLimit,
    c1FetchFailure,
    nowUnixSeconds,
    requiredSeconds: D1_CONSTANTS.C1_MIN_INACTIVITY_SECONDS,
    inactivitySeconds,
    lastQualifyingSwap,
    status: c1Status,
  });

  // E. C2 Exploratory First-Swap & ORACLE-001 Assessment (Always UNVERIFIED without on-chain attestation)
  let exploratoryFirstSwap = null;
  let c2Inspected = 0;
  let c2FetchFailure = null;
  if (!sigHistoryTruncated && allSigs.length > 0 && coinVaultVal.ok && pcVaultVal.ok) {
    for (let i = allSigs.length - 1; i >= 0 && c2Inspected < maxTxInspect; i--) {
      const sigInfo = allSigs[i];
      if (sigInfo.err !== null) continue;
      c2Inspected++;
      let tx;
      try {
        tx = await rpc.call(
          "getTransaction",
          [sigInfo.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: D1_CONSTANTS.COMMITMENT }],
          `c2_tx:${sigInfo.signature}`
        );
      } catch (err) {
        c2FetchFailure = sanitizeErrorMessage(err?.message ?? err);
        break;
      }
      const cls = classifyRaydiumV4Swap(tx, D1_CONSTANTS.POOL_ADDRESS, pool.coin_vault, pool.pc_vault);
      if (cls.isSwap) {
        const declineBps = computeExactDeclineBps({
          preCoin: cls.dCoin.preAmt,
          prePc: cls.dPc.preAmt,
          curCoin: coinVaultVal.rawAmount,
          curPc: pcVaultVal.rawAmount,
        });
        exploratoryFirstSwap = {
          signature: sigInfo.signature,
          slot: sigInfo.slot,
          blockTime: sigInfo.blockTime ?? tx?.blockTime ?? null,
          preCoinRaw: cls.dCoin.preAmt,
          prePcRaw: cls.dPc.preAmt,
          currentCoinRaw: coinVaultVal.rawAmount,
          currentPcRaw: pcVaultVal.rawAmount,
          exactDeclineBps: declineBps,
          note: "Exploratory reserve-ratio reconstruction only; NOT an ORACLE-001 attestation.",
        };
        break;
      }
    }
  }
  const c2Status = "UNVERIFIED";
  writeJson("05_c2_launch_price.json", {
    sigHistoryTruncated,
    c2Inspected,
    c2FetchFailure,
    exploratoryFirstSwap,
    oracle001Assessment: {
      mainnetLaunchPricePdaPresent: false,
      ed25519AttestationPresent: false,
      reason: "GraveScanner is not deployed on Mainnet-Beta; no Mainnet LaunchPrice PDA or ORACLE-001 Ed25519 attestation exists.",
    },
    specConflict: "Legacy documentation references Pyth price feeds; implemented grave-scanner code uses ORACLE-001 168-byte Ed25519 launch-price attestations with zero Pyth integration (docs/ops/pyth-oracle-integration.md).",
    status: c2Status,
  });

  // F. C5 UNCX Screening (global_lp_tracker PDA + TokenLock PDA + Custody Reconciliation)
  const poolPk = new PublicKey(D1_CONSTANTS.POOL_ADDRESS);
  const uncxPk = new PublicKey(D1_CONSTANTS.UNCX_PROGRAM_ID);
  const [trackerPda] = findProgramAddressSync(
    [Buffer.from(D1_CONSTANTS.UNCX_MARKER_SEED, "utf8"), poolPk.toBytes()],
    uncxPk
  );

  const [trackerAcct, uncxLocksRaw] = await Promise.all([
    rpc.call("getAccountInfo", [trackerPda.toBase58(), { encoding: "base64", commitment: D1_CONSTANTS.COMMITMENT }], `uncx_tracker:${trackerPda.toBase58()}`),
    rpc.call("getProgramAccounts", [
      D1_CONSTANTS.UNCX_PROGRAM_ID,
      {
        commitment: D1_CONSTANTS.COMMITMENT,
        encoding: "base64",
        filters: [
          { dataSize: D1_CONSTANTS.UNCX_TOKEN_LOCK_SIZE },
          { memcmp: { offset: D1_CONSTANTS.UNCX_OFFSETS.AMM_ID, bytes: D1_CONSTANTS.POOL_ADDRESS } },
          { memcmp: { offset: D1_CONSTANTS.UNCX_OFFSETS.LP_MINT, bytes: pool.lp_mint } },
        ],
      },
    ], `uncx_locks:${D1_CONSTANTS.POOL_ADDRESS}`),
  ]);

  const parsedLocks = [];
  const lockErrors = [];
  for (const item of Array.isArray(uncxLocksRaw) ? uncxLocksRaw : []) {
    const ownerOk = item?.account?.owner === D1_CONSTANTS.UNCX_PROGRAM_ID;
    const rawData = item?.account?.data?.[0] ? Buffer.from(item.account.data[0], "base64") : null;
    const sizeOk = rawData !== null && rawData.length === D1_CONSTANTS.UNCX_TOKEN_LOCK_SIZE;
    const discOk = sizeOk && Buffer.from(rawData.subarray(0, 8)).equals(Buffer.from(D1_CONSTANTS.UNCX_TOKEN_LOCK_DISC));
    if (!ownerOk || !sizeOk || !discOk) {
      lockErrors.push(`invalid_token_lock:${item?.pubkey ?? "unknown"}`);
      parsedLocks.push({ address: item?.pubkey ?? null, ownerOk, sizeOk, discOk, pdaMatches: false });
      continue;
    }
    const ammId = pubkeyAt(rawData, D1_CONSTANTS.UNCX_OFFSETS.AMM_ID);
    const lpMint = pubkeyAt(rawData, D1_CONSTANTS.UNCX_OFFSETS.LP_MINT);
    const lockGlobalId = rawData.readBigUInt64LE(D1_CONSTANTS.UNCX_OFFSETS.LOCK_GLOBAL_ID);
    const currentLockedAmount = rawData.readBigUInt64LE(D1_CONSTANTS.UNCX_OFFSETS.CURRENT_LOCKED_AMOUNT);
    const lockOwner = pubkeyAt(rawData, D1_CONSTANTS.UNCX_OFFSETS.LOCK_OWNER);
    const idBuf = Buffer.alloc(8);
    idBuf.writeBigUInt64LE(lockGlobalId);
    const [expectedPda] = findProgramAddressSync(
      [Buffer.from(D1_CONSTANTS.UNCX_TOKEN_LOCK_SEED, "utf8"), idBuf],
      uncxPk
    );
    const pdaMatches = item.pubkey === expectedPda.toBase58();
    const bindingOk = ammId === D1_CONSTANTS.POOL_ADDRESS && lpMint === pool.lp_mint;
    if (!pdaMatches || !bindingOk) lockErrors.push(`pda_or_binding_mismatch:${item.pubkey}`);
    parsedLocks.push({
      address: item.pubkey,
      ownerOk,
      sizeOk,
      discOk,
      pdaMatches,
      bindingOk,
      lockGlobalId,
      currentLockedAmount,
      lockOwner,
    });
  }

  const totalUncxLocked = parsedLocks
    .filter((l) => l.discOk && l.pdaMatches && l.bindingOk)
    .reduce((acc, l) => acc + l.currentLockedAmount, 0n);

  const custodyCandidates =
    totalUncxLocked > 0n
      ? holders.filter((h) => BigInt(h.raw_balance) === totalUncxLocked)
      : [];
  const custodyReconciled = totalUncxLocked === 0n ? true : custodyCandidates.length === 1;
  const trackerExists = trackerAcct?.value !== null && trackerAcct?.value !== undefined;
  const trackerConsistent = !trackerExists || parsedLocks.length > 0;

  let c5Status;
  let c5Reason;
  if (lockErrors.length > 0) {
    c5Status = "BLOCKED";
    c5Reason = `invalid_uncx_lock_records: ${lockErrors.join(", ")}`;
  } else if (totalUncxLocked > 0n && !custodyReconciled) {
    c5Status = "BLOCKED";
    c5Reason = `custody_reconciliation_mismatch (totalUncxLocked=${totalUncxLocked}, matchingHolders=${custodyCandidates.length})`;
  } else if (totalUncxLocked > 0n) {
    c5Status = "BLOCKED";
    c5Reason = `active_uncx_locked_lp_detected (${totalUncxLocked} raw units)`;
  } else if (!trackerConsistent) {
    c5Status = "BLOCKED";
    c5Reason = "global_lp_tracker_exists_but_zero_token_locks_returned";
  } else {
    // Per D-1 §3.7: never mark C5 VERIFIED on absent tracker / empty UNCX query alone.
    c5Status = "UNVERIFIED";
    c5Reason = "UNCX query returned absent tracker and 0 TokenLock records; ratified inventory covers UNCX only and requires GY-OPS-RB-05 screening for non-UNCX lockers.";
  }

  writeJson("06_c5_uncx_screening.json", {
    uncxProgram: D1_CONSTANTS.UNCX_PROGRAM_ID,
    globalLpTrackerPda: trackerPda.toBase58(),
    globalLpTrackerExists: trackerExists,
    lockCount: parsedLocks.length,
    totalUncxLocked,
    custodyReconciled,
    custodyCandidates,
    lockErrors,
    parsedLocks,
    limitationStatement: "UNCX Raydium AMM V4 is the only query-authoritative locker in the ratified inventory; non-UNCX lockers are outside universal automated coverage.",
    reason: c5Reason,
    status: c5Status,
  });

  // G. OD-3 Draft Preparation (Strictly DRAFT ONLY)
  writeJson("07_od3_sink_ledger_draft.json", {
    _status: "DRAFT_ONLY_NOT_OWNER_APPROVED",
    _notice: "Do NOT submit to claims-snapshot.yml until owner approval, independent review, and GY-OPS-RB-05 screening are completed.",
    schema_version: 1,
    ledger_id: null,
    pool_address: D1_CONSTANTS.POOL_ADDRESS,
    amm_program_id: pool.owner,
    lp_mint: pool.lp_mint,
    entries: [],
    requiredApprovalFieldsForAnyEntry: [
      "owner", "token_account", "lp_mint", "raw_balance",
      "rationale", "evidence_references", "approval_identities",
      "independent_reviewer", "approved_at",
    ],
    excludedFromSinkClassificationByDesign: [
      "GraveVault PDAs",
      "UNCX custody PDAs",
      `Owner treasury (${D1_CONSTANTS.OWNER_TREASURY_NOT_SINK})`,
    ],
    enumeratedLpHoldersForOwnerReview: holders,
  });

  // 8. RPC Log
  writeJson("08_rpc_log.json", rpc.log);

  // 0. Final Summary (no self-hash; hashed externally into SHA256SUMS.txt)
  const summary = {
    architecture: {
      schemaVersion: "gy.d1-evidence-summary.v1",
      chainId: SOLANA_MAINNET_CHAIN.CHAIN_ID,
      protocolAdapter: RAYDIUM_V4_PROTOCOL.ADAPTER_ID,
      lockerAdapter: UNCX_RAYDIUM_V4_LOCKER.ADAPTER_ID,
      eligibilityProfile: SOLANA_M1_POLICY_PROFILE.PROFILE_ID,
      scopeNotice: "Candidate-specific Raydium AMM V4 harness; does not define universal GraveYield pool or chain boundaries.",
    },
    authorization: gate.authorization,
    mode: gate.mode,
    capturedAtUtc: new Date(nowUnixSeconds * 1000).toISOString(),
    clusterGenesisHash: genesisHash,
    commitment: D1_CONSTANTS.COMMITMENT,
    decodedPool: pool,
    criteria: {
      C1_inactivity: c1Status,
      C2_launch_price: c2Status,
      C3_recoverable_wsol: c3Status,
      C4_lp_supply: c4Status,
      C5_uncx_locker: c5Status,
      C6_epoch_confirmation: "NOT EXECUTED",
    },
    metrics: {
      c3QuoteVaultRaw: pcVaultVal.ok ? pcVaultVal.rawAmount : null,
      c4LpSupplyRaw: lpSupplyRaw,
      c4NotFullyBurned,
      c4Exceeds1000Raw: c4Gt1000Raw,
      lpHolderCount: holders.length,
      lpSupplyReconciled: supplyReconciled,
      c1InactivitySeconds: inactivitySeconds,
      c5UncxTrackerExists: trackerExists,
      c5UncxLockCount: parsedLocks.length,
      c5TotalUncxLocked: totalUncxLocked,
    },
    filesWritten: [...writtenFiles, "00_summary.json"].sort(),
  };
  writeJson("00_summary.json", summary);

  // Detached SHA-256 manifest covering every final evidence file including 00_summary.json
  const manifestFiles = writeDetachedManifest(targetDir, writtenFiles);
  return { outDir: targetDir, summary, manifestFiles };
}

// ============================================================================
// CLI Entrypoint
// ============================================================================

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const mockMode = process.argv.includes("--mock");
  runD1Verification({ mockMode })
    .then(({ outDir, summary, manifestFiles }) => {
      console.log(JSON.stringify({ outDir, criteria: summary.criteria, manifestCount: manifestFiles.length }, null, 2));
    })
    .catch((err) => {
      console.error(sanitizeErrorMessage(err?.message ?? err));
      process.exit(err?.exitCode ?? 1);
    });
}

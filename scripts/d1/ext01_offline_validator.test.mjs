// SPDX-License-Identifier: Apache-2.0
//
// GraveYield Protocol — D-1-FISHIN-RO-001-EXT-01 Fail-Closed Offline Test Matrix
//
// Zero network calls, zero RPC credentials, deterministic synthetic fixtures.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync as readFileSyncCompat, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  EXT01_CONSTANTS,
  decodeBase58,
  encodeBase58,
  parseStrictUtcTimestampMs,
  validateExt01Bundle,
} from "./ext01_offline_validator.mjs";


// Both pagination limits (1000/20) and exact Helius hostname (mainnet.helius-rpc.com)
// are now canonically owner-approved via D-1-FISHIN-RO-001-EXT-01-AMENDMENT-01.
// Tests invoke validateExt01Bundle directly with default canonical governance constants.
function validateWithSyntheticGovernance(bundle, extraOpts = {}) {
  return validateExt01Bundle(bundle, extraOpts);
}

function makePubkey(seed) {
  const bytes = new Uint8Array(32);
  bytes.fill(seed & 0xff);
  bytes[0] = (seed + 1) & 0xff;
  bytes[31] = ((seed * 7) + 3) & 0xff;
  return encodeBase58(bytes);
}

function buildSplTokenAccountBase64({
  mint = EXT01_CONSTANTS.LP_MINT,
  owner = makePubkey(99),
  amount = 1000n,
  state = 1, // 1=initialized, 2=frozen, 0=uninitialized
  size = 165,
} = {}) {
  const buf = Buffer.alloc(size, 0);
  if (size >= 32) Buffer.from(decodeBase58(mint)).copy(buf, 0);
  if (size >= 64) Buffer.from(decodeBase58(owner)).copy(buf, 32);
  if (size >= 72) buf.writeBigUInt64LE(BigInt(amount), 64);
  if (size >= 109) buf[108] = state;
  return buf.toString("base64");
}

function makeAccountEntry({
  pubkey = makePubkey(1),
  owner = EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
  executable = false,
  mint = EXT01_CONSTANTS.LP_MINT,
  amount = 500n,
  state = 1,
  size = 165,
} = {}) {
  return {
    pubkey,
    account: {
      owner,
      executable,
      data: [buildSplTokenAccountBase64({ mint, amount, state, size }), "base64"],
    },
  };
}

function makeSupplyRequest({ minContextSlot = undefined } = {}) {
  const req = {
    provider: EXT01_CONSTANTS.PROVIDER,
    method: EXT01_CONSTANTS.SUPPLY_METHOD,
    lp_mint: EXT01_CONSTANTS.LP_MINT,
    commitment: EXT01_CONSTANTS.COMMITMENT,
  };
  if (minContextSlot !== undefined) {
    req.minContextSlot = minContextSlot;
  }
  return req;
}

function makePageRequest({ anchorSlot = 480_000_000, paginationKey = null } = {}) {
  const req = {
    provider: EXT01_CONSTANTS.PROVIDER,
    method: EXT01_CONSTANTS.METHOD,
    commitment: EXT01_CONSTANTS.COMMITMENT,
    encoding: EXT01_CONSTANTS.ENCODING,
    token_program: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
    lp_mint: EXT01_CONSTANTS.LP_MINT,
    filters: [{ memcmp: { offset: 0, bytes: EXT01_CONSTANTS.LP_MINT } }],
    withContext: true,
    minContextSlot: anchorSlot,
    limit: EXT01_CONSTANTS.APPROVED_LIMIT,
  };
  if (paginationKey !== null) {
    req.paginationKey = paginationKey;
  } else {
    req.paginationKey = null;
  }
  return req;
}

/**
 * Attach valid sequential per-page request evidence to any custom page list
 * that does not explicitly specify `request`, preserving cursor continuity.
 */
function formatUtcSec(offsetSec) {
  const d = new Date(EXT01_CONSTANTS.WINDOW_START_MS + offsetSec * 1000);
  return d.toISOString().replace(".000Z", "Z");
}

function attachDefaultPageRequests(pages, anchorSlot) {
  let prevCursor = null;
  return pages.map((p, idx) => {
    if (!p || typeof p !== "object") return p;
    const baseSec = 120 + idx * 10;
    const enriched = { ...p };
    if (!Object.prototype.hasOwnProperty.call(enriched, "request")) {
      enriched.request = makePageRequest({ anchorSlot, paginationKey: prevCursor });
    }
    if (!Object.prototype.hasOwnProperty.call(enriched, "request_timestamp_utc")) {
      enriched.request_timestamp_utc = formatUtcSec(baseSec);
    }
    if (!Object.prototype.hasOwnProperty.call(enriched, "response_timestamp_utc")) {
      enriched.response_timestamp_utc = formatUtcSec(baseSec + 2);
    }
    const returned = p?.result?.value?.paginationKey;
    prevCursor = typeof returned === "string" ? returned : null;
    return enriched;
  });
}

function makeValidBundle({
  anchorSlot = 480_000_000,
  totalSupply = "1500",
  pages,
  finalSlot = 480_000_005,
  genesisHash = EXT01_CONSTANTS.MAINNET_GENESIS_HASH,
} = {}) {
  const resolvedPages = pages
    ? attachDefaultPageRequests(pages, anchorSlot)
    : [
        {
          request: makePageRequest({ anchorSlot, paginationKey: null }),
          request_timestamp_utc: "2026-12-15T18:02:00Z",
          response_timestamp_utc: "2026-12-15T18:02:02Z",
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 1 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 1000n, state: 1 })],
              paginationKey: "cursor_p2",
            },
          },
        },
        {
          request: makePageRequest({ anchorSlot, paginationKey: "cursor_p2" }),
          request_timestamp_utc: "2026-12-15T18:02:10Z",
          response_timestamp_utc: "2026-12-15T18:02:12Z",
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 2 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(2), amount: 500n, state: 1 })],
              paginationKey: null,
            },
          },
        },
      ];

  return {
    authorization_id: EXT01_CONSTANTS.AUTH_ID,
    operator: EXT01_CONSTANTS.OPERATOR,
    execution_environment: EXT01_CONSTANTS.EXECUTION_ENVIRONMENT,
    provider_identity: {
      provider: EXT01_CONSTANTS.PROVIDER,
      endpoint_secret_ref: EXT01_CONSTANTS.ENDPOINT_SECRET_REF,
      classification_method: "hostname_allowlist",
      endpoint_hostname: "mainnet.helius-rpc.com",
      hostname_approval_ref: EXT01_CONSTANTS.APPROVED_HOSTNAME_REF,
    },
    config: {
      cluster: EXT01_CONSTANTS.NETWORK,
      expected_genesis_hash: EXT01_CONSTANTS.MAINNET_GENESIS_HASH,
      provider: EXT01_CONSTANTS.PROVIDER,
      endpoint_secret_ref: EXT01_CONSTANTS.ENDPOINT_SECRET_REF,
      method: EXT01_CONSTANTS.METHOD,
      commitment: EXT01_CONSTANTS.COMMITMENT,
      encoding: EXT01_CONSTANTS.ENCODING,
      pool_address: EXT01_CONSTANTS.POOL_ADDRESS,
      token_program: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      filters: [{ memcmp: { offset: 0, bytes: EXT01_CONSTANTS.LP_MINT } }],
      with_context: true,
      min_context_slot: anchorSlot,
      limit: EXT01_CONSTANTS.APPROVED_LIMIT,
      max_pages: EXT01_CONSTANTS.APPROVED_MAX_PAGES,
      pagination_limits_approval_ref: EXT01_CONSTANTS.APPROVED_PAGINATION_LIMITS_REF,
    },
    genesis_hash: {
      request: { provider: EXT01_CONSTANTS.PROVIDER, method: EXT01_CONSTANTS.GENESIS_METHOD },
      request_timestamp_utc: "2026-12-15T18:00:10Z",
      response_timestamp_utc: "2026-12-15T18:00:12Z",
      httpStatus: 200,
      result: genesisHash,
    },
    anchor_slot: anchorSlot,
    anchor_provenance: {
      method: EXT01_CONSTANTS.SUPPLY_METHOD,
      commitment: EXT01_CONSTANTS.COMMITMENT,
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      response_context_slot: anchorSlot,
      timestamp_utc: "2026-12-15T18:01:00Z",
    },
    initial_supply: {
      request: makeSupplyRequest(),
      request_timestamp_utc: "2026-12-15T18:00:58Z",
      response_timestamp_utc: "2026-12-15T18:01:00Z",
      httpStatus: 200,
      result: { context: { slot: anchorSlot }, value: { amount: totalSupply, decimals: 9 } },
    },
    pages: resolvedPages,
    final_supply: {
      request: makeSupplyRequest({ minContextSlot: anchorSlot }),
      request_timestamp_utc: "2026-12-15T18:15:00Z",
      response_timestamp_utc: "2026-12-15T18:15:02Z",
      httpStatus: 200,
      result: { context: { slot: finalSlot }, value: { amount: totalSupply, decimals: 9 } },
    },
  };
}

describe("EXT-01 Offline Validator — Fail-Closed Test Matrix", () => {
  test("1. Valid multi-page enumeration ending in null cursor -> PARTIALLY VERIFIED (never VERIFIED)", () => {
    const res = validateWithSyntheticGovernance(makeValidBundle());
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.notEqual(res.classification, "VERIFIED");
    assert.equal(res.valid, true);
    assert.equal(res.pagination_completed, true);
    assert.equal(res.unique_account_count, 2);
    assert.equal(res.enumerated_sum_raw, "1500");
    assert.equal(res.failures.length, 0);
  });

  test("2. Short page followed by another page continues pagination cleanly", () => {
    const res = validateWithSyntheticGovernance(makeValidBundle());
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.pages_processed, 2);
  });

  test("3. Empty page with non-null cursor -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: { context: { slot: 480_000_001 }, value: { accounts: [], paginationKey: "cursor_next" } },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "empty_page_with_non_null_cursor"));
  });

  test("4. Repeated cursor -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 1000n })], paginationKey: "same_cursor" },
          },
        },
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_002 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(2), amount: 500n })], paginationKey: "same_cursor" },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "repeated_cursor"));
  });

  test("5. Cyclic cursor (A -> B -> A) -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 500n })], paginationKey: "cur_A" },
          },
        },
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_002 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(2), amount: 500n })], paginationKey: "cur_B" },
          },
        },
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_003 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(3), amount: 500n })], paginationKey: "cur_A" },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "cyclic_cursor"));
  });

  test("6. Missing or malformed cursor -> fail closed", () => {
    const bMissing = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: { context: { slot: 480_000_001 }, value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 1500n })] } },
        },
      ],
    });
    const r1 = validateWithSyntheticGovernance(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "malformed_cursor"));

    const bEmptyStr = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 1500n })], paginationKey: "" },
          },
        },
      ],
    });
    const r2 = validateWithSyntheticGovernance(bEmptyStr);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "malformed_cursor"));
  });

  test("7. Page-cap exhaustion (20 pages with non-null cursor) -> incomplete / fail closed", () => {
    const pages = Array.from({ length: 20 }, (_, i) => ({
      httpStatus: 200,
      result: {
        context: { slot: 480_000_001 + i },
        value: {
          accounts: [makeAccountEntry({ pubkey: makePubkey(i + 1), amount: 75n })],
          paginationKey: `cursor_${i + 2}`,
        },
      },
    }));
    const res = validateWithSyntheticGovernance(makeValidBundle({ pages }));
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.pagination_completed, false);
    assert.ok(res.failures.some((f) => f.code === "page_cap_exhausted"));
  });

  test("8. Duplicate account address across pages -> fail closed", () => {
    const dupPubkey = makePubkey(10);
    const b = makeValidBundle({
      totalSupply: "1000",
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: { accounts: [makeAccountEntry({ pubkey: dupPubkey, amount: 500n })], paginationKey: "p2" },
          },
        },
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_002 },
            value: { accounts: [makeAccountEntry({ pubkey: dupPubkey, amount: 500n })], paginationKey: null },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.duplicate_count, 1);
    assert.ok(res.failures.some((f) => f.code === "duplicate_account_address"));
  });

  test("9. Wrong program owner (e.g. Token-2022) -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", amount: 1500n })],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("wrong_program_owner")));
  });

  test("10. Wrong LP mint -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), mint: makePubkey(77), amount: 1500n })],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("wrong_lp_mint")));
  });

  test("11. Malformed token-account layout (100 bytes instead of 165) -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), size: 100, amount: 1500n })],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("malformed_token_account_layout")));
  });

  test("12. Unsupported or invalid account data (uninitialized state=0 and >165-byte extension) -> fail closed", () => {
    const bUninit = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), state: 0, amount: 1500n })],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const r1 = validateWithSyntheticGovernance(bUninit);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("invalid_account_state:0")));

    const bExt = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), size: 200, amount: 1500n })],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const r2 = validateWithSyntheticGovernance(bExt);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("unsupported_account_data_length")));
  });

  test("13. Frozen token account (state=2) is included and classified correctly", () => {
    const b = makeValidBundle({
      totalSupply: "1500",
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [
                makeAccountEntry({ pubkey: makePubkey(1), amount: 1000n, state: 1 }),
                makeAccountEntry({ pubkey: makePubkey(2), amount: 500n, state: 2 }),
              ],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.breakdown.initialized_count, 1);
    assert.equal(res.breakdown.initialized_sum_raw, "1000");
    assert.equal(res.breakdown.frozen_count, 1);
    assert.equal(res.breakdown.frozen_sum_raw, "500");
    assert.equal(res.enumerated_sum_raw, "1500");
  });

  test("14. Unbound jsonParsed account payload (even with valid fields) -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_001 },
            value: {
              accounts: [
                {
                  pubkey: makePubkey(1),
                  account: {
                    owner: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
                    executable: false,
                    data: {
                      parsed: {
                        type: "account",
                        info: {
                          mint: EXT01_CONSTANTS.LP_MINT,
                          owner: makePubkey(99),
                          state: "initialized",
                          tokenAmount: { amount: "1500" },
                        },
                      },
                    },
                  },
                },
              ],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(
      res.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("unsupported_or_malformed_account_data")),
    );
  });

  test("15. Page slot below anchor -> fail closed", () => {
    const b = makeValidBundle({
      anchorSlot: 480_000_010,
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: 480_000_009 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 1500n })], paginationKey: null },
          },
        },
      ],
      finalSlot: 480_000_012,
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "slot_below_anchor"));
  });

  test("16. Initial supply read failure -> fail closed", () => {
    const b = makeValidBundle();
    b.initial_supply = { httpStatus: 500, error: { code: -32000, message: "internal error" } };
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "initial_supply_failed"));
  });

  test("17. Final supply read failure -> fail closed", () => {
    const b = makeValidBundle();
    b.final_supply = { httpStatus: 200, error: { code: -32600, message: "bad request" } };
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_failed"));
  });

  test("18. Initial supply mismatch -> fail closed", () => {
    const b = makeValidBundle();
    b.initial_supply.result.value.amount = "9999";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.reconciliation.initial_supply_match, false);
    assert.ok(res.failures.some((f) => f.code === "initial_supply_mismatch"));
  });

  test("19. Final supply mismatch -> fail closed", () => {
    const b = makeValidBundle();
    b.final_supply.result.value.amount = "9999";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.reconciliation.final_supply_match, false);
    assert.ok(res.failures.some((f) => f.code === "final_supply_mismatch"));
  });

  test("20. Supply drift between initial and final reads -> fail closed", () => {
    const b = makeValidBundle();
    b.final_supply.result.value.amount = "1501";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.reconciliation.supply_drift_detected, true);
    assert.ok(res.failures.some((f) => f.code === "supply_drift"));
  });

  test("21. RPC error representation (HTTP 429 / JSON-RPC -32600) -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        { httpStatus: 429, error: { code: 429, message: "rate limited" } },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "rpc_http_error"));
  });

  test("22. Timeout representation -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        { timeout: true },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "rpc_timeout"));
  });

  test("23. Malformed provider response -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        { httpStatus: 200, result: { accounts: "not-an-array" } },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "malformed_provider_response"));
  });

  test("24. Cluster mismatch (Devnet genesis hash) -> fail closed", () => {
    const b = makeValidBundle({
      genesisHash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "cluster_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Strict Config & Frozen Limits Regressions", () => {
  test("25. Missing configuration -> BLOCKED (missing_config)", () => {
    const b = makeValidBundle();
    delete b.config;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_config"));
  });

  test("26. Missing provider -> BLOCKED (missing_provider)", () => {
    const b = makeValidBundle();
    delete b.config.provider;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_provider"));
  });

  test("27. Wrong provider (alchemy) -> BLOCKED (invalid_provider)", () => {
    const b = makeValidBundle();
    b.config.provider = "alchemy";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_provider"));
  });

  test("28. Missing method -> BLOCKED (missing_method)", () => {
    const b = makeValidBundle();
    delete b.config.method;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_method"));
  });

  test("29. Wrong method (getProgramAccounts) -> BLOCKED (invalid_method)", () => {
    const b = makeValidBundle();
    b.config.method = "getProgramAccounts";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_method"));
  });

  test("30. Wrong commitment (confirmed) -> BLOCKED (invalid_commitment)", () => {
    const b = makeValidBundle();
    b.config.commitment = "confirmed";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_commitment"));
  });

  test("31. Wrong token program (Token-2022) -> BLOCKED (invalid_token_program)", () => {
    const b = makeValidBundle();
    b.config.token_program = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_token_program"));
  });

  test("32. Wrong LP mint -> BLOCKED (invalid_lp_mint)", () => {
    const b = makeValidBundle();
    b.config.lp_mint = makePubkey(88);
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_lp_mint"));
  });

  test("33. Wrong or missing memcmp offset (and prohibited dataSize filter) -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.config.filters;
    const r1 = validateWithSyntheticGovernance(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_mint_filter"));

    const bWrongOffset = makeValidBundle();
    bWrongOffset.config.filters = [{ memcmp: { offset: 32, bytes: EXT01_CONSTANTS.LP_MINT } }];
    const r2 = validateWithSyntheticGovernance(bWrongOffset);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_mint_filter"));

    const bMissingOffset = makeValidBundle();
    bMissingOffset.config.filters = [{ memcmp: { bytes: EXT01_CONSTANTS.LP_MINT } }];
    const r3 = validateWithSyntheticGovernance(bMissingOffset);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "invalid_mint_filter"));

    const bDataSize = makeValidBundle();
    bDataSize.config.filters = [
      { dataSize: 165 },
      { memcmp: { offset: 0, bytes: EXT01_CONSTANTS.LP_MINT } },
    ];
    const r4 = validateWithSyntheticGovernance(bDataSize);
    assert.equal(r4.classification, "BLOCKED");
    assert.ok(r4.failures.some((f) => f.code === "prohibited_data_size_filter"));
  });

  test("34. Wrong memcmp mint bytes -> BLOCKED (invalid_mint_filter)", () => {
    const b = makeValidBundle();
    b.config.filters = [{ memcmp: { offset: 0, bytes: makePubkey(77) } }];
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_mint_filter"));
  });

  test("35. Missing or false with_context -> BLOCKED (invalid_with_context)", () => {
    const bMissing = makeValidBundle();
    delete bMissing.config.with_context;
    const r1 = validateWithSyntheticGovernance(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_with_context"));

    const bFalse = makeValidBundle();
    bFalse.config.with_context = false;
    const r2 = validateWithSyntheticGovernance(bFalse);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_with_context"));
  });

  test("36. Missing or incorrect network/genesis configuration -> BLOCKED", () => {
    const bMissingCluster = makeValidBundle();
    delete bMissingCluster.config.cluster;
    const r1 = validateWithSyntheticGovernance(bMissingCluster);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_cluster"));

    const bWrongCluster = makeValidBundle();
    bWrongCluster.config.cluster = "solana:devnet";
    const r2 = validateWithSyntheticGovernance(bWrongCluster);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_cluster"));

    const bWrongCfgGenesis = makeValidBundle();
    bWrongCfgGenesis.config.expected_genesis_hash = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
    const r3 = validateWithSyntheticGovernance(bWrongCfgGenesis);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "cluster_mismatch"));
  });

  test("37. Missing or invalid anchor provenance -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.anchor_provenance;
    const r1 = validateWithSyntheticGovernance(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "missing_anchor_provenance"));

    const bWrongMint = makeValidBundle();
    bWrongMint.anchor_provenance.lp_mint = makePubkey(66);
    const r2 = validateWithSyntheticGovernance(bWrongMint);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_anchor_provenance"));
  });

  test("38. max_pages above 20 -> BLOCKED (max_pages_exceeds_cap)", () => {
    const b = makeValidBundle();
    b.config.max_pages = 25;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "max_pages_exceeds_cap"));
  });

  test("39. limit above 1000 -> BLOCKED (limit_exceeds_cap)", () => {
    const b = makeValidBundle();
    b.config.limit = 2000;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "limit_exceeds_cap"));
  });

  test("40. Caller option attempting to increase maxPages -> BLOCKED (caller_max_pages_exceeds_cap)", () => {
    const res = validateWithSyntheticGovernance(makeValidBundle(), { maxPages: 50 });
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "caller_max_pages_exceeds_cap"));
  });

  test("41. Caller option attempting to increase limit -> BLOCKED (caller_limit_exceeds_cap)", () => {
    const res = validateWithSyntheticGovernance(makeValidBundle(), { limit: 5000 });
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "caller_limit_exceeds_cap"));
  });

  test("42. Bundle configuration attempting to override frozen values (missing or non-frozen) -> BLOCKED", () => {
    const bMissingLimit = makeValidBundle();
    delete bMissingLimit.config.limit;
    const r1 = validateWithSyntheticGovernance(bMissingLimit);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_limit"));

    const bLowerLimit = makeValidBundle();
    bLowerLimit.config.limit = 500;
    const r2 = validateWithSyntheticGovernance(bLowerLimit);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_limit"));

    const bLowerPages = makeValidBundle();
    bLowerPages.config.max_pages = 10;
    const r3 = validateWithSyntheticGovernance(bLowerPages);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "invalid_max_pages"));

    const r4 = validateWithSyntheticGovernance(makeValidBundle(), { maxPages: 10 });
    assert.equal(r4.classification, "BLOCKED");
    assert.ok(r4.failures.some((f) => f.code === "caller_max_pages_override_rejected"));
  });

  test("43. Contradictory per-page request metadata -> BLOCKED (page_request_config_mismatch)", () => {
    const b = makeValidBundle();
    b.pages[0].request = {
      ...makePageRequest({ anchorSlot: 480_000_000, paginationKey: null }),
      provider: "alchemy",
      method: "getProgramAccounts",
      commitment: "confirmed",
      limit: 2000,
    };
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "page_request_config_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Standardized Anchor-Slot Provenance Regressions", () => {
  test("44. Anchor derived from initial_supply.result.context.slot when separate anchor_slot is omitted -> PARTIALLY VERIFIED", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_123, finalSlot: 480_000_130 });
    delete b.anchor_slot;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.anchor_slot, 480_000_123);
  });

  test("45. Separate anchor_slot matching initial_supply.result.context.slot -> PARTIALLY VERIFIED", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_200, finalSlot: 480_000_210 });
    b.anchor_slot = 480_000_200;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.anchor_slot, 480_000_200);
  });

  test("46. Separate anchor_slot differing from initial_supply.result.context.slot -> BLOCKED (anchor_slot_mismatch)", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_200, finalSlot: 480_000_210 });
    b.anchor_slot = 480_000_199;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "anchor_slot_mismatch"));
  });

  test("47. Missing initial_supply.result.context.slot -> BLOCKED (initial_supply_failed + missing_anchor_slot)", () => {
    const b = makeValidBundle();
    delete b.initial_supply.result.context.slot;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "initial_supply_failed"));
    assert.ok(res.failures.some((f) => f.code === "missing_anchor_slot"));
  });

  test("48. Invalid initial_supply.result.context.slot -> BLOCKED (initial_supply_failed + missing_anchor_slot)", () => {
    const b = makeValidBundle();
    b.initial_supply.result.context.slot = -1;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "initial_supply_failed"));
    assert.ok(res.failures.some((f) => f.code === "missing_anchor_slot"));
  });

  test("49. Page context slot equal to anchor -> PARTIALLY VERIFIED", () => {
    const anchorSlot = 480_000_500;
    const b = makeValidBundle({
      anchorSlot,
      finalSlot: anchorSlot,
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot },
            value: {
              accounts: [
                makeAccountEntry({ pubkey: makePubkey(1), amount: 1000n, state: 1 }),
                makeAccountEntry({ pubkey: makePubkey(2), amount: 500n, state: 1 }),
              ],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.observed_slot_range.min, anchorSlot);
  });

  test("50. Page context slot below anchor -> BLOCKED (slot_below_anchor)", () => {
    const anchorSlot = 480_000_500;
    const b = makeValidBundle({
      anchorSlot,
      finalSlot: anchorSlot + 5,
      pages: [
        {
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot - 1 },
            value: {
              accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 1500n, state: 1 })],
              paginationKey: null,
            },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "slot_below_anchor"));
  });

  test("51. Final supply context slot below anchor -> BLOCKED (final_supply_failed)", () => {
    const anchorSlot = 480_000_500;
    const b = makeValidBundle({
      anchorSlot,
      finalSlot: anchorSlot - 1,
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_failed" && f.detail.includes("final_supply_slot_below_anchor")));
  });
});

describe("EXT-01 Offline Validator — Mandatory Per-Page Request Evidence & Cursor-Chain Continuity", () => {
  test("52. Missing page.request metadata -> BLOCKED (missing_page_request_metadata)", () => {
    const b = makeValidBundle();
    delete b.pages[0].request;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_page_request_metadata"));
  });

  test("53. Empty page.request ({}) -> BLOCKED (page_request_config_mismatch)", () => {
    const b = makeValidBundle();
    b.pages[0].request = {};
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "page_request_config_mismatch"));
  });

  test("54. Page request missing individual required fields -> BLOCKED (page_request_config_mismatch)", () => {
    for (const field of ["provider", "method", "commitment", "token_program", "lp_mint", "filters", "withContext", "minContextSlot", "limit"]) {
      const b = makeValidBundle();
      delete b.pages[0].request[field];
      const res = validateWithSyntheticGovernance(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED when page.request.${field} is missing`);
      assert.ok(
        res.failures.some((f) => f.code === "page_request_config_mismatch"),
        `Expected page_request_config_mismatch when page.request.${field} is missing`,
      );
    }
  });

  test("55. Page 1 with non-null input paginationKey -> BLOCKED (invalid_page1_input_cursor)", () => {
    const b = makeValidBundle();
    b.pages[0].request.paginationKey = "unexpected_initial_cursor";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_page1_input_cursor"));
  });

  test("56. Page 2 missing or null input paginationKey -> BLOCKED (missing_or_invalid_input_cursor)", () => {
    const bOmitted = makeValidBundle();
    delete bOmitted.pages[1].request.paginationKey;
    const r1 = validateWithSyntheticGovernance(bOmitted);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "missing_or_invalid_input_cursor"));

    const bNull = makeValidBundle();
    bNull.pages[1].request.paginationKey = null;
    const r2 = validateWithSyntheticGovernance(bNull);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "missing_or_invalid_input_cursor"));
  });

  test("57. Page 2 input paginationKey mismatching Page 1 returned cursor -> BLOCKED (cursor_chain_mismatch)", () => {
    const b = makeValidBundle();
    b.pages[1].request.paginationKey = "wrong_cursor_p2";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "cursor_chain_mismatch"));
  });

  test("58. Valid 3-page sequential cursor chain (null -> cur_2 -> cur_3 -> null) -> PARTIALLY VERIFIED", () => {
    const anchorSlot = 480_000_000;
    const b = makeValidBundle({
      anchorSlot,
      totalSupply: "1500",
      pages: [
        {
          request: makePageRequest({ anchorSlot, paginationKey: null }),
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 1 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 500n })], paginationKey: "cur_2" },
          },
        },
        {
          request: makePageRequest({ anchorSlot, paginationKey: "cur_2" }),
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 2 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(2), amount: 500n })], paginationKey: "cur_3" },
          },
        },
        {
          request: makePageRequest({ anchorSlot, paginationKey: "cur_3" }),
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 3 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(3), amount: 500n })], paginationKey: null },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.pages_processed, 3);
    assert.equal(res.unique_account_count, 3);
  });

  test("59. Broken cursor continuity on Page 3 (reusing cur_2 instead of cur_3) -> BLOCKED (cursor_chain_mismatch)", () => {
    const anchorSlot = 480_000_000;
    const b = makeValidBundle({
      anchorSlot,
      totalSupply: "1500",
      pages: [
        {
          request: makePageRequest({ anchorSlot, paginationKey: null }),
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 1 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(1), amount: 500n })], paginationKey: "cur_2" },
          },
        },
        {
          request: makePageRequest({ anchorSlot, paginationKey: "cur_2" }),
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 2 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(2), amount: 500n })], paginationKey: "cur_3" },
          },
        },
        {
          request: makePageRequest({ anchorSlot, paginationKey: "cur_2" }),
          httpStatus: 200,
          result: {
            context: { slot: anchorSlot + 3 },
            value: { accounts: [makeAccountEntry({ pubkey: makePubkey(3), amount: 500n })], paginationKey: null },
          },
        },
      ],
    });
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "cursor_chain_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Mandatory Supply-Request Evidence Regressions", () => {
  test("60. Missing initial_supply.request metadata -> BLOCKED (missing_initial_supply_request_metadata)", () => {
    const b = makeValidBundle();
    delete b.initial_supply.request;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_initial_supply_request_metadata"));
  });

  test("61. Empty or contradictory initial_supply.request metadata -> BLOCKED (initial_supply_request_config_mismatch)", () => {
    const bEmpty = makeValidBundle();
    bEmpty.initial_supply.request = {};
    const r1 = validateWithSyntheticGovernance(bEmpty);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "initial_supply_request_config_mismatch"));

    for (const [field, badVal] of [
      ["provider", "alchemy"],
      ["method", "getAccountInfo"],
      ["lp_mint", makePubkey(88)],
      ["commitment", "confirmed"],
    ]) {
      const b = makeValidBundle();
      b.initial_supply.request[field] = badVal;
      const res = validateWithSyntheticGovernance(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for bad initial_supply.request.${field}`);
      assert.ok(res.failures.some((f) => f.code === "initial_supply_request_config_mismatch"));
    }
  });

  test("62. Missing final_supply.request metadata -> BLOCKED (missing_final_supply_request_metadata)", () => {
    const b = makeValidBundle();
    delete b.final_supply.request;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_final_supply_request_metadata"));
  });

  test("63. Empty or contradictory final_supply.request metadata -> BLOCKED (final_supply_request_config_mismatch)", () => {
    const bEmpty = makeValidBundle();
    bEmpty.final_supply.request = {};
    const r1 = validateWithSyntheticGovernance(bEmpty);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "final_supply_request_config_mismatch"));

    for (const [field, badVal] of [
      ["provider", "alchemy"],
      ["method", "getAccountInfo"],
      ["lp_mint", makePubkey(88)],
      ["commitment", "confirmed"],
    ]) {
      const b = makeValidBundle();
      b.final_supply.request[field] = badVal;
      const res = validateWithSyntheticGovernance(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for bad final_supply.request.${field}`);
      assert.ok(res.failures.some((f) => f.code === "final_supply_request_config_mismatch"));
    }
  });

  test("64. final_supply.request missing minContextSlot -> BLOCKED (final_supply_request_config_mismatch)", () => {
    const b = makeValidBundle();
    delete b.final_supply.request.minContextSlot;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_request_config_mismatch"));
  });

  test("65. final_supply.request minContextSlot differing from derived anchor_slot -> BLOCKED (final_supply_request_config_mismatch)", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_000, finalSlot: 480_000_010 });
    b.final_supply.request.minContextSlot = 479_999_999;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_request_config_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Strict Allowed-Key Enforcement (Reject Unapproved Extra Fields)", () => {
  test("66. Unapproved extra field in bundle.config -> BLOCKED (unapproved_config_field)", () => {
    const b = makeValidBundle();
    b.config.dataSlice = { offset: 0, length: 0 };
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "unapproved_config_field"));
  });

  test("67. Unapproved extra field in bundle.anchor_provenance -> BLOCKED (unapproved_anchor_provenance_field)", () => {
    const b = makeValidBundle();
    b.anchor_provenance.override_slot = 479_999_999;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "unapproved_anchor_provenance_field"));
  });

  test("68. Unapproved extra field in initial_supply.request -> BLOCKED (unapproved_initial_supply_request_field)", () => {
    const bEnc = makeValidBundle();
    bEnc.initial_supply.request.encoding = "base64";
    const r1 = validateWithSyntheticGovernance(bEnc);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "unapproved_initial_supply_request_field"));

    const bSlot = makeValidBundle();
    bSlot.initial_supply.request.minContextSlot = 480_000_000;
    const r2 = validateWithSyntheticGovernance(bSlot);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "unapproved_initial_supply_request_field"));
  });

  test("69. Unapproved extra field in final_supply.request -> BLOCKED (unapproved_final_supply_request_field)", () => {
    const b = makeValidBundle();
    b.final_supply.request.dataSlice = { offset: 0, length: 0 };
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "unapproved_final_supply_request_field"));
  });

  test("70. Unapproved extra field in page.request (dataSlice, changedSinceSlot, extraFlag) -> BLOCKED (unapproved_page_request_field)", () => {
    for (const [field, val] of [
      ["dataSlice", { offset: 0, length: 0 }],
      ["changedSinceSlot", 480_000_000],
      ["extraFlag", true],
    ]) {
      const b = makeValidBundle();
      b.pages[0].request[field] = val;
      const res = validateWithSyntheticGovernance(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for extra page.request.${field}`);
      assert.ok(res.failures.some((f) => f.code === "unapproved_page_request_field"));
    }
  });
});

describe("EXT-01 Offline Validator — Finding 1: Authorization, Operator, Environment & Execution Window", () => {
  test("71. Missing or wrong authorization_id, operator, or execution_environment -> BLOCKED", () => {
    const b1 = makeValidBundle();
    b1.authorization_id = "D-1-FISHIN-RO-001";
    const r1 = validateWithSyntheticGovernance(b1);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_authorization_id"));

    const b2 = makeValidBundle();
    b2.operator = "unauthorized-user";
    const r2 = validateWithSyntheticGovernance(b2);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_operator"));

    const b3 = makeValidBundle();
    b3.execution_environment = "github-actions-runner";
    const r3 = validateWithSyntheticGovernance(b3);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "invalid_execution_environment"));
  });

  test("72. Inclusive window start (18:00:00Z) and pre-expiry (21:59:59Z) pass; before 18:00:00Z or at/after 22:00:00Z -> BLOCKED", () => {
    // Exact inclusive start passes
    const bStart = makeValidBundle();
    bStart.genesis_hash.request_timestamp_utc = "2026-12-15T18:00:00Z";
    bStart.genesis_hash.response_timestamp_utc = "2026-12-15T18:00:00Z";
    bStart.initial_supply.request_timestamp_utc = "2026-12-15T18:00:00Z";
    bStart.initial_supply.response_timestamp_utc = "2026-12-15T18:00:01Z";
    bStart.anchor_provenance.timestamp_utc = "2026-12-15T18:00:01Z";
    assert.equal(validateWithSyntheticGovernance(bStart).classification, "PARTIALLY VERIFIED");

    // 1 second before exclusive expiration -> PARTIALLY VERIFIED
    const bJustBeforeEnd = makeValidBundle();
    bJustBeforeEnd.final_supply.response_timestamp_utc = "2026-12-15T21:59:59Z";
    assert.equal(validateWithSyntheticGovernance(bJustBeforeEnd).classification, "PARTIALLY VERIFIED");

    // 1 second before start -> BLOCKED
    const bEarly = makeValidBundle();
    bEarly.initial_supply.request_timestamp_utc = "2026-12-15T17:59:59Z";
    const rEarly = validateWithSyntheticGovernance(bEarly);
    assert.equal(rEarly.classification, "BLOCKED");
    assert.ok(rEarly.failures.some((f) => f.code === "outside_execution_window"));

    // Exact expiration 22:00:00Z is exclusive -> BLOCKED
    const bExactEnd = makeValidBundle();
    bExactEnd.final_supply.response_timestamp_utc = "2026-12-15T22:00:00Z";
    const rExactEnd = validateWithSyntheticGovernance(bExactEnd);
    assert.equal(rExactEnd.classification, "BLOCKED");
    assert.ok(rExactEnd.failures.some((f) => f.code === "outside_execution_window"));

    // Page after expiration -> BLOCKED
    const bLatePage = makeValidBundle();
    bLatePage.pages[1].response_timestamp_utc = "2026-12-15T22:00:01Z";
    const rLatePage = validateWithSyntheticGovernance(bLatePage);
    assert.equal(rLatePage.classification, "BLOCKED");
    assert.ok(rLatePage.failures.some((f) => f.code === "outside_execution_window"));
  });

  test("73. Missing timestamps, request > response, or non-monotonic sequence -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.pages[0].request_timestamp_utc;
    const r1 = validateWithSyntheticGovernance(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_timestamp"));

    const bReversed = makeValidBundle();
    bReversed.pages[0].request_timestamp_utc = "2026-12-15T18:02:05Z";
    bReversed.pages[0].response_timestamp_utc = "2026-12-15T18:02:02Z";
    const r2 = validateWithSyntheticGovernance(bReversed);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "non_monotonic_timestamp"));

    const bOutOfOrder = makeValidBundle();
    bOutOfOrder.final_supply.request_timestamp_utc = "2026-12-15T18:02:01Z";
    bOutOfOrder.final_supply.response_timestamp_utc = "2026-12-15T18:02:03Z";
    const r3 = validateWithSyntheticGovernance(bOutOfOrder);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "non_monotonic_timestamp"));
  });
});

describe("EXT-01 Offline Validator — Finding 2: Endpoint Secret Ref & Safe Provider Identity", () => {
  test("74. Missing, wrong, or URL-leaking config.endpoint_secret_ref -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.config.endpoint_secret_ref;
    assert.ok(validateWithSyntheticGovernance(bMissing).failures.some((f) => f.code === "missing_endpoint_secret_ref"));

    const bAlchemy = makeValidBundle();
    bAlchemy.config.endpoint_secret_ref = "GY_REVALIDATION_RPC_URL";
    assert.ok(validateWithSyntheticGovernance(bAlchemy).failures.some((f) => f.code === "invalid_endpoint_secret_ref"));

    const bUrl = makeValidBundle();
    bUrl.config.endpoint_secret_ref = "https://mainnet.helius-rpc.com/?api-key=REDACTED";
    assert.ok(validateWithSyntheticGovernance(bUrl).failures.some((f) => f.code === "unsafe_endpoint_value"));
  });

  test("75. Missing, disallowed, or URL-leaking provider_identity -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.provider_identity;
    assert.ok(validateWithSyntheticGovernance(bMissing).failures.some((f) => f.code === "missing_provider_identity"));

    const bAlchemyHost = makeValidBundle();
    bAlchemyHost.provider_identity.endpoint_hostname = "solana-mainnet.g.alchemy.com";
    assert.ok(validateWithSyntheticGovernance(bAlchemyHost).failures.some((f) => f.code === "unapproved_provider_hostname"));

    const bUnconfirmedSubdomain = makeValidBundle();
    bUnconfirmedSubdomain.provider_identity.endpoint_hostname = "custom-tenant.helius-rpc.com";
    assert.ok(validateWithSyntheticGovernance(bUnconfirmedSubdomain).failures.some((f) => f.code === "unapproved_provider_hostname"));

    const bUrlHost = makeValidBundle();
    bUrlHost.provider_identity.endpoint_hostname = "https://mainnet.helius-rpc.com/?api-key=abc";
    assert.ok(validateWithSyntheticGovernance(bUrlHost).failures.some((f) => f.code === "unsafe_endpoint_value"));

    const bExtraKey = makeValidBundle();
    bExtraKey.provider_identity.raw_url = "https://mainnet.helius-rpc.com";
    assert.ok(validateWithSyntheticGovernance(bExtraKey).failures.some((f) => f.code === "unapproved_provider_identity_field"));
  });
});

describe("EXT-01 Offline Validator — Finding 3: Reject Disallowed & Conflicting Request Aliases", () => {
  test("76. Page request aliases (conflicting, null-fallback, or standalone) -> BLOCKED", () => {
    // Valid canonical + conflicting alias
    for (const [alias, badVal] of [
      ["programId", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"],
      ["with_context", false],
      ["min_context_slot", 479_000_000],
      ["pagination_key", "wrong_cursor"],
    ]) {
      const b = makeValidBundle();
      b.pages[0].request[alias] = badVal;
      const res = validateWithSyntheticGovernance(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for conflicting alias ${alias}`);
      assert.ok(res.failures.some((f) => f.code === "conflicting_request_alias"));
    }

    // Null canonical + valid alias (previously silently bypassed via ??)
    const bNullFallback = makeValidBundle();
    bNullFallback.pages[0].request.token_program = null;
    bNullFallback.pages[0].request.programId = EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID;
    const rNull = validateWithSyntheticGovernance(bNullFallback);
    assert.equal(rNull.classification, "BLOCKED");
    assert.ok(rNull.failures.some((f) => f.code === "conflicting_request_alias"));

    // Standalone legacy alias without canonical key
    const bStandalone = makeValidBundle();
    delete bStandalone.pages[0].request.withContext;
    bStandalone.pages[0].request.with_context = true;
    const rStand = validateWithSyntheticGovernance(bStandalone);
    assert.equal(rStand.classification, "BLOCKED");
    assert.ok(rStand.failures.some((f) => f.code === "non_canonical_request_alias"));
  });

  test("77. Final supply request min_context_slot alias (conflicting or standalone) -> BLOCKED", () => {
    const bConf = makeValidBundle();
    bConf.final_supply.request.min_context_slot = 123;
    const r1 = validateWithSyntheticGovernance(bConf);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "conflicting_request_alias"));

    const bStand = makeValidBundle();
    delete bStand.final_supply.request.minContextSlot;
    bStand.final_supply.request.min_context_slot = 480_000_000;
    const r2 = validateWithSyntheticGovernance(bStand);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "non_canonical_request_alias"));
  });
});

describe("EXT-01 Offline Validator — Finding 4: Explicit HTTP 200 Status Requirement", () => {
  test("78. Missing, null, string, or non-200 httpStatus on initial_supply, pages, or final_supply -> BLOCKED", () => {
    for (const badStatus of [undefined, null, "200", 201, 429, 500]) {
      const bInit = makeValidBundle();
      if (badStatus === undefined) delete bInit.initial_supply.httpStatus;
      else bInit.initial_supply.httpStatus = badStatus;
      assert.equal(validateWithSyntheticGovernance(bInit).classification, "BLOCKED", `initial_supply httpStatus=${String(badStatus)}`);

      const bPage = makeValidBundle();
      if (badStatus === undefined) delete bPage.pages[0].httpStatus;
      else bPage.pages[0].httpStatus = badStatus;
      assert.equal(validateWithSyntheticGovernance(bPage).classification, "BLOCKED", `page httpStatus=${String(badStatus)}`);

      const bFinal = makeValidBundle();
      if (badStatus === undefined) delete bFinal.final_supply.httpStatus;
      else bFinal.final_supply.httpStatus = badStatus;
      assert.equal(validateWithSyntheticGovernance(bFinal).classification, "BLOCKED", `final_supply httpStatus=${String(badStatus)}`);
    }
  });
});

describe("EXT-01 Offline Validator — Findings 5 & 6: Pinned base64 Encoding & Non-Executable Accounts", () => {
  test("79. Missing or non-base64 encoding in config or page.request -> BLOCKED", () => {
    for (const badEnc of [undefined, "jsonParsed", "base58", "base64+zstd"]) {
      const bCfg = makeValidBundle();
      if (badEnc === undefined) delete bCfg.config.encoding;
      else bCfg.config.encoding = badEnc;
      const r1 = validateWithSyntheticGovernance(bCfg);
      assert.equal(r1.classification, "BLOCKED");
      assert.ok(r1.failures.some((f) => f.code === "invalid_encoding"));

      const bPage = makeValidBundle();
      if (badEnc === undefined) delete bPage.pages[0].request.encoding;
      else bPage.pages[0].request.encoding = badEnc;
      const r2 = validateWithSyntheticGovernance(bPage);
      assert.equal(r2.classification, "BLOCKED");
      assert.ok(r2.failures.some((f) => f.code === "page_request_config_mismatch"));
    }
  });

  test("80. Non-base64 data tuple (base58 / base64+zstd) or malformed base64 -> BLOCKED", () => {
    const bZstd = makeValidBundle();
    bZstd.pages[0].result.value.accounts[0].account.data[1] = "base64+zstd";
    assert.equal(validateWithSyntheticGovernance(bZstd).classification, "BLOCKED");

    const bBadB64 = makeValidBundle();
    bBadB64.pages[0].result.value.accounts[0].account.data[0] = "!!!not-base64!!!";
    const rBad = validateWithSyntheticGovernance(bBadB64);
    assert.equal(rBad.classification, "BLOCKED");
    assert.ok(rBad.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("invalid_base64_encoding")));
  });

  test("81. account.executable === true, missing, null, or non-boolean -> BLOCKED", () => {
    for (const badExec of [true, undefined, null, "false", 0]) {
      const b = makeValidBundle();
      const acct = b.pages[0].result.value.accounts[0].account;
      if (badExec === undefined) delete acct.executable;
      else acct.executable = badExec;
      const res = validateWithSyntheticGovernance(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for executable=${String(badExec)}`);
      assert.ok(res.failures.some((f) => f.code === "invalid_account_record"));
    }
  });
});

describe("EXT-01 Offline Validator — Finding 7: Supply Decimals Reconciliation", () => {
  test("82. Mismatched, negative, non-integer, or >255 supply decimals -> BLOCKED", () => {
    const bMismatch = makeValidBundle();
    bMismatch.final_supply.result.value.decimals = 6;
    const r1 = validateWithSyntheticGovernance(bMismatch);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "supply_decimals_mismatch"));

    for (const badDec of [-1, 9.5, 256, "9", null]) {
      const bBad = makeValidBundle();
      bBad.initial_supply.result.value.decimals = badDec;
      const rBad = validateWithSyntheticGovernance(bBad);
      assert.equal(rBad.classification, "BLOCKED", `Expected BLOCKED for decimals=${String(badDec)}`);
      assert.ok(rBad.failures.some((f) => f.code === "initial_supply_failed"));
    }
  });
});

describe("EXT-01 Offline Validator — Finding 11: Real Calendar UTC Timestamp Validation", () => {
  test("83. parseStrictUtcTimestampMs rejects impossible calendar dates and non-UTC formats, accepts leap-year Feb 29", () => {
    for (const badTs of [
      "2026-02-29T08:00:00Z", // 2026 is not a leap year
      "2026-04-31T08:00:00Z", // April has 30 days
      "2026-13-01T08:00:00Z", // Month 13
      "2026-00-10T08:00:00Z", // Month 0
      "2026-12-14T24:00:00Z", // Hour 24
      "2026-12-14T08:60:00Z", // Minute 60
      "2026-12-14T08:00:60Z", // Second 60
      "2026-12-14T08:00:00+00:00", // Non-Z offset
      "2026-12-14T08:00:00", // Missing Z
      "2026-12-14T08:00:00.Z", // Malformed fractional seconds
    ]) {
      assert.equal(parseStrictUtcTimestampMs(badTs), null, `Expected null for invalid timestamp ${badTs}`);
    }

    assert.equal(parseStrictUtcTimestampMs("2024-02-29T08:00:00Z"), Date.UTC(2024, 1, 29, 8, 0, 0, 0));
    assert.equal(parseStrictUtcTimestampMs("2028-02-29T08:00:00.25Z"), Date.UTC(2028, 1, 29, 8, 0, 0, 250));
    assert.equal(parseStrictUtcTimestampMs("2026-12-15T18:00:00Z"), EXT01_CONSTANTS.WINDOW_START_MS);
  });

  test("84. Bundle with impossible calendar timestamp (2026-02-29T08:01:00Z) -> BLOCKED", () => {
    const b = makeValidBundle();
    b.anchor_provenance.timestamp_utc = "2026-02-29T08:01:00Z";
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_anchor_provenance"));
  });
});

describe("EXT-01 Offline Validator — Finding 10: Evidence-to-Bundle Cryptographic Binding", () => {
  function buildBoundEvidenceFixture() {
    const dir = mkdtempSync(join(tmpdir(), "ext01-bound-"));
    mkdirSync(join(dir, "raw"), { recursive: true });
    mkdirSync(join(dir, "logs"), { recursive: true });
    mkdirSync(join(dir, "reports"), { recursive: true });
    mkdirSync(join(dir, "hashes"), { recursive: true });

    const b = makeValidBundle();
    b.evidence_binding = {
      sha256sums_file: "hashes/SHA256SUMS",
      bundle_file: "reports/bundle.json",
      genesis_file: "raw/00_genesis_hash.json",
      initial_supply_file: "raw/01_initial_supply.json",
      page_files: ["raw/page_1.json", "raw/page_2.json"],
      final_supply_file: "raw/99_final_supply.json",
      request_capture_mode: "OPERATOR_RECORDED_ONLY",
    };

    const files = {
      "raw/00_genesis_hash.json": JSON.stringify({ jsonrpc: "2.0", id: 1, result: b.genesis_hash.result }),
      "raw/01_initial_supply.json": JSON.stringify({ jsonrpc: "2.0", id: 2, result: b.initial_supply.result }),
      "raw/page_1.json": JSON.stringify({ jsonrpc: "2.0", id: 3, result: b.pages[0].result }),
      "raw/page_2.json": JSON.stringify({ jsonrpc: "2.0", id: 4, result: b.pages[1].result }),
      "raw/99_final_supply.json": JSON.stringify({ jsonrpc: "2.0", id: 5, result: b.final_supply.result }),
      "reports/bundle.json": JSON.stringify(b, null, 2),
    };

    const sumLines = [];
    for (const rel of Object.keys(files).sort()) {
      const full = join(dir, rel);
      writeFileSync(full, files[rel], "utf8");
      const digest = createHash("sha256").update(Buffer.from(files[rel], "utf8")).digest("hex");
      sumLines.push(`${digest}  ${rel}`);
    }
    writeFileSync(join(dir, "hashes/SHA256SUMS"), `${sumLines.join("\n")}\n`, "utf8");
    return { dir, bundle: b };
  }

  test("85. Standalone validation without --evidence-dir explicitly reports UNBOUND_STRUCTURAL_ONLY", () => {
    const res = validateWithSyntheticGovernance(makeValidBundle());
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.evidence_binding_status, "UNBOUND_STRUCTURAL_ONLY");
    assert.equal("evidence_authenticity_verified" in res, false);
    assert.equal(res.evidence_file_integrity_verified, false);
    assert.equal(res.evidence_guarantees.provider_source_authenticity, "UNVERIFIED");
    assert.equal(res.evidence_guarantees.actual_rpc_request_authenticity, "UNVERIFIED");
  });

  test("86. Valid bound evidence directory -> PARTIALLY VERIFIED with VERIFIED_RESPONSE_FILES_ONLY_REQUESTS_OPERATOR_RECORDED", () => {
    const { dir, bundle } = buildBoundEvidenceFixture();
    try {
      const res = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(res.classification, "PARTIALLY VERIFIED");
      assert.equal(res.evidence_binding_status, "VERIFIED_RESPONSE_FILES_ONLY_REQUESTS_OPERATOR_RECORDED");
      assert.equal("evidence_authenticity_verified" in res, false);
      assert.equal(res.evidence_file_integrity_verified, true);
      assert.equal(res.evidence_guarantees.file_integrity_against_supplied_manifest, "VERIFIED");
      assert.equal(res.evidence_guarantees.bundle_raw_response_consistency, "VERIFIED");
      assert.equal(res.evidence_guarantees.request_artifact_binding, "OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED");
      assert.equal(res.evidence_guarantees.provider_source_authenticity, "UNVERIFIED");
      assert.equal(res.evidence_guarantees.actual_rpc_request_authenticity, "UNVERIFIED");
      assert.equal(res.verified_evidence_file_count, 6);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("87. Tampered raw file (SHA-256 mismatch) -> BLOCKED (sha256_mismatch)", () => {
    const { dir, bundle } = buildBoundEvidenceFixture();
    try {
      writeFileSync(join(dir, "raw/page_1.json"), JSON.stringify({ result: { tampered: true } }), "utf8");
      const res = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(res.classification, "BLOCKED");
      assert.equal("evidence_authenticity_verified" in res, false);
    assert.equal(res.evidence_file_integrity_verified, false);
    assert.equal(res.evidence_guarantees.provider_source_authenticity, "UNVERIFIED");
    assert.equal(res.evidence_guarantees.actual_rpc_request_authenticity, "UNVERIFIED");
      assert.ok(res.failures.some((f) => f.code === "sha256_mismatch"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("88. Raw file payload mismatching bundle.json (even with updated SHA256SUMS) -> BLOCKED (evidence_payload_mismatch)", () => {
    const { dir, bundle } = buildBoundEvidenceFixture();
    try {
      const altered = JSON.stringify({ jsonrpc: "2.0", id: 2, result: { context: { slot: 480_000_000 }, value: { amount: "9999", decimals: 9 } } });
      writeFileSync(join(dir, "raw/01_initial_supply.json"), altered, "utf8");
      // Recompute SHA256SUMS so hash passes, proving payload binding catches the mismatch
      const newDigest = createHash("sha256").update(Buffer.from(altered, "utf8")).digest("hex");
      const sumsPath = join(dir, "hashes/SHA256SUMS");
      const updatedSums = readFileSyncCompat(sumsPath, "utf8").replace(/^[0-9a-f]{64}  raw\/01_initial_supply\.json$/m, `${newDigest}  raw/01_initial_supply.json`);
      writeFileSync(sumsPath, updatedSums, "utf8");

      const res = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(res.classification, "BLOCKED");
      assert.ok(res.failures.some((f) => f.code === "evidence_payload_mismatch"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("89. Missing raw file or missing SHA256SUMS entry -> BLOCKED", () => {
    const { dir, bundle } = buildBoundEvidenceFixture();
    try {
      rmSync(join(dir, "raw/99_final_supply.json"));
      const res = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(res.classification, "BLOCKED");
      assert.ok(res.failures.some((f) => f.code === "missing_evidence_file"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("90. Missing SHA256SUMS entry, path traversal, or self-hashed SHA256SUMS -> BLOCKED", () => {
    const { dir, bundle } = buildBoundEvidenceFixture();
    try {
      // Remove raw/page_2.json from SHA256SUMS while keeping the file on disk
      const sumsPath = join(dir, "hashes/SHA256SUMS");
      const orig = readFileSyncCompat(sumsPath, "utf8");
      writeFileSync(sumsPath, orig.replace(/^.*raw\/page_2\.json\n/m, ""), "utf8");
      const r1 = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(r1.classification, "BLOCKED");
      assert.ok(r1.failures.some((f) => f.code === "missing_sha256_entry"));

      // Self-hashed SHA256SUMS -> BLOCKED
      const selfLine = `${"0".repeat(64)}  hashes/SHA256SUMS\n`;
      writeFileSync(sumsPath, orig + selfLine, "utf8");
      const r2 = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(r2.classification, "BLOCKED");
      assert.ok(r2.failures.some((f) => f.code === "invalid_sha256sums"));

      // Path traversal in evidence_binding -> BLOCKED
      writeFileSync(sumsPath, orig, "utf8");
      const bTrav = structuredClone(bundle);
      bTrav.evidence_binding.genesis_file = "../outside.json";
      const r3 = validateWithSyntheticGovernance(bTrav, { evidenceDir: dir });
      assert.equal(r3.classification, "BLOCKED");
      assert.ok(r3.failures.some((f) => f.code === "missing_evidence_file"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("91. Object genesis_hash with non-200 httpStatus and anchor_provenance outside initial_supply interval -> BLOCKED", () => {
    const bGen = makeValidBundle();
    bGen.genesis_hash.httpStatus = 500;
    const rGen = validateWithSyntheticGovernance(bGen);
    assert.equal(rGen.classification, "BLOCKED");
    assert.ok(rGen.failures.some((f) => f.code === "genesis_http_error"));

    const bAnchorTs = makeValidBundle();
    bAnchorTs.anchor_provenance.timestamp_utc = "2026-12-15T18:05:00Z";
    const rAnchor = validateWithSyntheticGovernance(bAnchorTs);
    assert.equal(rAnchor.classification, "BLOCKED");
    assert.ok(rAnchor.failures.some((f) => f.code === "invalid_anchor_provenance"));
  });
});

describe("EXT-01 Offline Validator — PR #43 Finding 1: Evidence Integrity vs Authenticity & Exact Input Bundle Binding", () => {
  function buildFullBoundFixture({ includeRequestFiles = true } = {}) {
    const dir = mkdtempSync(join(tmpdir(), "ext01-f1-f6-"));
    mkdirSync(join(dir, "raw"), { recursive: true });
    mkdirSync(join(dir, "logs"), { recursive: true });
    mkdirSync(join(dir, "reports"), { recursive: true });
    mkdirSync(join(dir, "hashes"), { recursive: true });

    const b = makeValidBundle();
    b.evidence_binding = {
      sha256sums_file: "hashes/SHA256SUMS",
      bundle_file: "reports/bundle.json",
      genesis_file: "raw/00_genesis_hash.json",
      initial_supply_file: "raw/01_initial_supply.json",
      page_files: ["raw/page_1.json", "raw/page_2.json"],
      final_supply_file: "raw/99_final_supply.json",
      request_capture_mode: includeRequestFiles ? "CAPTURED_SANITIZED_ARTIFACTS" : "OPERATOR_RECORDED_ONLY",
    };

    const files = {
      "raw/00_genesis_hash.json": JSON.stringify({ jsonrpc: "2.0", id: 1, result: b.genesis_hash.result }),
      "raw/01_initial_supply.json": JSON.stringify({ jsonrpc: "2.0", id: 2, result: b.initial_supply.result }),
      "raw/page_1.json": JSON.stringify({ jsonrpc: "2.0", id: 3, result: b.pages[0].result }),
      "raw/page_2.json": JSON.stringify({ jsonrpc: "2.0", id: 4, result: b.pages[1].result }),
      "raw/99_final_supply.json": JSON.stringify({ jsonrpc: "2.0", id: 5, result: b.final_supply.result }),
    };

    if (includeRequestFiles) {
      b.evidence_binding.request_files = {
        genesis_file: "raw/00_genesis_hash.request.json",
        initial_supply_file: "raw/01_initial_supply.request.json",
        page_files: ["raw/page_1.request.json", "raw/page_2.request.json"],
        final_supply_file: "raw/99_final_supply.request.json",
      };
      files["raw/00_genesis_hash.request.json"] = JSON.stringify({
        operation_id: "op_00_genesis",
        operation_sequence: 1,
        request_timestamp_utc: b.genesis_hash.request_timestamp_utc,
        method: EXT01_CONSTANTS.GENESIS_METHOD,
      });
      files["raw/01_initial_supply.request.json"] = JSON.stringify({
        operation_id: "op_01_initial_supply",
        operation_sequence: 2,
        request_timestamp_utc: b.initial_supply.request_timestamp_utc,
        method: EXT01_CONSTANTS.SUPPLY_METHOD,
        commitment: b.initial_supply.request.commitment,
        lp_mint: b.initial_supply.request.lp_mint,
      });
      files["raw/page_1.request.json"] = JSON.stringify({
        operation_id: "op_02_page_1",
        operation_sequence: 3,
        request_timestamp_utc: b.pages[0].request_timestamp_utc,
        method: EXT01_CONSTANTS.METHOD,
        commitment: b.pages[0].request.commitment,
        encoding: b.pages[0].request.encoding,
        token_program: b.pages[0].request.token_program,
        lp_mint: b.pages[0].request.lp_mint,
        filters: b.pages[0].request.filters,
        limit: b.pages[0].request.limit,
        withContext: b.pages[0].request.withContext,
        minContextSlot: b.pages[0].request.minContextSlot,
        paginationKey: b.pages[0].request.paginationKey,
      });
      files["raw/page_2.request.json"] = JSON.stringify({
        operation_id: "op_03_page_2",
        operation_sequence: 4,
        request_timestamp_utc: b.pages[1].request_timestamp_utc,
        method: EXT01_CONSTANTS.METHOD,
        commitment: b.pages[1].request.commitment,
        encoding: b.pages[1].request.encoding,
        token_program: b.pages[1].request.token_program,
        lp_mint: b.pages[1].request.lp_mint,
        filters: b.pages[1].request.filters,
        limit: b.pages[1].request.limit,
        withContext: b.pages[1].request.withContext,
        minContextSlot: b.pages[1].request.minContextSlot,
        paginationKey: b.pages[1].request.paginationKey,
      });
      files["raw/99_final_supply.request.json"] = JSON.stringify({
        operation_id: "op_04_final_supply",
        operation_sequence: 5,
        request_timestamp_utc: b.final_supply.request_timestamp_utc,
        method: EXT01_CONSTANTS.SUPPLY_METHOD,
        commitment: b.final_supply.request.commitment,
        lp_mint: b.final_supply.request.lp_mint,
        minContextSlot: b.final_supply.request.minContextSlot,
      });
    }

    files["reports/bundle.json"] = JSON.stringify(b, null, 2);

    const writeSums = (fileMap) => {
      const sumLines = [];
      for (const rel of Object.keys(fileMap).sort()) {
        const full = join(dir, rel);
        writeFileSync(full, fileMap[rel], "utf8");
        const digest = createHash("sha256").update(Buffer.from(fileMap[rel], "utf8")).digest("hex");
        sumLines.push(`${digest}  ${rel}`);
      }
      writeFileSync(join(dir, "hashes/SHA256SUMS"), `${sumLines.join("\n")}\n`, "utf8");
    };
    writeSums(files);
    return { dir, bundle: b, files, writeSums, bundlePath: join(dir, "reports/bundle.json") };
  }

  test("92. Bound evidence with exact --input bundle reports integrity only; provider/request authenticity remain UNVERIFIED", () => {
    const { dir, bundle, bundlePath } = buildFullBoundFixture({ includeRequestFiles: true });
    try {
      const rawBytes = readFileSyncCompat(bundlePath);
      const res = validateWithSyntheticGovernance(bundle, {
        evidenceDir: dir,
        inputPath: bundlePath,
        inputRawBytes: rawBytes,
      });
      assert.equal(res.classification, "PARTIALLY VERIFIED");
      assert.equal("evidence_authenticity_verified" in res, false);
      assert.equal(res.evidence_file_integrity_verified, true);
      assert.equal(res.evidence_binding_status, "VERIFIED_AGAINST_SUPPLIED_MANIFEST");
      assert.equal(res.evidence_guarantees.file_integrity_against_supplied_manifest, "VERIFIED");
      assert.equal(res.evidence_guarantees.bundle_raw_response_consistency, "VERIFIED");
      assert.equal(res.evidence_guarantees.request_artifact_binding, "VERIFIED_AGAINST_CAPTURED_REQUEST_ARTIFACTS");
      assert.equal(res.evidence_guarantees.provider_source_authenticity, "UNVERIFIED");
      assert.equal(res.evidence_guarantees.actual_rpc_request_authenticity, "UNVERIFIED");
      assert.equal(res.evidence_guarantees.operator_recorded_metadata, "OPERATOR_RECORDED_NOT_INDEPENDENTLY_AUTHENTICATED");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("93. Missing bundle entry in SHA256SUMS or missing bundle_file binding -> BLOCKED", () => {
    const { dir, bundle, bundlePath } = buildFullBoundFixture({ includeRequestFiles: false });
    try {
      // Remove reports/bundle.json from SHA256SUMS
      const sumsPath = join(dir, "hashes/SHA256SUMS");
      const orig = readFileSyncCompat(sumsPath, "utf8");
      writeFileSync(sumsPath, orig.replace(/^.*reports\/bundle\.json\n/m, ""), "utf8");
      const r1 = validateWithSyntheticGovernance(bundle, { evidenceDir: dir, inputPath: bundlePath });
      assert.equal(r1.classification, "BLOCKED");
      assert.ok(r1.failures.some((f) => f.code === "missing_bundle_sha256_entry"));

      // Missing bundle_file in evidence_binding
      writeFileSync(sumsPath, orig, "utf8");
      const bNoField = structuredClone(bundle);
      delete bNoField.evidence_binding.bundle_file;
      const r2 = validateWithSyntheticGovernance(bNoField, { evidenceDir: dir });
      assert.equal(r2.classification, "BLOCKED");
      assert.ok(r2.failures.some((f) => f.code === "missing_bundle_file_binding"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("94. Altered bundle content or incorrect bundle digest -> BLOCKED", () => {
    const { dir, bundle, bundlePath } = buildFullBoundFixture({ includeRequestFiles: false });
    try {
      // Altered parsed bundle object vs SHA256SUMS-verified disk file
      const bAltered = structuredClone(bundle);
      bAltered.pages[0].result.context.slot += 1;
      const r1 = validateWithSyntheticGovernance(bAltered, { evidenceDir: dir, inputPath: bundlePath });
      assert.equal(r1.classification, "BLOCKED");
      assert.ok(r1.failures.some((f) => f.code === "input_bundle_content_mismatch"));

      // Tampered disk bundle file (digest mismatch)
      writeFileSync(bundlePath, JSON.stringify({ tampered: true }), "utf8");
      const r2 = validateWithSyntheticGovernance(bundle, { evidenceDir: dir, inputPath: bundlePath });
      assert.equal(r2.classification, "BLOCKED");
      assert.ok(r2.failures.some((f) => f.code === "sha256_mismatch"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("95. Symlink escape, duplicate SHA256SUMS entries, non-canonical path, or --input path mismatch -> BLOCKED", () => {
    const { dir, bundle, bundlePath } = buildFullBoundFixture({ includeRequestFiles: false });
    const outsideDir = mkdtempSync(join(tmpdir(), "ext01-outside-"));
    try {
      // Symlinked --input path pointing to real bundle
      const symBundle = join(dir, "reports/symlink_bundle.json");
      symlinkSync(bundlePath, symBundle);
      const rSym = validateWithSyntheticGovernance(bundle, { evidenceDir: dir, inputPath: symBundle });
      assert.equal(rSym.classification, "BLOCKED");
      assert.ok(rSym.failures.some((f) => f.code === "unsafe_input_bundle_path"));

      // Symlink escape to outside directory
      const outsideFile = join(outsideDir, "evil.json");
      writeFileSync(outsideFile, JSON.stringify({ jsonrpc: "2.0", result: bundle.genesis_hash.result }), "utf8");
      const symEsc = join(dir, "raw/escaped.json");
      symlinkSync(outsideFile, symEsc);
      const bEsc = structuredClone(bundle);
      bEsc.evidence_binding.genesis_file = "raw/escaped.json";
      const rEsc = validateWithSyntheticGovernance(bEsc, { evidenceDir: dir });
      assert.equal(rEsc.classification, "BLOCKED");
      assert.ok(rEsc.failures.some((f) => f.code === "missing_evidence_file"));

      // Duplicate SHA256SUMS entry & non-canonical "./" path
      const sumsPath = join(dir, "hashes/SHA256SUMS");
      const orig = readFileSyncCompat(sumsPath, "utf8");
      const firstLine = orig.split("\n")[0];
      writeFileSync(sumsPath, orig + firstLine + "\n", "utf8");
      const rDup = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(rDup.classification, "BLOCKED");
      assert.ok(rDup.failures.some((f) => f.code === "invalid_sha256sums"));

      writeFileSync(sumsPath, orig.replace("  reports/bundle.json", "  ./reports/bundle.json"), "utf8");
      const rNonCanon = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(rNonCanon.classification, "BLOCKED");
      assert.ok(rNonCanon.failures.some((f) => f.code === "invalid_sha256sums"));

      // --input path pointing to a different file inside evidenceDir than bundle_file
      writeFileSync(sumsPath, orig, "utf8");
      const rMismatch = validateWithSyntheticGovernance(bundle, {
        evidenceDir: dir,
        inputPath: join(dir, "raw/00_genesis_hash.json"),
      });
      assert.equal(rMismatch.classification, "BLOCKED");
      assert.ok(rMismatch.failures.some((f) => f.code === "input_bundle_path_mismatch"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(outsideDir, { recursive: true, force: true });
    }
  });
});

describe("EXT-01 Offline Validator — PR #43 Finding 2: Structured Genesis Operation Validation", () => {
  test("96. Legacy plain-string genesis_hash bypass is rejected -> BLOCKED", () => {
    const b = makeValidBundle();
    b.genesis_hash = EXT01_CONSTANTS.MAINNET_GENESIS_HASH;
    const res = validateWithSyntheticGovernance(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_genesis_operation"));
  });

  test("97. Genesis missing httpStatus, string '200', or non-200 status -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.genesis_hash.httpStatus;
    assert.ok(validateWithSyntheticGovernance(bMissing).failures.some((f) => f.code === "genesis_missing_or_invalid_http_status"));

    const bStr = makeValidBundle();
    bStr.genesis_hash.httpStatus = "200";
    assert.ok(validateWithSyntheticGovernance(bStr).failures.some((f) => f.code === "genesis_missing_or_invalid_http_status"));

    const b429 = makeValidBundle();
    b429.genesis_hash.httpStatus = 429;
    assert.ok(validateWithSyntheticGovernance(b429).failures.some((f) => f.code === "genesis_http_error"));
  });

  test("98. Genesis missing, malformed, impossible-calendar, out-of-window, or non-monotonic timestamps -> BLOCKED", () => {
    const bNoReq = makeValidBundle();
    delete bNoReq.genesis_hash.request_timestamp_utc;
    assert.ok(validateWithSyntheticGovernance(bNoReq).failures.some((f) => f.code === "invalid_timestamp"));

    const bNoResp = makeValidBundle();
    delete bNoResp.genesis_hash.response_timestamp_utc;
    assert.ok(validateWithSyntheticGovernance(bNoResp).failures.some((f) => f.code === "invalid_timestamp"));

    const bMalformed = makeValidBundle();
    bMalformed.genesis_hash.request_timestamp_utc = "2026-12-14 08:00:10";
    assert.ok(validateWithSyntheticGovernance(bMalformed).failures.some((f) => f.code === "invalid_timestamp"));

    const bImpossible = makeValidBundle();
    bImpossible.genesis_hash.request_timestamp_utc = "2026-02-29T08:00:10Z";
    assert.ok(validateWithSyntheticGovernance(bImpossible).failures.some((f) => f.code === "invalid_timestamp"));

    const bReqAfterResp = makeValidBundle();
    bReqAfterResp.genesis_hash.request_timestamp_utc = "2026-12-15T18:00:15Z";
    bReqAfterResp.genesis_hash.response_timestamp_utc = "2026-12-15T18:00:12Z";
    assert.ok(validateWithSyntheticGovernance(bReqAfterResp).failures.some((f) => f.code === "non_monotonic_timestamp"));

    const bBeforeWindow = makeValidBundle();
    bBeforeWindow.genesis_hash.request_timestamp_utc = "2026-12-15T17:59:59Z";
    assert.ok(validateWithSyntheticGovernance(bBeforeWindow).failures.some((f) => f.code === "outside_execution_window"));

    const bAtExpiry = makeValidBundle();
    bAtExpiry.genesis_hash.response_timestamp_utc = "2026-12-15T22:00:00Z";
    assert.ok(validateWithSyntheticGovernance(bAtExpiry).failures.some((f) => f.code === "outside_execution_window"));

    // Genesis occurring after initial_supply -> BLOCKED
    const bAfterInit = makeValidBundle();
    bAfterInit.genesis_hash.request_timestamp_utc = "2026-12-15T18:01:05Z";
    bAfterInit.genesis_hash.response_timestamp_utc = "2026-12-15T18:01:06Z";
    assert.ok(validateWithSyntheticGovernance(bAfterInit).failures.some((f) => f.code === "non_monotonic_timestamp"));
  });

  test("99. Genesis missing or wrong request metadata -> BLOCKED; valid structured genesis -> PARTIALLY VERIFIED", () => {
    const bNoMeta = makeValidBundle();
    delete bNoMeta.genesis_hash.request;
    assert.ok(validateWithSyntheticGovernance(bNoMeta).failures.some((f) => f.code === "missing_genesis_request_metadata"));

    const bWrongMethod = makeValidBundle();
    bWrongMethod.genesis_hash.request.method = "getVersion";
    assert.ok(validateWithSyntheticGovernance(bWrongMethod).failures.some((f) => f.code === "genesis_request_config_mismatch"));

    const bValid = makeValidBundle();
    assert.equal(validateWithSyntheticGovernance(bValid).classification, "PARTIALLY VERIFIED");
  });
});

describe("EXT-01 Offline Validator — PR #43 Finding 3 & Finding 5: Unapproved Governance Defaults Fail Closed", () => {
  test("100. Default operational mode enforces canonical Amendment 01 approvals (1000/20 + mainnet.helius-rpc.com) and fails closed when policies are null", () => {
    const b = makeValidBundle();
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.valid, true);
    assert.equal(res.governance_approval_status.pagination_limits, "OWNER_APPROVED_VIA_AMENDMENT_01");
    assert.equal(res.governance_approval_status.provider_hostname, "OWNER_APPROVED_VIA_AMENDMENT_01");

    // Explicit null policies fail closed for both governance gates
    const resUnapproved = validateExt01Bundle(b, { approvedPaginationLimits: null, approvedProviderHostname: null });
    assert.equal(resUnapproved.classification, "BLOCKED");
    assert.ok(resUnapproved.failures.some((f) => f.code === "pagination_limits_unapproved"));
    assert.ok(resUnapproved.failures.some((f) => f.code === "provider_hostname_approval_missing"));
  });

  test("101. CLI execution returns PARTIALLY VERIFIED (exit code 0) with valid Amendment 01 refs and BLOCKED (exit code 1) when hostname mismatches", () => {
    const dir = mkdtempSync(join(tmpdir(), "ext01-cli-"));
    try {
      const b = makeValidBundle();
      const bPath = join(dir, "bundle.json");
      writeFileSync(bPath, JSON.stringify(b), "utf8");
      const stdoutOk = execFileSync(process.execPath, ["scripts/d1/ext01_offline_validator.mjs", "--input", bPath], {
        encoding: "utf8",
      });
      const parsedOk = JSON.parse(stdoutOk);
      assert.equal(parsedOk.classification, "PARTIALLY VERIFIED");
      assert.equal(parsedOk.governance_approval_status.pagination_limits, "OWNER_APPROVED_VIA_AMENDMENT_01");
      assert.equal(parsedOk.governance_approval_status.provider_hostname, "OWNER_APPROVED_VIA_AMENDMENT_01");

      // Mismatched hostname fails closed in CLI mode (exit code 1)
      b.provider_identity.endpoint_hostname = "other.helius-rpc.com";
      writeFileSync(bPath, JSON.stringify(b), "utf8");
      let exitCode = 0;
      let stdoutBad = "";
      try {
        stdoutBad = execFileSync(process.execPath, ["scripts/d1/ext01_offline_validator.mjs", "--input", bPath], {
          encoding: "utf8",
        });
      } catch (err) {
        exitCode = err.status;
        stdoutBad = err.stdout || "";
      }
      assert.equal(exitCode, 1);
      const parsedBad = JSON.parse(stdoutBad);
      assert.equal(parsedBad.classification, "BLOCKED");
      assert.ok(parsedBad.failures.some((f) => f.code === "unapproved_provider_hostname"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("102. Pagination limits approval ref missing, wrong, modified, or out-of-range -> BLOCKED", () => {
    const bMissingRef = makeValidBundle();
    delete bMissingRef.config.pagination_limits_approval_ref;
    assert.ok(validateWithSyntheticGovernance(bMissingRef).failures.some((f) => f.code === "missing_pagination_limits_approval_ref"));

    const bWrongRef = makeValidBundle();
    bWrongRef.config.pagination_limits_approval_ref = "WRONG-REF";
    assert.ok(validateWithSyntheticGovernance(bWrongRef).failures.some((f) => f.code === "invalid_pagination_limits_approval_ref"));

    for (const badLimit of [0, -1, 1.5, "1000", 500, 1500]) {
      const bBad = makeValidBundle();
      bBad.config.limit = badLimit;
      const r = validateWithSyntheticGovernance(bBad);
      assert.equal(r.classification, "BLOCKED", `Expected BLOCKED for limit=${String(badLimit)}`);
    }

    for (const badMax of [0, -5, 2.5, "20", 10, 25]) {
      const bBad = makeValidBundle();
      bBad.config.max_pages = badMax;
      const r = validateWithSyntheticGovernance(bBad);
      assert.equal(r.classification, "BLOCKED", `Expected BLOCKED for max_pages=${String(badMax)}`);
    }
  });

  test("103. Provider hostname approval ref missing/wrong, URL/port/path/credentials, and cluster-match with provider-mismatch -> BLOCKED", () => {
    const bMissingRef = makeValidBundle();
    delete bMissingRef.provider_identity.hostname_approval_ref;
    assert.ok(validateWithSyntheticGovernance(bMissingRef).failures.some((f) => f.code === "missing_provider_hostname_approval_ref"));

    const bWrongRef = makeValidBundle();
    bWrongRef.provider_identity.hostname_approval_ref = "WRONG-HOST-REF";
    assert.ok(validateWithSyntheticGovernance(bWrongRef).failures.some((f) => f.code === "invalid_provider_hostname_approval_ref"));

    for (const badHost of [
      "https://mainnet.helius-rpc.com",
      "mainnet.helius-rpc.com:443",
      "mainnet.helius-rpc.com/v0",
      "mainnet.helius-rpc.com?api-key=secret",
      "user@mainnet.helius-rpc.com",
      "MAINNET.HELIUS-RPC.COM",
    ]) {
      const bBad = makeValidBundle();
      bBad.provider_identity.endpoint_hostname = badHost;
      const r = validateWithSyntheticGovernance(bBad);
      assert.equal(r.classification, "BLOCKED", `Expected BLOCKED for hostname=${badHost}`);
      assert.ok(r.failures.some((f) => f.code === "unsafe_endpoint_value"));
    }

    // Valid Mainnet-Beta genesis hash (cluster match) with unapproved provider hostname -> still BLOCKED
    const bClusterMatchHostMismatch = makeValidBundle();
    bClusterMatchHostMismatch.provider_identity.endpoint_hostname = "alt.helius-rpc.com";
    const rMismatch = validateWithSyntheticGovernance(bClusterMatchHostMismatch);
    assert.equal(rMismatch.classification, "BLOCKED");
    assert.ok(rMismatch.failures.some((f) => f.code === "unapproved_provider_hostname"));
    assert.equal(rMismatch.failures.some((f) => f.code === "cluster_mismatch"), false);
  });
});

describe("EXT-01 Offline Validator — PR #43 Finding 6: Sanitized Request Artifact Binding", () => {
  function buildReqArtifactFixture() {
    const dir = mkdtempSync(join(tmpdir(), "ext01-f6-"));
    mkdirSync(join(dir, "raw"), { recursive: true });
    mkdirSync(join(dir, "reports"), { recursive: true });
    mkdirSync(join(dir, "hashes"), { recursive: true });

    const b = makeValidBundle();
    b.evidence_binding = {
      sha256sums_file: "hashes/SHA256SUMS",
      bundle_file: "reports/bundle.json",
      genesis_file: "raw/00_genesis_hash.json",
      initial_supply_file: "raw/01_initial_supply.json",
      page_files: ["raw/page_1.json", "raw/page_2.json"],
      final_supply_file: "raw/99_final_supply.json",
      request_capture_mode: "CAPTURED_SANITIZED_ARTIFACTS",
      request_files: {
        genesis_file: "raw/00_genesis_hash.request.json",
        initial_supply_file: "raw/01_initial_supply.request.json",
        page_files: ["raw/page_1.request.json", "raw/page_2.request.json"],
        final_supply_file: "raw/99_final_supply.request.json",
      },
    };

    const files = {
      "raw/00_genesis_hash.json": JSON.stringify({ jsonrpc: "2.0", id: 1, result: b.genesis_hash.result }),
      "raw/01_initial_supply.json": JSON.stringify({ jsonrpc: "2.0", id: 2, result: b.initial_supply.result }),
      "raw/page_1.json": JSON.stringify({ jsonrpc: "2.0", id: 3, result: b.pages[0].result }),
      "raw/page_2.json": JSON.stringify({ jsonrpc: "2.0", id: 4, result: b.pages[1].result }),
      "raw/99_final_supply.json": JSON.stringify({ jsonrpc: "2.0", id: 5, result: b.final_supply.result }),
      "raw/00_genesis_hash.request.json": JSON.stringify({
        operation_id: "op_00_genesis",
        operation_sequence: 1,
        request_timestamp_utc: b.genesis_hash.request_timestamp_utc,
        method: EXT01_CONSTANTS.GENESIS_METHOD,
      }),
      "raw/01_initial_supply.request.json": JSON.stringify({
        operation_id: "op_01_initial_supply",
        operation_sequence: 2,
        request_timestamp_utc: b.initial_supply.request_timestamp_utc,
        method: EXT01_CONSTANTS.SUPPLY_METHOD,
        commitment: b.initial_supply.request.commitment,
        lp_mint: b.initial_supply.request.lp_mint,
      }),
      "raw/page_1.request.json": JSON.stringify({
        operation_id: "op_02_page_1",
        operation_sequence: 3,
        request_timestamp_utc: b.pages[0].request_timestamp_utc,
        method: EXT01_CONSTANTS.METHOD,
        commitment: b.pages[0].request.commitment,
        encoding: b.pages[0].request.encoding,
        token_program: b.pages[0].request.token_program,
        lp_mint: b.pages[0].request.lp_mint,
        filters: b.pages[0].request.filters,
        limit: b.pages[0].request.limit,
        withContext: b.pages[0].request.withContext,
        minContextSlot: b.pages[0].request.minContextSlot,
        paginationKey: b.pages[0].request.paginationKey,
      }),
      "raw/page_2.request.json": JSON.stringify({
        operation_id: "op_03_page_2",
        operation_sequence: 4,
        request_timestamp_utc: b.pages[1].request_timestamp_utc,
        method: EXT01_CONSTANTS.METHOD,
        commitment: b.pages[1].request.commitment,
        encoding: b.pages[1].request.encoding,
        token_program: b.pages[1].request.token_program,
        lp_mint: b.pages[1].request.lp_mint,
        filters: b.pages[1].request.filters,
        limit: b.pages[1].request.limit,
        withContext: b.pages[1].request.withContext,
        minContextSlot: b.pages[1].request.minContextSlot,
        paginationKey: b.pages[1].request.paginationKey,
      }),
      "raw/99_final_supply.request.json": JSON.stringify({
        operation_id: "op_04_final_supply",
        operation_sequence: 5,
        request_timestamp_utc: b.final_supply.request_timestamp_utc,
        method: EXT01_CONSTANTS.SUPPLY_METHOD,
        commitment: b.final_supply.request.commitment,
        lp_mint: b.final_supply.request.lp_mint,
        minContextSlot: b.final_supply.request.minContextSlot,
      }),
      "reports/bundle.json": JSON.stringify(b, null, 2),
    };

    const writeAll = (fileMap) => {
      const sumLines = [];
      for (const rel of Object.keys(fileMap).sort()) {
        writeFileSync(join(dir, rel), fileMap[rel], "utf8");
        const digest = createHash("sha256").update(Buffer.from(fileMap[rel], "utf8")).digest("hex");
        sumLines.push(`${digest}  ${rel}`);
      }
      writeFileSync(join(dir, "hashes/SHA256SUMS"), `${sumLines.join("\n")}\n`, "utf8");
    };
    writeAll(files);
    return { dir, bundle: b, files, writeAll };
  }

  test("104. Missing request artifact or CAPTURED_SANITIZED_ARTIFACTS without request_files -> BLOCKED", () => {
    const { dir, bundle, files, writeAll } = buildReqArtifactFixture();
    try {
      rmSync(join(dir, "raw/page_2.request.json"));
      const rMissing = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(rMissing.classification, "BLOCKED");
      assert.ok(rMissing.failures.some((f) => f.code === "missing_evidence_file"));

      // Restore and test missing request_files object when mode requires it
      writeAll(files);
      const bNoRf = structuredClone(bundle);
      delete bNoRf.evidence_binding.request_files;
      files["reports/bundle.json"] = JSON.stringify(bNoRf, null, 2);
      writeAll(files);
      const rMode = validateWithSyntheticGovernance(bNoRf, { evidenceDir: dir });
      assert.equal(rMode.classification, "BLOCKED");
      assert.ok(rMode.failures.some((f) => f.code === "missing_request_artifact"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("105. Request artifact parameter mismatches (method, commitment, lp_mint, token_program, minContextSlot, paginationKey, sequence, duplicate op_id) -> BLOCKED", () => {
    const mutations = [
      ["raw/page_1.request.json", (o) => { o.method = "getProgramAccounts"; }, "request_artifact_mismatch"],
      ["raw/page_1.request.json", (o) => { o.commitment = "confirmed"; }, "request_artifact_mismatch"],
      ["raw/page_1.request.json", (o) => { o.lp_mint = makePubkey(88); }, "request_artifact_mismatch"],
      ["raw/page_1.request.json", (o) => { o.token_program = makePubkey(77); }, "request_artifact_mismatch"],
      ["raw/page_1.request.json", (o) => { o.minContextSlot = 480_000_999; }, "request_artifact_mismatch"],
      ["raw/page_2.request.json", (o) => { o.paginationKey = "wrong_cursor"; }, "request_artifact_mismatch"],
      ["raw/page_2.request.json", (o) => { o.operation_sequence = 99; }, "invalid_request_operation_sequence"],
      ["raw/page_2.request.json", (o) => { o.operation_id = "op_02_page_1"; }, "duplicate_request_operation_id"],
    ];

    for (const [rel, mutate, expectedCode] of mutations) {
      const { dir, bundle, files, writeAll } = buildReqArtifactFixture();
      try {
        const obj = JSON.parse(files[rel]);
        mutate(obj);
        files[rel] = JSON.stringify(obj);
        writeAll(files);
        const res = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
        assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for mutation on ${rel} (${expectedCode})`);
        assert.ok(res.failures.some((f) => f.code === expectedCode), `Expected failure code ${expectedCode}, got ${JSON.stringify(res.failures)}`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  test("106. Altered request artifact digest or prohibited URL/credential inside sanitized request artifact -> BLOCKED", () => {
    const { dir, bundle, files, writeAll } = buildReqArtifactFixture();
    try {
      // Tamper request artifact without updating SHA256SUMS -> sha256_mismatch
      writeFileSync(join(dir, "raw/page_1.request.json"), files["raw/page_1.request.json"] + " ", "utf8");
      const rDigest = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(rDigest.classification, "BLOCKED");
      assert.ok(rDigest.failures.some((f) => f.code === "sha256_mismatch"));

      // Sanitized request artifact containing URL/API key (even with valid SHA256SUMS) -> unsafe_request_artifact_secret
      const obj = JSON.parse(files["raw/00_genesis_hash.request.json"]);
      obj.operation_id = "https://mainnet.helius-rpc.com/?api-key=leaked";
      files["raw/00_genesis_hash.request.json"] = JSON.stringify(obj);
      writeAll(files);
      const rSecret = validateWithSyntheticGovernance(bundle, { evidenceDir: dir });
      assert.equal(rSecret.classification, "BLOCKED");
      assert.ok(rSecret.failures.some((f) => f.code === "unsafe_request_artifact_secret"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// SPDX-License-Identifier: Apache-2.0
//
// GraveYield Protocol — D-1-FISHIN-RO-001-EXT-01 Fail-Closed Offline Test Matrix
//
// Zero network calls, zero RPC credentials, deterministic synthetic fixtures.

import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  EXT01_CONSTANTS,
  decodeBase58,
  encodeBase58,
  validateExt01Bundle,
} from "./ext01_offline_validator.mjs";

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
  mint = EXT01_CONSTANTS.LP_MINT,
  amount = 500n,
  state = 1,
  size = 165,
} = {}) {
  return {
    pubkey,
    account: {
      owner,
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
    token_program: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
    lp_mint: EXT01_CONSTANTS.LP_MINT,
    filters: [{ memcmp: { offset: 0, bytes: EXT01_CONSTANTS.LP_MINT } }],
    withContext: true,
    minContextSlot: anchorSlot,
    limit: EXT01_CONSTANTS.FROZEN_LIMIT,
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
function attachDefaultPageRequests(pages, anchorSlot) {
  let prevCursor = null;
  return pages.map((p) => {
    const withReq = p && typeof p === "object" && !Object.prototype.hasOwnProperty.call(p, "request")
      ? { request: makePageRequest({ anchorSlot, paginationKey: prevCursor }), ...p }
      : p;
    const returned = p?.result?.value?.paginationKey;
    prevCursor = typeof returned === "string" ? returned : null;
    return withReq;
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
    config: {
      cluster: EXT01_CONSTANTS.NETWORK,
      expected_genesis_hash: EXT01_CONSTANTS.MAINNET_GENESIS_HASH,
      provider: EXT01_CONSTANTS.PROVIDER,
      method: EXT01_CONSTANTS.METHOD,
      commitment: EXT01_CONSTANTS.COMMITMENT,
      pool_address: EXT01_CONSTANTS.POOL_ADDRESS,
      token_program: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      filters: [{ memcmp: { offset: 0, bytes: EXT01_CONSTANTS.LP_MINT } }],
      with_context: true,
      min_context_slot: anchorSlot,
      limit: EXT01_CONSTANTS.FROZEN_LIMIT,
      max_pages: EXT01_CONSTANTS.FROZEN_MAX_PAGES,
    },
    genesis_hash: genesisHash,
    anchor_slot: anchorSlot,
    anchor_provenance: {
      method: EXT01_CONSTANTS.SUPPLY_METHOD,
      commitment: EXT01_CONSTANTS.COMMITMENT,
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      response_context_slot: anchorSlot,
      timestamp_utc: "2026-12-14T08:01:00Z",
    },
    initial_supply: {
      request: makeSupplyRequest(),
      httpStatus: 200,
      result: { context: { slot: anchorSlot }, value: { amount: totalSupply, decimals: 9 } },
    },
    pages: resolvedPages,
    final_supply: {
      request: makeSupplyRequest({ minContextSlot: anchorSlot }),
      httpStatus: 200,
      result: { context: { slot: finalSlot }, value: { amount: totalSupply, decimals: 9 } },
    },
  };
}

describe("EXT-01 Offline Validator — Fail-Closed Test Matrix", () => {
  test("1. Valid multi-page enumeration ending in null cursor -> PARTIALLY VERIFIED (never VERIFIED)", () => {
    const res = validateExt01Bundle(makeValidBundle());
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.notEqual(res.classification, "VERIFIED");
    assert.equal(res.valid, true);
    assert.equal(res.pagination_completed, true);
    assert.equal(res.unique_account_count, 2);
    assert.equal(res.enumerated_sum_raw, "1500");
    assert.equal(res.failures.length, 0);
  });

  test("2. Short page followed by another page continues pagination cleanly", () => {
    const res = validateExt01Bundle(makeValidBundle());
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const r1 = validateExt01Bundle(bMissing);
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
    const r2 = validateExt01Bundle(bEmptyStr);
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
    const res = validateExt01Bundle(makeValidBundle({ pages }));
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const r1 = validateExt01Bundle(bUninit);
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
    const r2 = validateExt01Bundle(bExt);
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.breakdown.initialized_count, 1);
    assert.equal(res.breakdown.initialized_sum_raw, "1000");
    assert.equal(res.breakdown.frozen_count, 1);
    assert.equal(res.breakdown.frozen_sum_raw, "500");
    assert.equal(res.enumerated_sum_raw, "1500");
  });

  test("14. Invalid raw amount (jsonParsed negative or non-integer) -> fail closed", () => {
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
                    data: {
                      parsed: {
                        type: "account",
                        info: {
                          mint: EXT01_CONSTANTS.LP_MINT,
                          owner: makePubkey(99),
                          state: "initialized",
                          tokenAmount: { amount: "-5" },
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_account_record" && f.detail.includes("invalid_raw_amount")));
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "slot_below_anchor"));
  });

  test("16. Initial supply read failure -> fail closed", () => {
    const b = makeValidBundle();
    b.initial_supply = { httpStatus: 500, error: { code: -32000, message: "internal error" } };
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "initial_supply_failed"));
  });

  test("17. Final supply read failure -> fail closed", () => {
    const b = makeValidBundle();
    b.final_supply = { httpStatus: 200, error: { code: -32600, message: "bad request" } };
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_failed"));
  });

  test("18. Initial supply mismatch -> fail closed", () => {
    const b = makeValidBundle();
    b.initial_supply.result.value.amount = "9999";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.reconciliation.initial_supply_match, false);
    assert.ok(res.failures.some((f) => f.code === "initial_supply_mismatch"));
  });

  test("19. Final supply mismatch -> fail closed", () => {
    const b = makeValidBundle();
    b.final_supply.result.value.amount = "9999";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.equal(res.reconciliation.final_supply_match, false);
    assert.ok(res.failures.some((f) => f.code === "final_supply_mismatch"));
  });

  test("20. Supply drift between initial and final reads -> fail closed", () => {
    const b = makeValidBundle();
    b.final_supply.result.value.amount = "1501";
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "rpc_http_error"));
  });

  test("22. Timeout representation -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        { timeout: true },
      ],
    });
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "rpc_timeout"));
  });

  test("23. Malformed provider response -> fail closed", () => {
    const b = makeValidBundle({
      pages: [
        { httpStatus: 200, result: { accounts: "not-an-array" } },
      ],
    });
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "malformed_provider_response"));
  });

  test("24. Cluster mismatch (Devnet genesis hash) -> fail closed", () => {
    const b = makeValidBundle({
      genesisHash: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
    });
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "cluster_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Strict Config & Frozen Limits Regressions", () => {
  test("25. Missing configuration -> BLOCKED (missing_config)", () => {
    const b = makeValidBundle();
    delete b.config;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_config"));
  });

  test("26. Missing provider -> BLOCKED (missing_provider)", () => {
    const b = makeValidBundle();
    delete b.config.provider;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_provider"));
  });

  test("27. Wrong provider (alchemy) -> BLOCKED (invalid_provider)", () => {
    const b = makeValidBundle();
    b.config.provider = "alchemy";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_provider"));
  });

  test("28. Missing method -> BLOCKED (missing_method)", () => {
    const b = makeValidBundle();
    delete b.config.method;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_method"));
  });

  test("29. Wrong method (getProgramAccounts) -> BLOCKED (invalid_method)", () => {
    const b = makeValidBundle();
    b.config.method = "getProgramAccounts";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_method"));
  });

  test("30. Wrong commitment (confirmed) -> BLOCKED (invalid_commitment)", () => {
    const b = makeValidBundle();
    b.config.commitment = "confirmed";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_commitment"));
  });

  test("31. Wrong token program (Token-2022) -> BLOCKED (invalid_token_program)", () => {
    const b = makeValidBundle();
    b.config.token_program = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_token_program"));
  });

  test("32. Wrong LP mint -> BLOCKED (invalid_lp_mint)", () => {
    const b = makeValidBundle();
    b.config.lp_mint = makePubkey(88);
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_lp_mint"));
  });

  test("33. Wrong or missing memcmp offset (and prohibited dataSize filter) -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.config.filters;
    const r1 = validateExt01Bundle(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_mint_filter"));

    const bWrongOffset = makeValidBundle();
    bWrongOffset.config.filters = [{ memcmp: { offset: 32, bytes: EXT01_CONSTANTS.LP_MINT } }];
    const r2 = validateExt01Bundle(bWrongOffset);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_mint_filter"));

    const bMissingOffset = makeValidBundle();
    bMissingOffset.config.filters = [{ memcmp: { bytes: EXT01_CONSTANTS.LP_MINT } }];
    const r3 = validateExt01Bundle(bMissingOffset);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "invalid_mint_filter"));

    const bDataSize = makeValidBundle();
    bDataSize.config.filters = [
      { dataSize: 165 },
      { memcmp: { offset: 0, bytes: EXT01_CONSTANTS.LP_MINT } },
    ];
    const r4 = validateExt01Bundle(bDataSize);
    assert.equal(r4.classification, "BLOCKED");
    assert.ok(r4.failures.some((f) => f.code === "prohibited_data_size_filter"));
  });

  test("34. Wrong memcmp mint bytes -> BLOCKED (invalid_mint_filter)", () => {
    const b = makeValidBundle();
    b.config.filters = [{ memcmp: { offset: 0, bytes: makePubkey(77) } }];
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_mint_filter"));
  });

  test("35. Missing or false with_context -> BLOCKED (invalid_with_context)", () => {
    const bMissing = makeValidBundle();
    delete bMissing.config.with_context;
    const r1 = validateExt01Bundle(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_with_context"));

    const bFalse = makeValidBundle();
    bFalse.config.with_context = false;
    const r2 = validateExt01Bundle(bFalse);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_with_context"));
  });

  test("36. Missing or incorrect network/genesis configuration -> BLOCKED", () => {
    const bMissingCluster = makeValidBundle();
    delete bMissingCluster.config.cluster;
    const r1 = validateExt01Bundle(bMissingCluster);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_cluster"));

    const bWrongCluster = makeValidBundle();
    bWrongCluster.config.cluster = "solana:devnet";
    const r2 = validateExt01Bundle(bWrongCluster);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_cluster"));

    const bWrongCfgGenesis = makeValidBundle();
    bWrongCfgGenesis.config.expected_genesis_hash = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
    const r3 = validateExt01Bundle(bWrongCfgGenesis);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "cluster_mismatch"));
  });

  test("37. Missing or invalid anchor provenance -> BLOCKED", () => {
    const bMissing = makeValidBundle();
    delete bMissing.anchor_provenance;
    const r1 = validateExt01Bundle(bMissing);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "missing_anchor_provenance"));

    const bWrongMint = makeValidBundle();
    bWrongMint.anchor_provenance.lp_mint = makePubkey(66);
    const r2 = validateExt01Bundle(bWrongMint);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_anchor_provenance"));
  });

  test("38. max_pages above 20 -> BLOCKED (max_pages_exceeds_frozen_cap)", () => {
    const b = makeValidBundle();
    b.config.max_pages = 25;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "max_pages_exceeds_frozen_cap"));
  });

  test("39. limit above 1000 -> BLOCKED (limit_exceeds_frozen_cap)", () => {
    const b = makeValidBundle();
    b.config.limit = 2000;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "limit_exceeds_frozen_cap"));
  });

  test("40. Caller option attempting to increase maxPages -> BLOCKED (caller_max_pages_exceeds_frozen_cap)", () => {
    const res = validateExt01Bundle(makeValidBundle(), { maxPages: 50 });
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "caller_max_pages_exceeds_frozen_cap"));
  });

  test("41. Caller option attempting to increase limit -> BLOCKED (caller_limit_exceeds_frozen_cap)", () => {
    const res = validateExt01Bundle(makeValidBundle(), { limit: 5000 });
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "caller_limit_exceeds_frozen_cap"));
  });

  test("42. Bundle configuration attempting to override frozen values (missing or non-frozen) -> BLOCKED", () => {
    const bMissingLimit = makeValidBundle();
    delete bMissingLimit.config.limit;
    const r1 = validateExt01Bundle(bMissingLimit);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "invalid_limit"));

    const bLowerLimit = makeValidBundle();
    bLowerLimit.config.limit = 500;
    const r2 = validateExt01Bundle(bLowerLimit);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "invalid_limit"));

    const bLowerPages = makeValidBundle();
    bLowerPages.config.max_pages = 10;
    const r3 = validateExt01Bundle(bLowerPages);
    assert.equal(r3.classification, "BLOCKED");
    assert.ok(r3.failures.some((f) => f.code === "invalid_max_pages"));

    const r4 = validateExt01Bundle(makeValidBundle(), { maxPages: 10 });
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "page_request_config_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Standardized Anchor-Slot Provenance Regressions", () => {
  test("44. Anchor derived from initial_supply.result.context.slot when separate anchor_slot is omitted -> PARTIALLY VERIFIED", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_123, finalSlot: 480_000_130 });
    delete b.anchor_slot;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.anchor_slot, 480_000_123);
  });

  test("45. Separate anchor_slot matching initial_supply.result.context.slot -> PARTIALLY VERIFIED", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_200, finalSlot: 480_000_210 });
    b.anchor_slot = 480_000_200;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.anchor_slot, 480_000_200);
  });

  test("46. Separate anchor_slot differing from initial_supply.result.context.slot -> BLOCKED (anchor_slot_mismatch)", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_200, finalSlot: 480_000_210 });
    b.anchor_slot = 480_000_199;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "anchor_slot_mismatch"));
  });

  test("47. Missing initial_supply.result.context.slot -> BLOCKED (initial_supply_failed + missing_anchor_slot)", () => {
    const b = makeValidBundle();
    delete b.initial_supply.result.context.slot;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "initial_supply_failed"));
    assert.ok(res.failures.some((f) => f.code === "missing_anchor_slot"));
  });

  test("48. Invalid initial_supply.result.context.slot -> BLOCKED (initial_supply_failed + missing_anchor_slot)", () => {
    const b = makeValidBundle();
    b.initial_supply.result.context.slot = -1;
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "slot_below_anchor"));
  });

  test("51. Final supply context slot below anchor -> BLOCKED (final_supply_failed)", () => {
    const anchorSlot = 480_000_500;
    const b = makeValidBundle({
      anchorSlot,
      finalSlot: anchorSlot - 1,
    });
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_failed" && f.detail.includes("final_supply_slot_below_anchor")));
  });
});

describe("EXT-01 Offline Validator — Mandatory Per-Page Request Evidence & Cursor-Chain Continuity", () => {
  test("52. Missing page.request metadata -> BLOCKED (missing_page_request_metadata)", () => {
    const b = makeValidBundle();
    delete b.pages[0].request;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_page_request_metadata"));
  });

  test("53. Empty page.request ({}) -> BLOCKED (page_request_config_mismatch)", () => {
    const b = makeValidBundle();
    b.pages[0].request = {};
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "page_request_config_mismatch"));
  });

  test("54. Page request missing individual required fields -> BLOCKED (page_request_config_mismatch)", () => {
    for (const field of ["provider", "method", "commitment", "token_program", "lp_mint", "filters", "withContext", "minContextSlot", "limit"]) {
      const b = makeValidBundle();
      delete b.pages[0].request[field];
      const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "invalid_page1_input_cursor"));
  });

  test("56. Page 2 missing or null input paginationKey -> BLOCKED (missing_or_invalid_input_cursor)", () => {
    const bOmitted = makeValidBundle();
    delete bOmitted.pages[1].request.paginationKey;
    const r1 = validateExt01Bundle(bOmitted);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "missing_or_invalid_input_cursor"));

    const bNull = makeValidBundle();
    bNull.pages[1].request.paginationKey = null;
    const r2 = validateExt01Bundle(bNull);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "missing_or_invalid_input_cursor"));
  });

  test("57. Page 2 input paginationKey mismatching Page 1 returned cursor -> BLOCKED (cursor_chain_mismatch)", () => {
    const b = makeValidBundle();
    b.pages[1].request.paginationKey = "wrong_cursor_p2";
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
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
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "cursor_chain_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Mandatory Supply-Request Evidence Regressions", () => {
  test("60. Missing initial_supply.request metadata -> BLOCKED (missing_initial_supply_request_metadata)", () => {
    const b = makeValidBundle();
    delete b.initial_supply.request;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_initial_supply_request_metadata"));
  });

  test("61. Empty or contradictory initial_supply.request metadata -> BLOCKED (initial_supply_request_config_mismatch)", () => {
    const bEmpty = makeValidBundle();
    bEmpty.initial_supply.request = {};
    const r1 = validateExt01Bundle(bEmpty);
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
      const res = validateExt01Bundle(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for bad initial_supply.request.${field}`);
      assert.ok(res.failures.some((f) => f.code === "initial_supply_request_config_mismatch"));
    }
  });

  test("62. Missing final_supply.request metadata -> BLOCKED (missing_final_supply_request_metadata)", () => {
    const b = makeValidBundle();
    delete b.final_supply.request;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "missing_final_supply_request_metadata"));
  });

  test("63. Empty or contradictory final_supply.request metadata -> BLOCKED (final_supply_request_config_mismatch)", () => {
    const bEmpty = makeValidBundle();
    bEmpty.final_supply.request = {};
    const r1 = validateExt01Bundle(bEmpty);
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
      const res = validateExt01Bundle(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for bad final_supply.request.${field}`);
      assert.ok(res.failures.some((f) => f.code === "final_supply_request_config_mismatch"));
    }
  });

  test("64. final_supply.request missing minContextSlot -> BLOCKED (final_supply_request_config_mismatch)", () => {
    const b = makeValidBundle();
    delete b.final_supply.request.minContextSlot;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_request_config_mismatch"));
  });

  test("65. final_supply.request minContextSlot differing from derived anchor_slot -> BLOCKED (final_supply_request_config_mismatch)", () => {
    const b = makeValidBundle({ anchorSlot: 480_000_000, finalSlot: 480_000_010 });
    b.final_supply.request.minContextSlot = 479_999_999;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "final_supply_request_config_mismatch"));
  });
});

describe("EXT-01 Offline Validator — Strict Allowed-Key Enforcement (Reject Unapproved Extra Fields)", () => {
  test("66. Unapproved extra field in bundle.config -> BLOCKED (unapproved_config_field)", () => {
    const b = makeValidBundle();
    b.config.encoding = "jsonParsed";
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "unapproved_config_field"));
  });

  test("67. Unapproved extra field in bundle.anchor_provenance -> BLOCKED (unapproved_anchor_provenance_field)", () => {
    const b = makeValidBundle();
    b.anchor_provenance.override_slot = 479_999_999;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "unapproved_anchor_provenance_field"));
  });

  test("68. Unapproved extra field in initial_supply.request -> BLOCKED (unapproved_initial_supply_request_field)", () => {
    const bEnc = makeValidBundle();
    bEnc.initial_supply.request.encoding = "base64";
    const r1 = validateExt01Bundle(bEnc);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "unapproved_initial_supply_request_field"));

    const bSlot = makeValidBundle();
    bSlot.initial_supply.request.minContextSlot = 480_000_000;
    const r2 = validateExt01Bundle(bSlot);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "unapproved_initial_supply_request_field"));
  });

  test("69. Unapproved extra field in final_supply.request -> BLOCKED (unapproved_final_supply_request_field)", () => {
    const b = makeValidBundle();
    b.final_supply.request.dataSlice = { offset: 0, length: 0 };
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "unapproved_final_supply_request_field"));
  });

  test("70. Unapproved extra field in page.request (dataSlice, encoding, changedSinceSlot) -> BLOCKED (unapproved_page_request_field)", () => {
    for (const [field, val] of [
      ["dataSlice", { offset: 0, length: 0 }],
      ["encoding", "base64+zstd"],
      ["changedSinceSlot", 480_000_000],
    ]) {
      const b = makeValidBundle();
      b.pages[0].request[field] = val;
      const res = validateExt01Bundle(b);
      assert.equal(res.classification, "BLOCKED", `Expected BLOCKED for extra page.request.${field}`);
      assert.ok(res.failures.some((f) => f.code === "unapproved_page_request_field"));
    }
  });
});

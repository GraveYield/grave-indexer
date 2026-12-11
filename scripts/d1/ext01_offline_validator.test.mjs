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

function makeValidBundle({
  anchorSlot = 480_000_000,
  totalSupply = "1500",
  pages,
  finalSlot = 480_000_005,
  genesisHash = EXT01_CONSTANTS.MAINNET_GENESIS_HASH,
} = {}) {
  return {
    authorization_id: EXT01_CONSTANTS.AUTH_ID,
    operator: EXT01_CONSTANTS.OPERATOR,
    config: {
      commitment: "finalized",
      token_program: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      limit: 1000,
      max_pages: 20,
    },
    genesis_hash: genesisHash,
    anchor_slot: anchorSlot,
    initial_supply: {
      httpStatus: 200,
      result: { context: { slot: anchorSlot }, value: { amount: totalSupply, decimals: 9 } },
    },
    pages: pages ?? [
      {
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
        httpStatus: 200,
        result: {
          context: { slot: anchorSlot + 2 },
          value: {
            accounts: [makeAccountEntry({ pubkey: makePubkey(2), amount: 500n, state: 1 })],
            paginationKey: null,
          },
        },
      },
    ],
    final_supply: {
      httpStatus: 200,
      result: { context: { slot: finalSlot }, value: { amount: totalSupply, decimals: 9 } },
    },
  };
}

describe("EXT-01 Offline Validator — Fail-Closed Test Matrix", () => {
  test("1. Valid multi-page enumeration ending in null cursor -> PARTIALLY VERIFIED (never VERIFIED)", () => {
    const res = validateExt01Bundle(makeValidBundle());
    assert.equal(res.classification, "PARTIALLY VERIFIED");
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

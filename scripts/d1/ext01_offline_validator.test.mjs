// SPDX-License-Identifier: Apache-2.0
//
// Comprehensive Offline Unit Tests for D-1-FISHIN-RO-001-EXT-01 Amendment 07 (Option B2) Validator
// Zero network calls, zero RPC calls, zero credentials.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  EXT01_CONSTANTS,
  decodeBase58,
  encodeBase58,
  isValidPubkey,
  parseRawU64,
  parseStrictUtcTimestampMs,
  validateExt01Bundle,
  validateTokenAccountRecord,
} from "./ext01_offline_validator.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const VALIDATOR_PATH = resolve(__dirname, "ext01_offline_validator.mjs");

function makePubkey(seedByte) {
  const buf = new Uint8Array(32);
  buf.fill(seedByte & 0xff);
  buf[0] = (seedByte & 0x7f) + 1;
  return encodeBase58(buf);
}

function makeSplAccountBase64({
  mint = EXT01_CONSTANTS.LP_MINT,
  owner = makePubkey(11),
  amount = 100n,
  state = 1,
  size = 165,
} = {}) {
  const buf = Buffer.alloc(size, 0);
  const mintBytes = decodeBase58(mint);
  const ownerBytes = decodeBase58(owner);
  Buffer.from(mintBytes).copy(buf, 0, 0, Math.min(32, size));
  if (size >= 64) Buffer.from(ownerBytes).copy(buf, 32, 0, 32);
  if (size >= 72) buf.writeBigUInt64LE(BigInt(amount), 64);
  if (size >= 109) buf[108] = state;
  return buf.toString("base64");
}

function makeRpcAccount({
  mint = EXT01_CONSTANTS.LP_MINT,
  owner = makePubkey(11),
  amount = 100n,
  state = 1,
  programOwner = EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
  executable = false,
  size = 165,
} = {}) {
  return {
    lamports: 2039280,
    owner: programOwner,
    executable,
    rentEpoch: 0,
    space: size,
    data: [makeSplAccountBase64({ mint, owner, amount, state, size }), "base64"],
  };
}

function codepointSort(arr) {
  return [...arr].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function makeValidBundle({
  anchorSlot = 481910000,
  accounts = [
    { pubkey: makePubkey(21), owner: makePubkey(101), amount: 3000n, dasAmount: 3000, state: 1 },
    { pubkey: makePubkey(22), owner: makePubkey(102), amount: 2000n, dasAmount: 2000, state: 2 },
    { pubkey: makePubkey(23), owner: makePubkey(103), amount: 0n, dasAmount: 0, state: 1 },
  ],
  splitDasPages = false,
} = {}) {
  const totalSupply = accounts.reduce((acc, a) => acc + BigInt(a.amount), 0n);
  const sorted = [...accounts].sort((a, b) => (a.pubkey < b.pubkey ? -1 : a.pubkey > b.pubkey ? 1 : 0));

  let dasPages;
  if (splitDasPages && accounts.length >= 2) {
    const mid = Math.ceil(accounts.length / 2);
    dasPages = [
      {
        request: {
          provider: "helius",
          method: "getTokenAccounts",
          mint: EXT01_CONSTANTS.LP_MINT,
          limit: 1000,
          options: { showZeroBalance: true },
        },
        request_timestamp_utc: "2026-12-16T02:01:02Z",
        response_timestamp_utc: "2026-12-16T02:01:03Z",
        httpStatus: 200,
        result: {
          last_indexed_slot: anchorSlot + 5,
          total: mid,
          limit: 1000,
          cursor: "cursor_page_2",
          token_accounts: accounts.slice(0, mid).map((a) => ({
            address: a.pubkey,
            mint: EXT01_CONSTANTS.LP_MINT,
            owner: a.owner,
            amount: a.dasAmount ?? Number(a.amount),
            delegated_amount: 0,
            frozen: a.state === 2,
          })),
        },
      },
      {
        request: {
          provider: "helius",
          method: "getTokenAccounts",
          mint: EXT01_CONSTANTS.LP_MINT,
          limit: 1000,
          cursor: "cursor_page_2",
          options: { showZeroBalance: true },
        },
        request_timestamp_utc: "2026-12-16T02:01:04Z",
        response_timestamp_utc: "2026-12-16T02:01:05Z",
        httpStatus: 200,
        result: {
          last_indexed_slot: anchorSlot + 6,
          total: accounts.length - mid,
          limit: 1000,
          cursor: null,
          token_accounts: accounts.slice(mid).map((a) => ({
            address: a.pubkey,
            mint: EXT01_CONSTANTS.LP_MINT,
            owner: a.owner,
            amount: a.dasAmount ?? Number(a.amount),
            delegated_amount: 0,
            frozen: a.state === 2,
          })),
        },
      },
    ];
  } else {
    dasPages = [
      {
        request: {
          provider: "helius",
          method: "getTokenAccounts",
          mint: EXT01_CONSTANTS.LP_MINT,
          limit: 1000,
          options: { showZeroBalance: true },
        },
        request_timestamp_utc: "2026-12-16T02:01:02Z",
        response_timestamp_utc: "2026-12-16T02:01:03Z",
        httpStatus: 200,
        result: {
          last_indexed_slot: anchorSlot + 5,
          total: accounts.length,
          limit: 1000,
          cursor: null,
          token_accounts: accounts.map((a) => ({
            address: a.pubkey,
            mint: EXT01_CONSTANTS.LP_MINT,
            owner: a.owner,
            amount: a.dasAmount ?? Number(a.amount),
            delegated_amount: 0,
            frozen: a.state === 2,
          })),
        },
      },
    ];
  }

  const gmaBatches = [];
  for (let i = 0; i < sorted.length; i += 100) {
    const slice = sorted.slice(i, i + 100);
    gmaBatches.push({
      request: {
        provider: "helius",
        method: "getMultipleAccounts",
        pubkeys: slice.map((a) => a.pubkey),
        commitment: "finalized",
        encoding: "base64",
        minContextSlot: anchorSlot,
      },
      request_timestamp_utc: "2026-12-16T02:01:06Z",
      response_timestamp_utc: "2026-12-16T02:01:07Z",
      httpStatus: 200,
      result: {
        context: { slot: anchorSlot + 8, apiVersion: "3.1.9" },
        value: slice.map((a) =>
          makeRpcAccount({
            owner: a.owner,
            amount: a.amount,
            state: a.state,
          }),
        ),
      },
    });
  }

  return {
    authorization_id: EXT01_CONSTANTS.AUTH_ID,
    operator: EXT01_CONSTANTS.OPERATOR,
    execution_environment: EXT01_CONSTANTS.EXECUTION_ENVIRONMENT,
    anchor_slot: anchorSlot,
    provider_identity: {
      provider: "helius",
      endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
      classification_method: "hostname_allowlist",
      endpoint_hostname: "mainnet.helius-rpc.com",
      hostname_approval_ref: EXT01_CONSTANTS.APPROVED_HOSTNAME_REF,
    },
    config: {
      cluster: "solana:mainnet-beta",
      expected_genesis_hash: EXT01_CONSTANTS.MAINNET_GENESIS_HASH,
      provider: "helius",
      endpoint_secret_ref: "SNAPSHOTTER_RPC_URL",
      discovery_method: "getTokenAccounts",
      verification_method: "getMultipleAccounts",
      commitment: "finalized",
      encoding: "base64",
      pool_address: EXT01_CONSTANTS.POOL_ADDRESS,
      token_program: EXT01_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      show_zero_balance: true,
      min_context_slot: anchorSlot,
      das_limit: 1000,
      max_das_pages: 20,
      gma_batch_size: 100,
      max_gma_batches: 200,
      technical_scope_approval_ref: EXT01_CONSTANTS.APPROVED_TECHNICAL_SCOPE_REF,
    },
    genesis_hash: {
      request: { provider: "helius", method: "getGenesisHash" },
      request_timestamp_utc: "2026-12-16T02:01:00Z",
      response_timestamp_utc: "2026-12-16T02:01:00Z",
      httpStatus: 200,
      result: EXT01_CONSTANTS.MAINNET_GENESIS_HASH,
    },
    initial_supply: {
      request: {
        provider: "helius",
        method: "getTokenSupply",
        lp_mint: EXT01_CONSTANTS.LP_MINT,
        commitment: "finalized",
      },
      request_timestamp_utc: "2026-12-16T02:01:01Z",
      response_timestamp_utc: "2026-12-16T02:01:01Z",
      httpStatus: 200,
      result: {
        context: { slot: anchorSlot },
        value: { amount: totalSupply.toString(), decimals: 6 },
      },
    },
    anchor_provenance: {
      method: "getTokenSupply",
      commitment: "finalized",
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      response_context_slot: anchorSlot,
      timestamp_utc: "2026-12-16T02:01:01Z",
    },
    das_pages: dasPages,
    gma_batches: gmaBatches,
    final_supply: {
      request: {
        provider: "helius",
        method: "getTokenSupply",
        lp_mint: EXT01_CONSTANTS.LP_MINT,
        commitment: "finalized",
        minContextSlot: anchorSlot,
      },
      request_timestamp_utc: "2026-12-16T02:01:08Z",
      response_timestamp_utc: "2026-12-16T02:01:08Z",
      httpStatus: 200,
      result: {
        context: { slot: anchorSlot + 10 },
        value: { amount: totalSupply.toString(), decimals: 6 },
      },
    },
  };
}

function writeEvidenceDir(bundle, { includeRequestArtifacts = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ext01-b2-test-"));
  mkdirSync(join(dir, "raw"), { recursive: true });
  mkdirSync(join(dir, "reports"), { recursive: true });
  mkdirSync(join(dir, "hashes"), { recursive: true });

  const files = new Map();
  const addJson = (rel, obj) => {
    const content = JSON.stringify(obj, null, 2) + "\n";
    writeFileSync(join(dir, rel), content, "utf8");
    files.set(rel, content);
  };

  addJson("raw/00_genesis_hash.json", { jsonrpc: "2.0", id: 1, result: bundle.genesis_hash.result });
  addJson("raw/01_initial_supply.json", { jsonrpc: "2.0", id: 2, result: bundle.initial_supply.result });

  const dasPageFiles = [];
  bundle.das_pages.forEach((p, idx) => {
    const rel = `raw/02_das_page_${idx + 1}.json`;
    addJson(rel, { jsonrpc: "2.0", id: 3 + idx, result: p.result });
    dasPageFiles.push(rel);
  });

  const gmaBatchFiles = [];
  bundle.gma_batches.forEach((b, idx) => {
    const rel = `raw/03_gma_batch_${idx + 1}.json`;
    addJson(rel, { jsonrpc: "2.0", id: 100 + idx, result: b.result });
    gmaBatchFiles.push(rel);
  });

  addJson("raw/99_final_supply.json", { jsonrpc: "2.0", id: 999, result: bundle.final_supply.result });

  const binding = {
    sha256sums_file: "hashes/SHA256SUMS",
    bundle_file: "reports/bundle.json",
    genesis_file: "raw/00_genesis_hash.json",
    initial_supply_file: "raw/01_initial_supply.json",
    das_page_files: dasPageFiles,
    gma_batch_files: gmaBatchFiles,
    final_supply_file: "raw/99_final_supply.json",
    request_capture_mode: includeRequestArtifacts ? "CAPTURED_SANITIZED_ARTIFACTS" : "OPERATOR_RECORDED_ONLY",
  };

  if (includeRequestArtifacts) {
    let seq = 1;
    addJson("raw/00_genesis_hash.request.json", {
      operation_id: "op-genesis",
      operation_sequence: seq++,
      request_timestamp_utc: bundle.genesis_hash.request_timestamp_utc,
      method: "getGenesisHash",
    });
    addJson("raw/01_initial_supply.request.json", {
      operation_id: "op-init-supply",
      operation_sequence: seq++,
      request_timestamp_utc: bundle.initial_supply.request_timestamp_utc,
      method: "getTokenSupply",
      commitment: "finalized",
      lp_mint: EXT01_CONSTANTS.LP_MINT,
    });
    const dasReqFiles = [];
    bundle.das_pages.forEach((p, idx) => {
      const rel = `raw/02_das_page_${idx + 1}.request.json`;
      addJson(rel, {
        operation_id: `op-das-${idx + 1}`,
        operation_sequence: seq++,
        request_timestamp_utc: p.request_timestamp_utc,
        method: "getTokenAccounts",
        mint: p.request.mint,
        limit: p.request.limit,
        cursor: p.request.cursor ?? null,
        options: p.request.options,
      });
      dasReqFiles.push(rel);
    });
    const gmaReqFiles = [];
    bundle.gma_batches.forEach((b, idx) => {
      const rel = `raw/03_gma_batch_${idx + 1}.request.json`;
      addJson(rel, {
        operation_id: `op-gma-${idx + 1}`,
        operation_sequence: seq++,
        request_timestamp_utc: b.request_timestamp_utc,
        method: "getMultipleAccounts",
        commitment: b.request.commitment,
        encoding: b.request.encoding,
        minContextSlot: b.request.minContextSlot,
        pubkeys: b.request.pubkeys,
      });
      gmaReqFiles.push(rel);
    });
    addJson("raw/99_final_supply.request.json", {
      operation_id: "op-final-supply",
      operation_sequence: seq++,
      request_timestamp_utc: bundle.final_supply.request_timestamp_utc,
      method: "getTokenSupply",
      commitment: "finalized",
      lp_mint: EXT01_CONSTANTS.LP_MINT,
      minContextSlot: bundle.final_supply.request.minContextSlot,
    });

    binding.request_files = {
      genesis_file: "raw/00_genesis_hash.request.json",
      initial_supply_file: "raw/01_initial_supply.request.json",
      das_page_files: dasReqFiles,
      gma_batch_files: gmaReqFiles,
      final_supply_file: "raw/99_final_supply.request.json",
    };
  }

  const boundBundle = { ...bundle, evidence_binding: binding };
  addJson("reports/bundle.json", boundBundle);

  const sumLines = codepointSort([...files.keys()]).map((rel) => {
    const digest = createHash("sha256").update(files.get(rel), "utf8").digest("hex");
    return `${digest}  ${rel}`;
  });
  writeFileSync(join(dir, "hashes/SHA256SUMS"), sumLines.join("\n") + "\n", "utf8");

  return { dir, bundlePath: join(dir, "reports/bundle.json"), boundBundle };
}

describe("EXT-01 Amendment 07 (Option B2) — Core Primitives & Constants", () => {
  it("pins Amendment 07 UTC window [2026-12-16T02:00:00Z, 2026-12-16T05:00:00Z) and Option B2 constants", () => {
    assert.equal(EXT01_CONSTANTS.WINDOW_START_UTC, "2026-12-16T02:00:00Z");
    assert.equal(EXT01_CONSTANTS.WINDOW_END_UTC, "2026-12-16T05:00:00Z");
    assert.equal(EXT01_CONSTANTS.DISCOVERY_METHOD, "getTokenAccounts");
    assert.equal(EXT01_CONSTANTS.VERIFICATION_METHOD, "getMultipleAccounts");
    assert.equal(EXT01_CONSTANTS.APPROVED_DAS_LIMIT, 1000);
    assert.equal(EXT01_CONSTANTS.APPROVED_MAX_DAS_PAGES, 20);
    assert.equal(EXT01_CONSTANTS.APPROVED_GMA_BATCH_SIZE, 100);
    assert.equal(EXT01_CONSTANTS.APPROVED_MAX_GMA_BATCHES, 200);
    assert.equal(EXT01_CONSTANTS.APPROVED_TECHNICAL_SCOPE_REF, "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-07");
  });

  it("round-trips Base58 pubkeys and validates u64 & strict UTC timestamps", () => {
    const pk = makePubkey(42);
    assert.equal(isValidPubkey(pk), true);
    assert.equal(isValidPubkey("not-a-pubkey"), false);
    assert.equal(parseRawU64("18446744073709551615"), (1n << 64n) - 1n);
    assert.equal(parseRawU64("18446744073709551616"), null);
    assert.equal(parseStrictUtcTimestampMs("2026-12-16T02:00:00Z"), EXT01_CONSTANTS.WINDOW_START_MS);
    assert.equal(parseStrictUtcTimestampMs("2026-02-30T20:30:00Z"), null);
  });

  it("validates 165-byte Classic SPL account records and rejects Token-2022 / bad state / bad size", () => {
    const pk = makePubkey(55);
    const ok = validateTokenAccountRecord({ pubkey: pk, account: makeRpcAccount({ amount: 777n, state: 1 }) });
    assert.equal(ok.ok, true);
    assert.equal(ok.amount, 777n);
    assert.equal(ok.state, "initialized");

    const tok2022 = validateTokenAccountRecord({
      pubkey: pk,
      account: makeRpcAccount({ programOwner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" }),
    });
    assert.equal(tok2022.ok, false);
    assert.match(tok2022.reason, /wrong_program_owner/);

    const uninit = validateTokenAccountRecord({ pubkey: pk, account: makeRpcAccount({ state: 0 }) });
    assert.equal(uninit.ok, false);
    assert.match(uninit.reason, /invalid_account_state/);

    const oversized = validateTokenAccountRecord({ pubkey: pk, account: makeRpcAccount({ size: 170 }) });
    assert.equal(oversized.ok, false);
    assert.match(oversized.reason, /unsupported_account_data_length/);
  });
});

describe("EXT-01 Amendment 07 (Option B2) — Happy Path & Classification Ceiling", () => {
  it("classifies valid single-page Option B2 bundle as PARTIALLY VERIFIED (never VERIFIED)", () => {
    const res = validateExt01Bundle(makeValidBundle());
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.valid, true);
    assert.equal(res.failures.length, 0);
    assert.equal(res.unique_account_count, 3);
    assert.equal(res.enumerated_sum_raw, "5000");
    assert.equal(res.breakdown.initialized_count, 2);
    assert.equal(res.breakdown.frozen_count, 1);
    assert.equal(res.das_discovery.pagination_completed, true);
    assert.equal(res.gma_verification.verification_completed, true);
    assert.equal(res.governance_approval_status.technical_scope, "OWNER_APPROVED_VIA_AMENDMENT_07");
  });

  it("supports multi-page DAS cursor chain + deterministic sorted GMA verification", () => {
    const res = validateExt01Bundle(makeValidBundle({ splitDasPages: true }));
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.das_discovery.pages_processed, 2);
    assert.equal(res.gma_verification.batches_processed, 1);
  });

  it("logs mid-run DAS-vs-GMA per-account balance delta as diagnostic only when finalized supply reconciles", () => {
    const bundle = makeValidBundle({
      accounts: [
        { pubkey: makePubkey(31), owner: makePubkey(101), amount: 4000n, dasAmount: 3500, state: 1 },
        { pubkey: makePubkey(32), owner: makePubkey(102), amount: 1000n, dasAmount: 1500, state: 1 },
      ],
    });
    const res = validateExt01Bundle(bundle);
    assert.equal(res.classification, "PARTIALLY VERIFIED");
    assert.equal(res.gma_verification.das_vs_gma_balance_delta_count_diagnostic, 2);
    assert.equal(res.enumerated_sum_raw, "5000");
  });
});

describe("EXT-01 Amendment 07 (Option B2) — Window & Governance Gates", () => {
  it("rejects timestamps before inclusive window start (01:59:59Z) and at exclusive end (05:00:00Z)", () => {
    const before = makeValidBundle();
    before.genesis_hash.request_timestamp_utc = "2026-12-16T01:59:59Z";
    const r1 = validateExt01Bundle(before);
    assert.equal(r1.classification, "BLOCKED");
    assert.ok(r1.failures.some((f) => f.code === "outside_execution_window"));

    const atEnd = makeValidBundle();
    atEnd.final_supply.response_timestamp_utc = "2026-12-16T05:00:00Z";
    const r2 = validateExt01Bundle(atEnd);
    assert.equal(r2.classification, "BLOCKED");
    assert.ok(r2.failures.some((f) => f.code === "outside_execution_window"));
  });

  it("blocks wrong technical_scope_approval_ref, Alchemy hostname, or caller bound overrides", () => {
    const b1 = makeValidBundle();
    b1.config.technical_scope_approval_ref = "D-1-FISHIN-RO-001-EXT-01-AMENDMENT-06";
    assert.ok(validateExt01Bundle(b1).failures.some((f) => f.code === "invalid_technical_scope_approval_ref"));

    const b2 = makeValidBundle();
    b2.provider_identity.endpoint_hostname = "solana-mainnet.g.alchemy.com";
    assert.ok(validateExt01Bundle(b2).failures.some((f) => f.code === "unapproved_provider_hostname"));

    const r3 = validateExt01Bundle(makeValidBundle(), { maxDasPages: 50 });
    assert.ok(r3.failures.some((f) => f.code === "caller_max_das_pages_override_rejected"));
  });
});

describe("EXT-01 Amendment 07 (Option B2) — DAS Discovery Fail-Closed Guards", () => {
  it("blocks when DAS last_indexed_slot < anchor_slot (hard watermark gate)", () => {
    const b = makeValidBundle({ anchorSlot: 481910000 });
    b.das_pages[0].result.last_indexed_slot = 481909999;
    const res = validateExt01Bundle(b);
    assert.equal(res.classification, "BLOCKED");
    assert.ok(res.failures.some((f) => f.code === "das_watermark_below_anchor"));
  });

  it("blocks on empty DAS page with non-null cursor, cursor cycle, or duplicate pubkey across pages", () => {
    const bEmpty = makeValidBundle();
    bEmpty.das_pages[0].result.token_accounts = [];
    bEmpty.das_pages[0].result.cursor = "stuck_cursor";
    assert.ok(validateExt01Bundle(bEmpty).failures.some((f) => f.code === "das_empty_page_with_cursor"));

    const bCycle = makeValidBundle({ splitDasPages: true });
    bCycle.das_pages[1].result.cursor = "cursor_page_2";
    assert.ok(validateExt01Bundle(bCycle).failures.some((f) => f.code === "das_repeated_cursor"));

    const bDup = makeValidBundle({ splitDasPages: true });
    bDup.das_pages[1].result.token_accounts[0].address = bDup.das_pages[0].result.token_accounts[0].address;
    assert.ok(validateExt01Bundle(bDup).failures.some((f) => f.code === "duplicate_das_account_address"));
  });

  it("blocks on DAS wrong LP mint or showZeroBalance !== true", () => {
    const bMint = makeValidBundle();
    bMint.das_pages[0].result.token_accounts[0].mint = makePubkey(99);
    assert.ok(validateExt01Bundle(bMint).failures.some((f) => f.code === "das_wrong_lp_mint"));

    const bZero = makeValidBundle();
    bZero.das_pages[0].request.options.showZeroBalance = false;
    assert.ok(validateExt01Bundle(bZero).failures.some((f) => f.code === "das_request_config_mismatch"));
  });
});

describe("EXT-01 Amendment 07 (Option B2) — Finalized GMA Verification & Supply Reconciliation", () => {
  it("blocks on GMA null account, slot below anchor, unsorted/mismatched pubkeys, or Token-2022 owner", () => {
    const bNull = makeValidBundle();
    bNull.gma_batches[0].result.value[0] = null;
    assert.ok(validateExt01Bundle(bNull).failures.some((f) => f.code === "gma_null_account"));

    const bSlot = makeValidBundle({ anchorSlot: 481910000 });
    bSlot.gma_batches[0].result.context.slot = 481909999;
    assert.ok(validateExt01Bundle(bSlot).failures.some((f) => f.code === "gma_slot_below_anchor"));

    const bOrder = makeValidBundle();
    bOrder.gma_batches[0].request.pubkeys.reverse();
    assert.ok(validateExt01Bundle(bOrder).failures.some((f) => f.code === "gma_pubkey_coverage_mismatch"));

    const bTok2022 = makeValidBundle();
    bTok2022.gma_batches[0].result.value[0].owner = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
    assert.ok(validateExt01Bundle(bTok2022).failures.some((f) => f.code === "invalid_account_record"));
  });

  it("blocks on supply drift, initial/final supply mismatch, or final_supply slot below GMA max slot", () => {
    const bDrift = makeValidBundle();
    bDrift.final_supply.result.value.amount = "5001";
    const rDrift = validateExt01Bundle(bDrift);
    assert.equal(rDrift.classification, "BLOCKED");
    assert.ok(rDrift.failures.some((f) => f.code === "supply_drift"));

    const bSlot = makeValidBundle({ anchorSlot: 481910000 });
    bSlot.final_supply.result.context.slot = 481910005; // < GMA slot 481910008
    assert.ok(validateExt01Bundle(bSlot).failures.some((f) => f.code === "final_supply_slot_below_gma"));
  });
});

describe("EXT-01 Amendment 07 (Option B2) — Evidence Directory Binding & CLI", () => {
  it("verifies full SHA256SUMS + captured sanitized request artifacts via --evidence-dir and CLI", () => {
    const bundle = makeValidBundle({ splitDasPages: true });
    const { dir, bundlePath } = writeEvidenceDir(bundle, { includeRequestArtifacts: true });
    try {
      const stdout = execFileSync(process.execPath, [VALIDATOR_PATH, "--input", bundlePath, "--evidence-dir", dir], {
        encoding: "utf8",
      });
      const report = JSON.parse(stdout);
      assert.equal(report.classification, "PARTIALLY VERIFIED");
      assert.equal(report.evidence_binding_status, "VERIFIED_AGAINST_SUPPLIED_MANIFEST");
      assert.equal(report.evidence_guarantees.request_artifact_binding, "VERIFIED_AGAINST_CAPTURED_REQUEST_ARTIFACTS");
      assert.equal(report.evidence_guarantees.provider_source_authenticity, "UNVERIFIED");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("blocks on tampered raw file digest, secret pattern in request artifact, or symlinked evidence file", () => {
    const bundle = makeValidBundle();
    const { dir, bundlePath, boundBundle } = writeEvidenceDir(bundle, { includeRequestArtifacts: true });
    try {
      // Tamper with GMA batch file
      writeFileSync(join(dir, "raw/03_gma_batch_1.json"), '{"tampered":true}\n', "utf8");
      const rTamper = validateExt01Bundle(boundBundle, { evidenceDir: dir, inputPath: bundlePath });
      assert.equal(rTamper.classification, "BLOCKED");
      assert.ok(rTamper.failures.some((f) => f.code === "sha256_mismatch"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    // Secret in request artifact
    const { dir: dir2, bundlePath: bp2, boundBundle: bb2 } = writeEvidenceDir(makeValidBundle(), {
      includeRequestArtifacts: true,
    });
    try {
      const secretReq = JSON.stringify({
        operation_id: "op-genesis",
        operation_sequence: 1,
        request_timestamp_utc: bb2.genesis_hash.request_timestamp_utc,
        method: "getGenesisHash",
        leaked: "https://mainnet.helius-rpc.com/?api-key=SECRET123",
      });
      writeFileSync(join(dir2, "raw/00_genesis_hash.request.json"), secretReq, "utf8");
      // Recompute SHA256SUMS so only secret check trips
      const sumsPath = join(dir2, "hashes/SHA256SUMS");
      const newDigest = createHash("sha256").update(secretReq, "utf8").digest("hex");
      const lines = execFileSync("cat", [sumsPath], { encoding: "utf8" })
        .split("\n")
        .map((l) => (l.endsWith("  raw/00_genesis_hash.request.json") ? `${newDigest}  raw/00_genesis_hash.request.json` : l));
      writeFileSync(sumsPath, lines.join("\n"), "utf8");

      const rSecret = validateExt01Bundle(bb2, { evidenceDir: dir2, inputPath: bp2 });
      assert.equal(rSecret.classification, "BLOCKED");
      assert.ok(rSecret.failures.some((f) => f.code === "unsafe_request_artifact_secret"));
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }

    // Symlink defense
    const { dir: dir3, bundlePath: bp3, boundBundle: bb3 } = writeEvidenceDir(makeValidBundle(), {
      includeRequestArtifacts: false,
    });
    try {
      const linkPath = join(dir3, "reports/symlink_bundle.json");
      symlinkSync(bp3, linkPath);
      const rLink = validateExt01Bundle(bb3, { evidenceDir: dir3, inputPath: linkPath });
      assert.equal(rLink.classification, "BLOCKED");
      assert.ok(rLink.failures.some((f) => f.code === "unsafe_input_bundle_path"));
    } finally {
      rmSync(dir3, { recursive: true, force: true });
    }
  });
});

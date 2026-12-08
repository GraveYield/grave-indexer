// SPDX-License-Identifier: Apache-2.0
//
// Offline automated test suite for `scripts/d1/d1_fishin_ro_001.mjs`.
// Uses exclusively a local 127.0.0.1 mock JSON-RPC server — zero public RPC,
// zero credentials, zero internet access.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// @ts-expect-error — ESM .mjs script without generated .d.ts
import * as harness from "../scripts/d1/d1_fishin_ro_001.mjs";
// @ts-expect-error — ESM .mjs mock harness without generated .d.ts
import * as mock from "../scripts/d1/test_d1_mock.mjs";

const NOW_SEC = 1_796_732_800; // 2026-12-08T12:26:40Z

function tempOutDir(): string {
  return mkdtempSync(join(tmpdir(), "gy-d1-test-"));
}

describe("D-1-FISHIN-RO-001 Read-Only Verification Harness (offline)", () => {
  // 1. Missing or invalid authorization fails before network access
  test("1. missing or pending authorization fails closed before any network call", async () => {
    const state = mock.createDefaultMockState(NOW_SEC);
    const srv = await mock.startMockRpcServer(state);
    try {
      await assert.rejects(
        () => harness.runD1Verification({ mockMode: false, env: { MAINNET_RPC_URL: srv.url } }),
        /D1_AUTH_ID/
      );
      await assert.rejects(
        () =>
          harness.runD1Verification({
            mockMode: false,
            env: {
              D1_AUTH_ID: "D-1-FISHIN-RO-001",
              D1_OWNER_APPROVAL: "PENDING",
              D1_APPROVAL_TIMESTAMP_UTC: "2026-12-08T12:00:00Z",
              MAINNET_RPC_URL: srv.url,
            },
          }),
        /D1_OWNER_APPROVAL/
      );
      assert.equal(srv.calls.length, 0, "no network call may occur before auth gate passes");
    } finally {
      await srv.close();
    }
  });

  // 2. Invalid approval timestamp fails closed (including impossible calendar dates)
  test("2. invalid or non-existent calendar approval timestamp fails closed", async () => {
    assert.equal(harness.isValidUtcIsoTimestamp("2026-12-08T12:00:00Z"), true);
    assert.equal(harness.isValidUtcIsoTimestamp("2026-02-30T00:00:00Z"), false);
    assert.equal(harness.isValidUtcIsoTimestamp("2026-12-08T12:00:00+08:00"), false);
    assert.equal(harness.isValidUtcIsoTimestamp("PENDING"), false);

    await assert.rejects(
      () =>
        harness.runD1Verification({
          mockMode: false,
          env: {
            D1_AUTH_ID: "D-1-FISHIN-RO-001",
            D1_OWNER_APPROVAL: "APPROVED",
            D1_APPROVAL_TIMESTAMP_UTC: "2026-02-30T00:00:00Z",
            MAINNET_RPC_URL: "https://127.0.0.1:8899",
          },
        }),
      /D1_APPROVAL_TIMESTAMP_UTC/
    );
  });

  // 3. Mock mode rejects non-loopback endpoints
  test("3. mock mode rejects non-loopback and https endpoints", () => {
    assert.throws(() => harness.assertLoopbackMockUrl("https://api.mainnet-beta.solana.com"), /http:\/\/ loopback/);
    assert.throws(() => harness.assertLoopbackMockUrl("http://api.mainnet-beta.solana.com"), /non-loopback/);
    assert.throws(() => harness.assertLoopbackMockUrl("http://8.8.8.8:8899"), /non-loopback/);
    assert.equal(harness.assertLoopbackMockUrl("http://127.0.0.1:8899"), "http://127.0.0.1:8899/");
  });

  // 4. Mainnet genesis succeeds; Devnet genesis causes a hard stop
  test("4. Mainnet genesis succeeds and Devnet genesis causes a hard stop", async () => {
    const outOk = tempOutDir();
    const outBad = tempOutDir();
    const stateOk = mock.createDefaultMockState(NOW_SEC);
    const stateBad = mock.createDefaultMockState(NOW_SEC);
    stateBad.genesisHash = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"; // Devnet genesis
    const srvOk = await mock.startMockRpcServer(stateOk);
    const srvBad = await mock.startMockRpcServer(stateBad);
    try {
      const res = await harness.runD1Verification({
        mockMode: true,
        env: { MOCK_RPC_URL: srvOk.url },
        outDir: outOk,
        nowUnixSeconds: NOW_SEC,
      });
      assert.equal(res.summary.clusterGenesisHash, harness.D1_CONSTANTS.MAINNET_GENESIS_HASH);

      await assert.rejects(
        () =>
          harness.runD1Verification({
            mockMode: true,
            env: { MOCK_RPC_URL: srvBad.url },
            outDir: outBad,
            nowUnixSeconds: NOW_SEC,
          }),
        /Genesis hash mismatch/
      );
      // Only getGenesisHash was called before stopping
      assert.deepEqual(
        srvBad.calls.map((c: { method: string }) => c.method),
        ["getGenesisHash"]
      );
    } finally {
      await srvOk.close();
      await srvBad.close();
      rmSync(outOk, { recursive: true, force: true });
      rmSync(outBad, { recursive: true, force: true });
    }
  });

  // 5. Pool owner, length, or mint mismatch causes a hard stop
  test("5. pool owner, length, or mint mismatch causes a hard stop", async () => {
    for (const mutate of [
      (s: ReturnType<typeof mock.createDefaultMockState>) => {
        s.poolAccount.owner = "11111111111111111111111111111111";
      },
      (s: ReturnType<typeof mock.createDefaultMockState>) => {
        s.poolAccount.data = [mock.buildMockAmmInfoBase64({ size: 500 }), "base64"];
      },
      (s: ReturnType<typeof mock.createDefaultMockState>) => {
        s.poolAccount.data = [mock.buildMockAmmInfoBase64({ pcMint: "11111111111111111111111111111111" }), "base64"];
      },
    ]) {
      const out = tempOutDir();
      const state = mock.createDefaultMockState(NOW_SEC);
      mutate(state);
      const srv = await mock.startMockRpcServer(state);
      try {
        await assert.rejects(
          () => harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv.url }, outDir: out, nowUnixSeconds: NOW_SEC }),
          /Pool identity validation failed/
        );
      } finally {
        await srv.close();
        rmSync(out, { recursive: true, force: true });
      }
    }
  });

  // 6 & 7. Invalid vault identity or WSOL below threshold fails C3
  test("6 & 7. invalid vault identity or WSOL below 500,000,000 raw fails C3", async () => {
    // 6. Wrong vault authority on base vault
    const out6 = tempOutDir();
    const state6 = mock.createDefaultMockState(NOW_SEC);
    state6.coinVaultAcct.data.parsed.info.owner = "11111111111111111111111111111111";
    const srv6 = await mock.startMockRpcServer(state6);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv6.url }, outDir: out6, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C3_recoverable_wsol, "BLOCKED");
    } finally {
      await srv6.close();
      rmSync(out6, { recursive: true, force: true });
    }

    // 7. WSOL below 500,000,000 raw
    const out7 = tempOutDir();
    const state7 = mock.createDefaultMockState(NOW_SEC);
    state7.pcVaultAcct.data.parsed.info.tokenAmount.amount = "499999999";
    state7.pcVaultBal.amount = "499999999";
    const srv7 = await mock.startMockRpcServer(state7);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv7.url }, outDir: out7, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C3_recoverable_wsol, "BLOCKED");
    } finally {
      await srv7.close();
      rmSync(out7, { recursive: true, force: true });
    }
  });

  // 8, 9, 10. LP-holder reconciliation (match, mismatch, incomplete enumeration)
  test("8, 9, 10. LP-holder reconciliation passes on exact match and fails on mismatch or incomplete enumeration", async () => {
    // 8. Exact match
    const out8 = tempOutDir();
    const srv8 = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv8.url }, outDir: out8, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.metrics.lpSupplyReconciled, true);
      assert.equal(res.summary.criteria.C4_lp_supply, "VERIFIED");
    } finally {
      await srv8.close();
      rmSync(out8, { recursive: true, force: true });
    }

    // 9. Sum mismatch
    const out9 = tempOutDir();
    const state9 = mock.createDefaultMockState(NOW_SEC);
    state9.lpHolders[0].account.data.parsed.info.tokenAmount.amount = "1";
    const srv9 = await mock.startMockRpcServer(state9);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv9.url }, outDir: out9, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.metrics.lpSupplyReconciled, false);
      assert.equal(res.summary.criteria.C4_lp_supply, "BLOCKED");
    } finally {
      await srv9.close();
      rmSync(out9, { recursive: true, force: true });
    }

    // 10. Incomplete / cap-exceeded enumeration
    const out10 = tempOutDir();
    const srv10 = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({
        mockMode: true,
        env: { MOCK_RPC_URL: srv10.url, D1_MAX_LP_HOLDERS: "1" },
        outDir: out10,
        nowUnixSeconds: NOW_SEC,
      });
      assert.equal(res.summary.metrics.lpSupplyReconciled, false);
      assert.equal(res.summary.criteria.C4_lp_supply, "BLOCKED");
    } finally {
      await srv10.close();
      rmSync(out10, { recursive: true, force: true });
    }
  });

  // 11, 12, 13. C1 skips failed/non-swap, handles truncation, missing blockTime, and tx-fetch failures
  test("11, 12, 13. C1 skips failed/non-swap txs, fails closed on truncation, missing blockTime, and tx-fetch failure", async () => {
    // 11. Skips failed & non-swap liquidity add, identifies qualifying v0 swap > 90d ago
    const out11 = tempOutDir();
    const srv11 = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv11.url }, outDir: out11, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C1_inactivity, "VERIFIED");
      const c1 = JSON.parse(readFileSync(join(out11, "04_c1_inactivity.json"), "utf8"));
      assert.equal(c1.c1SkippedFailed, 1);
      assert.equal(c1.c1SkippedNonSwap, 1);
      assert.equal(c1.lastQualifyingSwap.signature, "sig_swap_3");
    } finally {
      await srv11.close();
      rmSync(out11, { recursive: true, force: true });
    }

    // 12. Inspection limit hit before finding swap -> UNVERIFIED
    const out12 = tempOutDir();
    const srv12 = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({
        mockMode: true,
        env: { MOCK_RPC_URL: srv12.url, D1_MAX_TX_INSPECT: "1" }, // only inspects sig_nonswap_liq_2
        outDir: out12,
        nowUnixSeconds: NOW_SEC,
      });
      assert.equal(res.summary.criteria.C1_inactivity, "UNVERIFIED");
    } finally {
      await srv12.close();
      rmSync(out12, { recursive: true, force: true });
    }

    // 13a. Missing blockTime with null getBlockTime -> UNVERIFIED
    const out13a = tempOutDir();
    const state13a = mock.createDefaultMockState(NOW_SEC);
    state13a.signatures[2].blockTime = null;
    state13a.transactions.sig_swap_3.blockTime = null;
    const srv13a = await mock.startMockRpcServer(state13a);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv13a.url }, outDir: out13a, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C1_inactivity, "UNVERIFIED");
    } finally {
      await srv13a.close();
      rmSync(out13a, { recursive: true, force: true });
    }

    // 13b. Transaction fetch failure -> UNVERIFIED
    const out13b = tempOutDir();
    const state13b = mock.createDefaultMockState(NOW_SEC);
    state13b.faults.getTransaction = [{ httpStatus: 200, jsonRpcError: { code: -32000, message: "tx pruned" } }];
    const srv13b = await mock.startMockRpcServer(state13b);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv13b.url }, outDir: out13b, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C1_inactivity, "UNVERIFIED");
    } finally {
      await srv13b.close();
      rmSync(out13b, { recursive: true, force: true });
    }
  });

  // 14. C2 remains UNVERIFIED without ORACLE-001 attestation + exact BigInt decline math
  test("14. C2 remains UNVERIFIED without ORACLE-001 attestation and uses exact BigInt decline math", async () => {
    assert.equal(
      harness.computeExactDeclineBps({ preCoin: 1_000n, prePc: 1_000_000n, curCoin: 1_000_000n, curPc: 100_000n }),
      9999n
    );
    const out = tempOutDir();
    const srv = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv.url }, outDir: out, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C2_launch_price, "UNVERIFIED");
      assert.equal(res.summary.criteria.C6_epoch_confirmation, "NOT EXECUTED");
    } finally {
      await srv.close();
      rmSync(out, { recursive: true, force: true });
    }
  });

  // 15, 16, 17. C5 absent tracker stays UNVERIFIED, invalid disc/PDA fails BLOCKED, custody mismatch fails BLOCKED
  test("15, 16, 17. C5 never passes on empty query alone; detects invalid TokenLock disc/PDA and custody mismatch", async () => {
    // 15. Absent tracker + 0 locks -> UNVERIFIED (not VERIFIED)
    const out15 = tempOutDir();
    const srv15 = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv15.url }, outDir: out15, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C5_uncx_locker, "UNVERIFIED");
    } finally {
      await srv15.close();
      rmSync(out15, { recursive: true, force: true });
    }

    // 16. Invalid discriminator -> BLOCKED
    const out16 = tempOutDir();
    const state16 = mock.createDefaultMockState(NOW_SEC);
    state16.uncxLocks = [await mock.buildMockUncxLock({ corruptDiscriminator: true })];
    const srv16 = await mock.startMockRpcServer(state16);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv16.url }, outDir: out16, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C5_uncx_locker, "BLOCKED");
    } finally {
      await srv16.close();
      rmSync(out16, { recursive: true, force: true });
    }

    // 16b. Wrong PDA address -> BLOCKED
    const out16b = tempOutDir();
    const state16b = mock.createDefaultMockState(NOW_SEC);
    state16b.uncxLocks = [await mock.buildMockUncxLock({ overridePubkey: mock.MOCK_HOLDER_1_ATA })];
    const srv16b = await mock.startMockRpcServer(state16b);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv16b.url }, outDir: out16b, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C5_uncx_locker, "BLOCKED");
    } finally {
      await srv16b.close();
      rmSync(out16b, { recursive: true, force: true });
    }

    // 17. Valid TokenLock whose locked amount matches zero enumerated LP holders -> BLOCKED custody mismatch
    const out17 = tempOutDir();
    const state17 = mock.createDefaultMockState(NOW_SEC);
    state17.uncxLocks = [await mock.buildMockUncxLock({ currentLockedAmount: 123_456n })];
    const srv17 = await mock.startMockRpcServer(state17);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv17.url }, outDir: out17, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C5_uncx_locker, "BLOCKED");
      const c5 = JSON.parse(readFileSync(join(out17, "06_c5_uncx_screening.json"), "utf8"));
      assert.equal(c5.custodyReconciled, false);
    } finally {
      await srv17.close();
      rmSync(out17, { recursive: true, force: true });
    }
  });

  // 18, 19, 20. HTTP 429 retry bounded & logged; non-retryable errors not retried; prohibited methods rejected
  test("18, 19, 20. HTTP 429 retries bounded; non-retryable errors not retried; prohibited RPC methods rejected", async () => {
    // 18. Single HTTP 429 on getTokenSupply recovers on attempt 2
    const out18 = tempOutDir();
    const state18 = mock.createDefaultMockState(NOW_SEC);
    state18.faults.getTokenSupply = [{ httpStatus: 429, jsonRpcError: { code: 429, message: "rate limited" } }];
    const srv18 = await mock.startMockRpcServer(state18);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv18.url }, outDir: out18, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.criteria.C4_lp_supply, "VERIFIED");
      const rpcLog = JSON.parse(readFileSync(join(out18, "08_rpc_log.json"), "utf8"));
      const supplyCalls = rpcLog.filter((e: { method: string }) => e.method === "getTokenSupply");
      assert.equal(supplyCalls.length, 2);
      assert.equal(supplyCalls[0].httpStatus, 429);
      assert.equal(supplyCalls[1].httpStatus, 200);
    } finally {
      await srv18.close();
      rmSync(out18, { recursive: true, force: true });
    }

    // 19. Non-retryable JSON-RPC error (HTTP 200 + body.error) & HTTP 400 are NOT retried
    const state19 = mock.createDefaultMockState(NOW_SEC);
    state19.faults.getGenesisHash = [{ httpStatus: 400, jsonRpcError: { code: -32600, message: "bad request" } }];
    const srv19 = await mock.startMockRpcServer(state19);
    try {
      const client = harness.createReadOnlyRpcClient({ endpoint: srv19.url, maxRetries: 3, retryBaseMs: 1 });
      await assert.rejects(() => client.call("getGenesisHash", [], "test:400"), /HTTP 400/);
      assert.equal(srv19.calls.length, 1, "HTTP 400 must not be retried");

      // 20. Prohibited write method rejected before any HTTP call
      await assert.rejects(() => client.call("sendTransaction", ["abc"], "test:prohibited"), /PROHIBITED_RPC_METHOD/);
      assert.equal(srv19.calls.length, 1, "prohibited RPC method must never hit network");
    } finally {
      await srv19.close();
    }
  });

  // 21. Deterministic evidence files and offline SHA-256 manifest verification (including tamper detection)
  test("21. detached SHA-256 manifest covers all evidence files including 00_summary.json and detects tampering", async () => {
    const out = tempOutDir();
    const srv = await mock.startMockRpcServer(mock.createDefaultMockState(NOW_SEC));
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv.url }, outDir: out, nowUnixSeconds: NOW_SEC });
      assert.ok(res.manifestFiles.includes("00_summary.json"));
      assert.ok(res.manifestFiles.includes("08_rpc_log.json"));
      assert.equal(res.manifestFiles.length, 9);

      const checkOk = harness.verifyDetachedManifest(out);
      assert.equal(checkOk.ok, true);
      assert.equal(checkOk.checked, 9);

      // Tamper with 00_summary.json and verify manifest check fails closed
      writeFileSync(join(out, "00_summary.json"), '{"tampered":true}\n', "utf8");
      const checkTampered = harness.verifyDetachedManifest(out);
      assert.equal(checkTampered.ok, false);
      assert.equal(checkTampered.failures.length, 1);
    } finally {
      await srv.close();
      rmSync(out, { recursive: true, force: true });
    }
  });

  // 22. Architecture boundary metadata & C4 strict > 1_000 raw default boundary (ADV-DS-04 parity)
  test("22. summary stamps normalized architecture scope and enforces strict > 1_000 raw C4 default boundary", async () => {
    const out = tempOutDir();
    const state = mock.createDefaultMockState(NOW_SEC);
    // Supply exactly equal to 1_000 raw must fail C4 under strict '>' (PROTOCOL_SPEC.md:362-364)
    state.lpSupply.amount = "1000";
    state.lpMintAcct.data.parsed.info.supply = "1000";
    state.lpHolders = [
      mock.buildMockTokenAccount({
        pubkey: mock.MOCK_HOLDER_1_ATA,
        authority: mock.MOCK_HOLDER_1_OWNER,
        mint: harness.D1_CONSTANTS.EXPECTED_LP_MINT,
        amount: "1000",
      }),
    ];
    const srv = await mock.startMockRpcServer(state);
    try {
      const res = await harness.runD1Verification({ mockMode: true, env: { MOCK_RPC_URL: srv.url }, outDir: out, nowUnixSeconds: NOW_SEC });
      assert.equal(res.summary.architecture.chainId, "solana:mainnet-beta");
      assert.equal(res.summary.architecture.protocolAdapter, "raydium-amm-v4");
      assert.equal(res.summary.architecture.lockerAdapter, "uncx-raydium-v4");
      assert.equal(res.summary.architecture.eligibilityProfile, "solana-m1-v1");
      assert.equal(res.summary.metrics.lpSupplyReconciled, true);
      assert.equal(res.summary.metrics.c4NotFullyBurned, true);
      assert.equal(res.summary.metrics.c4Exceeds1000Raw, false);
      assert.equal(res.summary.criteria.C4_lp_supply, "BLOCKED");
    } finally {
      await srv.close();
      rmSync(out, { recursive: true, force: true });
    }
  });
});

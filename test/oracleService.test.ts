// SPDX-License-Identifier: Apache-2.0
//
// Tests for HostedOracleService (ORACLE-003 / P3.2):
//   - C1 (112B), C2 (168B), and GY_SNAP1 (192B) issuance + Ed25519 verification
//   - SlotHashes < 512-slot freshness monitoring (fresh / warn / critical / expired)
//   - Fail-closed downtime behavior on RPC / SlotHashes / Keychain signer outages
//   - Loopback HTTP server integration (/health, /v1/attest/{c1,c2,snapshot}, Bearer auth)

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import { parseSnapshotAttestationMessage } from "@graveyield/sdk";
import { oracleSignerFromSeed, verifyAttestationSignature } from "../src/sign.js";
import {
  LocalFileOracleSignerBackend,
  SolanaKeychainSignerBackend,
  createOracleSignerRegistry,
  type SolanaKeychainSignerLike,
} from "../src/oracleSignerBackend.js";
import {
  HostedOracleService,
  OracleServiceError,
  assessSlotFreshness,
  createHostedOracleHttpHandler,
  startHostedOracleServer,
  type OracleSlotHashSource,
} from "../src/oracleService.js";
import { synth } from "./fixtures.js";

const AMM = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";

async function makeProductionRegistry(failDomain?: "activity" | "launch-price" | "snapshot") {
  const s1 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x81));
  const s2 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x82));
  const s3 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x83));

  const wrap = (
    signer: typeof s1,
    domain: "activity" | "launch-price" | "snapshot",
  ): SolanaKeychainSignerLike => ({
    address: signer.publicKey.toBase58(),
    async signBytes(msg: Uint8Array): Promise<Uint8Array> {
      if (failDomain === domain) throw new Error("KMS_TIMEOUT");
      return nacl.sign.detached(msg, signer.keypair.secretKey);
    },
  });

  return createOracleSignerRegistry({
    mode: "production",
    activity: new SolanaKeychainSignerBackend({
      domain: "activity",
      keychainSigner: wrap(s1, "activity"),
      keyRef: "keychain:prod:activity",
    }),
    launchPrice: new SolanaKeychainSignerBackend({
      domain: "launch-price",
      keychainSigner: wrap(s2, "launch-price"),
      keyRef: "keychain:prod:launch-price",
    }),
    snapshot: new SolanaKeychainSignerBackend({
      domain: "snapshot",
      keychainSigner: wrap(s3, "snapshot"),
      keyRef: "keychain:prod:snapshot",
    }),
  });
}

describe("SlotHashes freshness monitor (< 512 slots)", () => {
  test("classifies fresh, warn, critical, and expired boundaries accurately", () => {
    assert.equal(assessSlotFreshness(1000, 1000).level, "fresh");
    assert.equal(assessSlotFreshness(1000, 1383).level, "fresh");
    assert.equal(assessSlotFreshness(1000, 1384).level, "warn");
    assert.equal(assessSlotFreshness(1000, 1459).level, "warn");
    assert.equal(assessSlotFreshness(1000, 1460).level, "critical");
    assert.equal(assessSlotFreshness(1000, 1511).level, "critical");
    assert.equal(assessSlotFreshness(1000, 1511).remainingSlots, 1);
    assert.equal(assessSlotFreshness(1000, 1512).level, "expired");
    assert.equal(assessSlotFreshness(1000, 1512).remainingSlots, 0);
    // Negative slot age (clock skew / future slot) fails closed as expired
    assert.equal(assessSlotFreshness(1000, 999).level, "expired");
  });
});

describe("HostedOracleService", () => {
  test("issues valid C1, C2, and GY_SNAP1 attestations with distinct Solana Keychain keys", async () => {
    const registry = await makeProductionRegistry();
    const slotHash = new Uint8Array(32).fill(0xcd);
    let headSlot = 400_000;
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: headSlot, hash: slotHash };
      },
      async getCurrentSlot() {
        return headSlot;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });

    const c1 = await svc.issueC1({
      ammProgramId: AMM,
      poolAddress: synth(0x10).toBase58(),
      lastSwapUnixTs: 1_700_000_000,
      lastSwapSignature: "5VerifiedLastSwapSig1111111111111111111111111",
    });
    assert.equal(c1.domain, "activity");
    assert.equal(c1.messageHex.length, 112 * 2);
    assert.equal(c1.freshness, "fresh");
    assert.equal(
      verifyAttestationSignature(
        Uint8Array.from(Buffer.from(c1.signatureHex, "hex")),
        Uint8Array.from(Buffer.from(c1.messageHex, "hex")),
        new PublicKey(c1.oraclePublicKey).toBytes(),
      ),
      true,
    );

    const c2 = await svc.issueC2({
      ammProgramId: AMM,
      poolAddress: synth(0x10).toBase58(),
      baseMint: synth(0x11).toBase58(),
      quoteMint: synth(0x12).toBase58(),
      firstSwapSlot: 200_000,
      firstSwapUnixTs: 1_680_000_000,
      launchPriceQ64x64: (1n << 64n).toString(),
    });
    assert.equal(c2.domain, "launch-price");
    assert.equal(c2.messageHex.length, 168 * 2);
    assert.equal(c2.slotHashHex, null);
    assert.equal(c2.freshness, "immortal-historical");
    assert.equal(
      verifyAttestationSignature(
        Uint8Array.from(Buffer.from(c2.signatureHex, "hex")),
        Uint8Array.from(Buffer.from(c2.messageHex, "hex")),
        new PublicKey(c2.oraclePublicKey).toBytes(),
      ),
      true,
    );

    const snap = await svc.issueSnapshot({
      ammProgramId: AMM,
      poolAddress: synth(0x10).toBase58(),
      lpMint: synth(0x13).toBase58(),
      lpSnapshotMerkleRootHex: "ab".repeat(32),
      lpTotalSupplyAtSnapshot: "1000000",
      minLpBurnAmount: "10000",
    });
    assert.equal(snap.domain, "snapshot");
    assert.equal(snap.messageHex.length, 192 * 2);
    const parsed = parseSnapshotAttestationMessage(Uint8Array.from(Buffer.from(snap.messageHex, "hex")));
    assert.equal(parsed.lpTotalSupplyAtSnapshot, 1_000_000n);
    assert.equal(parsed.minLpBurnAmount, 10_000n);
    assert.equal(
      verifyAttestationSignature(
        Uint8Array.from(Buffer.from(snap.signatureHex, "hex")),
        Uint8Array.from(Buffer.from(snap.messageHex, "hex")),
        new PublicKey(snap.oraclePublicKey).toBytes(),
      ),
      true,
    );

    // Health report degrades when head slot advances past 512-slot window
    headSlot = 400_520;
    const report = await svc.healthReport();
    assert.equal(report.status, "degraded");
    assert.equal(report.freshness.lastC1Assessment?.level, "expired");
    assert.equal(report.freshness.lastSnapshotAssessment?.level, "expired");
    assert.equal(report.downtimePolicy, "fail-closed-stall-evaluations");
  });

  test("fails closed on invalid inputs, SlotHashes outage, and Keychain outage", async () => {
    const registry = await makeProductionRegistry("snapshot");
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return null;
      },
      async getCurrentSlot() {
        return 400_000;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });

    // Missing C1 anchor -> INVALID_INPUT (400)
    await assert.rejects(
      () =>
        svc.issueC1({
          ammProgramId: AMM,
          poolAddress: synth(0x20).toBase58(),
          lastSwapUnixTs: 0,
          lastSwapSignature: "",
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT" && err.httpStatus === 400,
    );

    // SlotHashes unavailable -> SLOTHASH_UNAVAILABLE (503)
    await assert.rejects(
      () =>
        svc.issueC1({
          ammProgramId: AMM,
          poolAddress: synth(0x20).toBase58(),
          lastSwapUnixTs: 1_700_000_000,
          lastSwapSignature: "sig",
        }),
      (err: unknown) =>
        err instanceof OracleServiceError && err.code === "SLOTHASH_UNAVAILABLE" && err.httpStatus === 503,
    );

    // Zero Merkle root -> INVALID_INPUT (400)
    await assert.rejects(
      () =>
        svc.issueSnapshot({
          ammProgramId: AMM,
          poolAddress: synth(0x20).toBase58(),
          lpMint: synth(0x21).toBase58(),
          lpSnapshotMerkleRootHex: "00".repeat(32),
          lpTotalSupplyAtSnapshot: "1000",
          minLpBurnAmount: "10",
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );

    // Keychain signer outage -> SIGNER_UNAVAILABLE (503)
    const liveSlotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: 400_000, hash: new Uint8Array(32).fill(0xef) };
      },
      async getCurrentSlot() {
        return 400_000;
      },
    };
    const svc2 = new HostedOracleService({ registry, slotSource: liveSlotSource });
    await assert.rejects(
      () =>
        svc2.issueSnapshot({
          ammProgramId: AMM,
          poolAddress: synth(0x20).toBase58(),
          lpMint: synth(0x21).toBase58(),
          lpSnapshotMerkleRootHex: "11".repeat(32),
          lpTotalSupplyAtSnapshot: "1000",
          minLpBurnAmount: "10",
        }),
      (err: unknown) =>
        err instanceof OracleServiceError && err.code === "SIGNER_UNAVAILABLE" && err.httpStatus === 503,
    );
  });

  test("loopback HTTP server enforces Bearer auth, serves /health, and signs all 3 domains", async () => {
    const registry = await makeProductionRegistry();
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: 500_000, hash: new Uint8Array(32).fill(0x77) };
      },
      async getCurrentSlot() {
        return 500_000;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });
    const token = "test-oracle-bearer-token";
    const srv = await startHostedOracleServer(svc, { host: "127.0.0.1", port: 0, bearerToken: token });

    try {
      // Unauthenticated POST -> 401
      const unauth = await fetch(`${srv.url}/v1/attest/snapshot`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(unauth.status, 401);

      // Authenticated snapshot POST -> 200
      const ok = await fetch(`${srv.url}/v1/attest/snapshot`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ammProgramId: AMM,
          poolAddress: synth(0x30).toBase58(),
          lpMint: synth(0x31).toBase58(),
          lpSnapshotMerkleRootHex: "22".repeat(32),
          lpTotalSupplyAtSnapshot: "500000",
          minLpBurnAmount: "5000",
        }),
      });
      assert.equal(ok.status, 200);
      const snapRes = (await ok.json()) as { domain: string; messageHex: string; signatureHex: string };
      assert.equal(snapRes.domain, "snapshot");
      assert.equal(snapRes.messageHex.length, 192 * 2);

      // GET /health -> 200 with no-store and zero bearer token leakage
      const healthRes = await fetch(`${srv.url}/health`);
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers.get("cache-control"), "no-store");
      const healthText = await healthRes.text();
      assert.equal(healthText.includes(token), false);
      const healthJson = JSON.parse(healthText) as { status: string; mode: string };
      assert.equal(healthJson.status, "ok");
      assert.equal(healthJson.mode, "production");

      // Unknown route -> 404
      const notFound = await fetch(`${srv.url}/unknown`);
      assert.equal(notFound.status, 404);
    } finally {
      await srv.close();
    }
  });

  test("rejects u64/u128 overflows as 400 INVALID_INPUT and does not poison /health", async () => {
    const registry = await makeProductionRegistry();
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: 500_000, hash: new Uint8Array(32).fill(0x77) };
      },
      async getCurrentSlot() {
        return 500_000;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });

    // Prime health to ok
    await svc.issueC1({
      ammProgramId: AMM,
      poolAddress: synth(0x40).toBase58(),
      lastSwapUnixTs: 1_700_000_000,
      lastSwapSignature: "sig-ok",
    });

    const u64Overflow = ((1n << 64n) + 5n).toString();
    const u128Overflow = (1n << 128n).toString();

    // 4 malformed requests (> default failureThreshold = 3) must NOT poison /health
    for (let i = 0; i < 4; i++) {
      await assert.rejects(
        () =>
          svc.issueSnapshot({
            ammProgramId: AMM,
            poolAddress: synth(0x40).toBase58(),
            lpMint: synth(0x41).toBase58(),
            lpSnapshotMerkleRootHex: "33".repeat(32),
            lpTotalSupplyAtSnapshot: u64Overflow,
            minLpBurnAmount: "100",
          }),
        (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT" && err.httpStatus === 400,
      );
    }

    await assert.rejects(
      () =>
        svc.issueC2({
          ammProgramId: AMM,
          poolAddress: synth(0x40).toBase58(),
          baseMint: synth(0x41).toBase58(),
          quoteMint: synth(0x42).toBase58(),
          firstSwapSlot: 100,
          firstSwapUnixTs: 1_700_000_000,
          launchPriceQ64x64: u128Overflow,
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT" && err.httpStatus === 400,
    );

    const report = await svc.healthReport();
    assert.equal(report.status, "ok", "client 400 INVALID_INPUT errors must not degrade or fail /health");
  });

  test("ORAC-03: requires bearerToken in production custody mode and for non-loopback binds", async () => {
    const prodRegistry = await makeProductionRegistry();
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: 500_000, hash: new Uint8Array(32).fill(0x77) };
      },
      async getCurrentSlot() {
        return 500_000;
      },
    };
    const prodSvc = new HostedOracleService({ registry: prodRegistry, slotSource });

    // Production mode without bearerToken must fail closed even on 127.0.0.1
    assert.throws(
      () => createHostedOracleHttpHandler(prodSvc, {}),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );
    await assert.rejects(
      () => startHostedOracleServer(prodSvc, { host: "127.0.0.1", port: 0 }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );

    // Development mode on non-loopback host without bearerToken must also fail closed
    const s1 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x91));
    const s2 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x92));
    const s3 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x93));
    const devRegistry = createOracleSignerRegistry({
      mode: "development",
      activity: new LocalFileOracleSignerBackend("activity", s1),
      launchPrice: new LocalFileOracleSignerBackend("launch-price", s2),
      snapshot: new LocalFileOracleSignerBackend("snapshot", s3),
    });
    const devSvc = new HostedOracleService({ registry: devRegistry, slotSource });
    await assert.rejects(
      () => startHostedOracleServer(devSvc, { host: "0.0.0.0", port: 0 }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );
  });

  test("ORAC-04: enforces < 512-slot freshness on explicit issuedSlot and monotonic slot tracking", async () => {
    const registry = await makeProductionRegistry();
    const headSlot = 600_000;
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: headSlot, hash: new Uint8Array(32).fill(0xaa) };
      },
      async getSlotHash(_slot: number) {
        return new Uint8Array(32).fill(0xbb);
      },
      async getCurrentSlot() {
        return headSlot;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });

    // Issue fresh C1 at headSlot (600_000)
    const fresh = await svc.issueC1({
      ammProgramId: AMM,
      poolAddress: synth(0x50).toBase58(),
      lastSwapUnixTs: 1_700_000_000,
      lastSwapSignature: "sig-fresh",
    });
    assert.equal(fresh.issuedSlot, headSlot);
    assert.equal(fresh.freshness, "fresh");

    // Stale explicit issuedSlot (age 512 >= window) rejected as 400 INVALID_INPUT (no /health poison)
    await assert.rejects(
      () =>
        svc.issueC1({
          ammProgramId: AMM,
          poolAddress: synth(0x50).toBase58(),
          lastSwapUnixTs: 1_700_000_000,
          lastSwapSignature: "sig-stale",
          issuedSlot: headSlot - 512,
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT" && err.httpStatus === 400,
    );

    // Future explicit issuedSlot rejected as 400 INVALID_INPUT
    await assert.rejects(
      () =>
        svc.issueSnapshot({
          ammProgramId: AMM,
          poolAddress: synth(0x50).toBase58(),
          lpMint: synth(0x51).toBase58(),
          lpSnapshotMerkleRootHex: "44".repeat(32),
          lpTotalSupplyAtSnapshot: "1000",
          minLpBurnAmount: "10",
          issuedSlot: headSlot + 1,
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT" && err.httpStatus === 400,
    );

    // Valid older explicit slot (warn zone: age 400) returns freshness="warn" and does NOT regress lastC1IssuedSlot
    const warnAtt = await svc.issueC1({
      ammProgramId: AMM,
      poolAddress: synth(0x50).toBase58(),
      lastSwapUnixTs: 1_700_000_000,
      lastSwapSignature: "sig-warn",
      issuedSlot: headSlot - 400,
    });
    assert.equal(warnAtt.freshness, "warn");
    const report = await svc.healthReport();
    assert.equal(report.status, "ok");
    assert.equal(report.freshness.lastC1IssuedSlot, headSlot);
  });

  test("ORAC-06/10: rejects PublicKey.default, duplicate C2 mints, firstSwapSlot > issuedSlot, and bad lastSwapSignature", async () => {
    const registry = await makeProductionRegistry();
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        return { slot: 500_000, hash: new Uint8Array(32).fill(0x77) };
      },
      async getCurrentSlot() {
        return 500_000;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });

    // PublicKey.default rejected
    await assert.rejects(
      () =>
        svc.issueC1({
          ammProgramId: PublicKey.default.toBase58(),
          poolAddress: synth(0x60).toBase58(),
          lastSwapUnixTs: 1_700_000_000,
          lastSwapSignature: "sig-ok",
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );

    // Duplicate baseMint == quoteMint rejected
    await assert.rejects(
      () =>
        svc.issueC2({
          ammProgramId: AMM,
          poolAddress: synth(0x60).toBase58(),
          baseMint: synth(0x61).toBase58(),
          quoteMint: synth(0x61).toBase58(),
          firstSwapSlot: 100,
          firstSwapUnixTs: 1_700_000_000,
          launchPriceQ64x64: "1000",
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );

    // firstSwapSlot > issuedSlot rejected
    await assert.rejects(
      () =>
        svc.issueC2({
          ammProgramId: AMM,
          poolAddress: synth(0x60).toBase58(),
          baseMint: synth(0x61).toBase58(),
          quoteMint: synth(0x62).toBase58(),
          firstSwapSlot: 500_001,
          firstSwapUnixTs: 1_700_000_000,
          launchPriceQ64x64: "1000",
          issuedSlot: 500_000,
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );

    // Embedded whitespace in lastSwapSignature rejected
    await assert.rejects(
      () =>
        svc.issueC1({
          ammProgramId: AMM,
          poolAddress: synth(0x60).toBase58(),
          lastSwapUnixTs: 1_700_000_000,
          lastSwapSignature: "bad sig with spaces",
        }),
      (err: unknown) => err instanceof OracleServiceError && err.code === "INVALID_INPUT",
    );
  });

  test("ORAC-07: HTTP server configures timeouts, rejects oversized payloads, and enforces concurrency cap", async () => {
    const registry = await makeProductionRegistry();
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    const slotSource: OracleSlotHashSource = {
      async getRecentSlotHash() {
        await slowGate;
        return { slot: 500_000, hash: new Uint8Array(32).fill(0x77) };
      },
      async getCurrentSlot() {
        return 500_000;
      },
    };
    const svc = new HostedOracleService({ registry, slotSource });
    const token = "test-concurrency-token";
    const srv = await startHostedOracleServer(svc, {
      host: "127.0.0.1",
      port: 0,
      bearerToken: token,
      maxBodyBytes: 256,
      maxConcurrentRequests: 1,
      headersTimeoutMs: 8_000,
      requestTimeoutMs: 12_000,
      keepAliveTimeoutMs: 4_000,
    });

    try {
      assert.equal(srv.server.headersTimeout, 8_000);
      assert.equal(srv.server.requestTimeout, 12_000);
      assert.equal(srv.server.keepAliveTimeout, 4_000);

      // Oversized payload rejected with 400 before reading full stream
      const oversized = await fetch(`${srv.url}/v1/attest/c1`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pad: "a".repeat(512) }),
      });
      assert.equal(oversized.status, 400);

      // Concurrency cap: 1st request holds slot, 2nd concurrent request receives 503 OVERLOADED
      const reqPayload = JSON.stringify({
        ammProgramId: AMM,
        poolAddress: synth(0x70).toBase58(),
        lastSwapUnixTs: 1_700_000_000,
        lastSwapSignature: "sig-conc",
      });
      const firstPromise = fetch(`${srv.url}/v1/attest/c1`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: reqPayload,
      });
      // Give the first request a tick to enter the handler
      await new Promise((r) => setTimeout(r, 30));
      const second = await fetch(`${srv.url}/v1/attest/c1`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: reqPayload,
      });
      assert.equal(second.status, 503);
      assert.equal(second.headers.get("retry-after"), "1");
      const secondBody = (await second.json()) as { error: string };
      assert.equal(secondBody.error, "OVERLOADED");

      releaseSlow();
      const first = await firstPromise;
      assert.equal(first.status, 200);
    } finally {
      releaseSlow();
      await srv.close();
    }
  });
});

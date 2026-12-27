// SPDX-License-Identifier: Apache-2.0
//
// Tests for P3.2 / ORACLE-003 pluggable OracleSignerBackend, Solana Keychain
// adapter, GY_SNAP1 192-byte snapshot signing, strict 3-key separation, and
// production custody enforcement (zero raw private keys on host disk).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import {
  buildAttestationMessage,
  buildLaunchPriceMessage,
  buildSnapshotAttestationMessage,
} from "@graveyield/sdk";
import {
  oracleSignerFromSeed,
  signSnapshotMessage,
  verifyAttestationSignature,
  type OracleSigner,
} from "../src/sign.js";
import {
  LocalFileOracleSignerBackend,
  OracleCustodyPolicyError,
  OracleKeySeparationError,
  OracleSignerBackendError,
  SolanaKeychainSignerBackend,
  createOracleSignerRegistry,
  createSolanaKeychainHttpTransport,
  type SolanaKeychainSignerLike,
} from "../src/oracleSignerBackend.js";
import { synth } from "./fixtures.js";

const AMM = new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");

function makeKeychainMock(
  signer: OracleSigner,
  mode: "signMessages" | "signBytes" = "signMessages",
): SolanaKeychainSignerLike {
  const address = signer.publicKey.toBase58();
  if (mode === "signBytes") {
    return {
      address,
      async signBytes(msg: Uint8Array): Promise<Uint8Array> {
        return nacl.sign.detached(msg, signer.keypair.secretKey);
      },
    };
  }
  return {
    address,
    async signMessages(messages) {
      return messages.map((m) => ({
        [address]: nacl.sign.detached(m.content, signer.keypair.secretKey),
      }));
    },
  };
}

function makeSnapshotMsg(): Uint8Array {
  return buildSnapshotAttestationMessage({
    ammProgramId: AMM,
    poolAddress: synth(0xb1),
    lpMint: synth(0xb2),
    lpSnapshotMerkleRoot: new Uint8Array(32).fill(0x55),
    lpTotalSupplyAtSnapshot: 1_000_000n,
    minLpBurnAmount: 10_000n,
    issuedSlot: 310_000_123,
    slotHash: new Uint8Array(32).fill(0x99),
  });
}

describe("GY_SNAP1 192-byte snapshot signing", () => {
  test("signs valid 192-byte GY_SNAP1 message and rejects wrong length or domain tag", async () => {
    const signer = await oracleSignerFromSeed(new Uint8Array(32).fill(0x31));
    const msg = makeSnapshotMsg();
    const sig = signSnapshotMessage(signer, msg);
    assert.equal(sig.length, 64);
    assert.equal(verifyAttestationSignature(sig, msg, signer.publicKey.toBytes()), true);

    // Reject wrong lengths (C1 112B, C2 168B)
    const c1 = buildAttestationMessage({
      ammProgramId: AMM,
      poolAddress: synth(0xb1),
      lastSwapUnixTs: 1_700_000_000,
      issuedSlot: 100,
      slotHash: new Uint8Array(32).fill(1),
    });
    assert.throws(() => signSnapshotMessage(signer, c1), /192 bytes/);

    // Reject 192-byte payload with corrupted domain tag
    const badTag = new Uint8Array(msg);
    badTag[0] = 0x00;
    assert.throws(() => signSnapshotMessage(signer, badTag), /domain tag mismatch/);
  });
});

describe("SolanaKeychainSignerBackend & OracleSignerRegistry", () => {
  test("supports Solana Keychain signMessages and signBytes with Ed25519 self-verification", async () => {
    const s1 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x11));
    const s2 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x22));
    const s3 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x33));

    const activity = new SolanaKeychainSignerBackend({
      domain: "activity",
      keychainSigner: makeKeychainMock(s1, "signMessages"),
      keyRef: "keychain:aws-kms:graveyield-activity-v1",
      expectedPublicKey: s1.publicKey,
    });
    const launchPrice = new SolanaKeychainSignerBackend({
      domain: "launch-price",
      keychainSigner: makeKeychainMock(s2, "signBytes"),
      keyRef: "keychain:aws-kms:graveyield-launch-price-v1",
      expectedPublicKey: s2.publicKey,
    });
    const snapshot = new SolanaKeychainSignerBackend({
      domain: "snapshot",
      keychainSigner: makeKeychainMock(s3, "signMessages"),
      keyRef: "keychain:aws-kms:graveyield-snapshot-v1",
      expectedPublicKey: s3.publicKey,
    });

    const registry = createOracleSignerRegistry({
      mode: "production",
      activity,
      launchPrice,
      snapshot,
    });

    const c1Msg = buildAttestationMessage({
      ammProgramId: AMM,
      poolAddress: synth(0x01),
      lastSwapUnixTs: 1_700_000_000,
      issuedSlot: 500_000,
      slotHash: new Uint8Array(32).fill(0xaa),
    });
    const c2Msg = buildLaunchPriceMessage({
      ammProgramId: AMM,
      poolAddress: synth(0x01),
      baseMint: synth(0x02),
      quoteMint: synth(0x03),
      firstSwapSlot: 123_456,
      firstSwapUnixTs: 1_690_000_000,
      launchPriceQ64x64: 1n << 64n,
      issuedSlot: 500_000,
    });
    const snapMsg = makeSnapshotMsg();

    const sig1 = await registry.activity.signMessage(c1Msg);
    const sig2 = await registry.launchPrice.signMessage(c2Msg);
    const sig3 = await registry.snapshot.signMessage(snapMsg);

    assert.equal(verifyAttestationSignature(sig1, c1Msg, s1.publicKey.toBytes()), true);
    assert.equal(verifyAttestationSignature(sig2, c2Msg, s2.publicKey.toBytes()), true);
    assert.equal(verifyAttestationSignature(sig3, snapMsg, s3.publicKey.toBytes()), true);

    // Cross-domain signing must fail closed
    await assert.rejects(() => registry.activity.signMessage(c2Msg), OracleSignerBackendError);
    await assert.rejects(() => registry.launchPrice.signMessage(snapMsg), OracleSignerBackendError);
    await assert.rejects(() => registry.snapshot.signMessage(c1Msg), OracleSignerBackendError);

    const summaries = registry.publicSummaries();
    assert.equal(summaries.activity.backend, "solana-keychain");
    assert.equal(summaries["launch-price"].keyRef, "keychain:aws-kms:graveyield-launch-price-v1");
    assert.equal(summaries.snapshot.publicKey, s3.publicKey.toBase58());
  });

  test("production custody policy rejects local-file backend", async () => {
    const s1 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x41));
    const s2 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x42));
    const s3 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x43));

    assert.throws(
      () =>
        createOracleSignerRegistry({
          mode: "production",
          activity: new LocalFileOracleSignerBackend("activity", s1),
          launchPrice: new SolanaKeychainSignerBackend({
            domain: "launch-price",
            keychainSigner: makeKeychainMock(s2),
            keyRef: "keychain:c2",
          }),
          snapshot: new SolanaKeychainSignerBackend({
            domain: "snapshot",
            keychainSigner: makeKeychainMock(s3),
            keyRef: "keychain:snap",
          }),
        }),
      OracleCustodyPolicyError,
    );
  });

  test("strict 3-key separation rejects duplicate keys across any pair of domains", async () => {
    const s1 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x51));
    const s2 = await oracleSignerFromSeed(new Uint8Array(32).fill(0x52));

    assert.throws(
      () =>
        createOracleSignerRegistry({
          mode: "development",
          activity: new LocalFileOracleSignerBackend("activity", s1),
          launchPrice: new LocalFileOracleSignerBackend("launch-price", s1),
          snapshot: new LocalFileOracleSignerBackend("snapshot", s2),
        }),
      OracleKeySeparationError,
    );

    assert.throws(
      () =>
        createOracleSignerRegistry({
          mode: "development",
          activity: new LocalFileOracleSignerBackend("activity", s1),
          launchPrice: new LocalFileOracleSignerBackend("launch-price", s2),
          snapshot: new LocalFileOracleSignerBackend("snapshot", s2),
        }),
      OracleKeySeparationError,
    );
  });

  test("fails closed when remote Solana Keychain returns signature from wrong key", async () => {
    const expected = await oracleSignerFromSeed(new Uint8Array(32).fill(0x61));
    const wrong = await oracleSignerFromSeed(new Uint8Array(32).fill(0x62));

    const misconfigured: SolanaKeychainSignerLike = {
      address: expected.publicKey.toBase58(),
      async signBytes(msg) {
        return nacl.sign.detached(msg, wrong.keypair.secretKey);
      },
    };
    const backend = new SolanaKeychainSignerBackend({
      domain: "snapshot",
      keychainSigner: misconfigured,
      keyRef: "keychain:misconfigured",
    });

    await assert.rejects(
      () => backend.signMessage(makeSnapshotMsg()),
      (err: unknown) =>
        err instanceof OracleSignerBackendError && err.code === "SIGNATURE_VERIFICATION_FAILED",
    );
  });

  test("HTTP Keychain transport enforces HTTPS for non-loopback hosts and never leaks authToken", async () => {
    const signer = await oracleSignerFromSeed(new Uint8Array(32).fill(0x71));
    const secretToken = "kc_live_super_secret_token_999";

    assert.throws(
      () =>
        createSolanaKeychainHttpTransport({
          endpoint: "http://keychain.example.com/sign",
          keyId: "k1",
          expectedPublicKey: signer.publicKey.toBase58(),
          authToken: secretToken,
        }),
      /HTTPS/,
    );

    // Failing remote HTTP transport must not leak authToken in error messages
    const failingTransport = createSolanaKeychainHttpTransport({
      endpoint: "https://keychain.example.com/sign",
      keyId: "k1",
      expectedPublicKey: signer.publicKey.toBase58(),
      authToken: secretToken,
      fetchImpl: async () => new Response("upstream down", { status: 503 }),
    });
    const backend = new SolanaKeychainSignerBackend({
      domain: "snapshot",
      keychainSigner: failingTransport,
      keyRef: "keychain:https:k1",
    });

    await assert.rejects(
      () => backend.signMessage(makeSnapshotMsg()),
      (err: unknown) => {
        assert.ok(err instanceof OracleSignerBackendError);
        assert.equal(err.code, "SIGNER_UNAVAILABLE");
        assert.equal(err.message.includes(secretToken), false);
        return true;
      },
    );
  });

  test("ORAC-01/02/06/10: HTTP Keychain transport sets redirect=error, caps response body <= 16 KiB, rejects PublicKey.default and bad config", async () => {
    const signer = await oracleSignerFromSeed(new Uint8Array(32).fill(0x72));

    // ORAC-06: reject PublicKey.default in SolanaKeychainSignerBackend and HTTP transport
    assert.throws(
      () =>
        new SolanaKeychainSignerBackend({
          domain: "snapshot",
          keychainSigner: {
            address: PublicKey.default.toBase58(),
            async signBytes() {
              return new Uint8Array(64);
            },
          },
          keyRef: "keychain:default-pk",
        }),
      (err: unknown) => err instanceof OracleSignerBackendError && err.code === "INVALID_CONFIGURATION",
    );
    assert.throws(
      () =>
        createSolanaKeychainHttpTransport({
          endpoint: "https://keychain.example.com/sign",
          keyId: "k1",
          expectedPublicKey: PublicKey.default.toBase58(),
        }),
      (err: unknown) => err instanceof OracleSignerBackendError && err.code === "INVALID_CONFIGURATION",
    );

    // ORAC-10: reject blank keyId and non-positive timeoutMs
    assert.throws(
      () =>
        createSolanaKeychainHttpTransport({
          endpoint: "https://keychain.example.com/sign",
          keyId: "   ",
          expectedPublicKey: signer.publicKey.toBase58(),
        }),
      (err: unknown) => err instanceof OracleSignerBackendError && err.code === "INVALID_CONFIGURATION",
    );
    assert.throws(
      () =>
        createSolanaKeychainHttpTransport({
          endpoint: "https://keychain.example.com/sign",
          keyId: "k1",
          expectedPublicKey: signer.publicKey.toBase58(),
          timeoutMs: 0,
        }),
      (err: unknown) => err instanceof OracleSignerBackendError && err.code === "INVALID_CONFIGURATION",
    );

    // ORAC-01: verify redirect: "error" is passed to fetchImpl
    let seenRedirect: string | undefined;
    const okTransport = createSolanaKeychainHttpTransport({
      endpoint: "https://keychain.example.com/sign",
      keyId: "k1",
      expectedPublicKey: signer.publicKey.toBase58(),
      authToken: "kc_test_token",
      fetchImpl: async (_input, init) => {
        seenRedirect = init?.redirect;
        const parsedBody = JSON.parse(String(init?.body ?? "{}")) as { messageBase64: string };
        const msg = Uint8Array.from(Buffer.from(parsedBody.messageBase64, "base64"));
        const sig = nacl.sign.detached(msg, signer.keypair.secretKey);
        return new Response(JSON.stringify({ signatureBase64: Buffer.from(sig).toString("base64") }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });
    const okBackend = new SolanaKeychainSignerBackend({
      domain: "snapshot",
      keychainSigner: okTransport,
      keyRef: "keychain:https:ok",
    });
    const sig = await okBackend.signMessage(makeSnapshotMsg());
    assert.equal(sig.length, 64);
    assert.equal(seenRedirect, "error");

    // ORAC-02: reject response body > 16 KiB (both via content-length and streaming)
    const oversizedTransport = createSolanaKeychainHttpTransport({
      endpoint: "https://keychain.example.com/sign",
      keyId: "k1",
      expectedPublicKey: signer.publicKey.toBase58(),
      authToken: "kc_test_token",
      fetchImpl: async () =>
        new Response("x".repeat(20_000), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    const oversizedBackend = new SolanaKeychainSignerBackend({
      domain: "snapshot",
      keychainSigner: oversizedTransport,
      keyRef: "keychain:https:oversized",
    });
    await assert.rejects(
      () => oversizedBackend.signMessage(makeSnapshotMsg()),
      (err: unknown) => err instanceof OracleSignerBackendError && err.code === "SIGNER_UNAVAILABLE",
    );
  });
});

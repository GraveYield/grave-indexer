// SPDX-License-Identifier: Apache-2.0
//
// Verifier tests — the full off-chain verification matrix against a
// mocked RPC. The check order mirrors the on-chain path; every expected
// rejection names its on-chain analogue (6025/6026/6027/6028/6029/6030)
// or the operator-side journal. The mock serves a canonical SlotHashes
// sysvar account — the SAME source the default resolver reads and the
// on-chain verifier checks — so the 6030 analogue is tested against the
// sysvar, never against a getBlock mock (finding F1: the two sources
// diverge on agave 3.x).

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PublicKey, SYSVAR_SLOT_HASHES_PUBKEY, type Connection } from "@solana/web3.js";
import { SYSVAR_PROGRAM_ID, scannerProtocolConfigPda } from "@graveyield/sdk";
import {
  buildEvidenceBundle,
  buildEvidenceMessage,
  type EvidenceBundle,
} from "../src/evidence.js";
import { generateDisposableOracleSigner, signAttestationMessage } from "../src/sign.js";
import { verifyEvidenceBundle, summarizeVerifyResult, type VerificationCheckId } from "../src/verify.js";
import { ReplayJournal } from "../src/journal.js";
import { synth, testOracle } from "./fixtures.js";

const AMM = new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
const SCANNER = new PublicKey("EFJpKtWx5gDnc4Hh6GEEgPLUrPh377E4Nfic8jsJAQJL");

// Mock chain state: current slot 5_000_000; the SlotHashes sysvar holds
// the newest 512 entries with deterministic per-slot hashes (sha-like
// filler). Bundle attestations are issued against these same hashes.
const NOW_SLOT = 5_000_000;
const NOW_UNIX = 1_760_000_000;
const SLOT_HASH_WINDOW = 512;

function mockBlockhash(slot: number): Uint8Array {
  const h = new Uint8Array(32);
  for (let i = 0; i < 32; i++) h[i] = (slot + i * 31) & 0xff;
  return h;
}

/** Serialize SlotHashes sysvar data: u64 LE count + 40B entries, newest-first. */
function serializeSlotHashes(entries: Array<{ slot: number; hash: Uint8Array }>): Uint8Array {
  const buf = Buffer.alloc(8 + entries.length * 40);
  buf.writeBigUInt64LE(BigInt(entries.length), 0);
  entries.forEach(({ slot, hash }, i) => {
    const base = 8 + i * 40;
    buf.writeBigUInt64LE(BigInt(slot), base);
    buf.set(hash, base + 8);
  });
  return buf;
}

function mockSysvarAccount(): {
  owner: PublicKey;
  executable: boolean;
  data: Uint8Array;
} {
  const entries: Array<{ slot: number; hash: Uint8Array }> = [];
  for (let back = 0; back < SLOT_HASH_WINDOW; back++) {
    const slot = NOW_SLOT - back;
    entries.push({ slot, hash: mockBlockhash(slot) });
  }
  return { owner: SYSVAR_PROGRAM_ID, executable: false, data: serializeSlotHashes(entries) };
}

function mockConnection(): Connection {
  const fake = {
    getSlot: async (): Promise<number> => NOW_SLOT,
    getAccountInfo: async (address: PublicKey) => {
      if (address.equals(SYSVAR_SLOT_HASHES_PUBKEY)) return mockSysvarAccount();
      return null;
    },
  };
  return fake as unknown as Connection;
}

interface BundleSpec {
  lastSwapUnixTs?: number;
  issuedSlot?: number;
  slotHash?: Uint8Array;
  poolSeed?: number;
  signer?: Awaited<ReturnType<typeof testOracle>>;
}

async function makeBundle(spec: BundleSpec = {}) {
  const oracle = spec.signer ?? (await testOracle());
  const issuedSlot = spec.issuedSlot ?? NOW_SLOT - 8;
  const slotHash = spec.slotHash ?? mockBlockhash(issuedSlot);
  const lastSwapUnixTs = spec.lastSwapUnixTs ?? NOW_UNIX - 90 * 24 * 3600;
  const poolAddress = synth(spec.poolSeed ?? 0xa1);
  const msg = buildEvidenceMessage({
    ammProgramId: AMM,
    poolAddress,
    lastSwapUnixTs,
    issuedSlot,
    slotHash,
  });
  const bundle = buildEvidenceBundle({
    destination: {
      cluster: "devnet",
      scannerProgramId: SCANNER,
      protocolConfigPda: scannerProtocolConfigPda(SCANNER),
    },
    poolIdentity: {
      ammProgramId: AMM.toBase58(),
      poolAddress: poolAddress.toBase58(),
      baseMint: synth(0xb1).toBase58(),
      quoteMint: new PublicKey("So11111111111111111111111111111111111111112").toBase58(),
      lpMint: synth(0xc1).toBase58(),
      coinVault: synth(0xd1).toBase58(),
      pcVault: synth(0xe1).toBase58(),
    },
    activity: { lastSwapUnixTs, lastSwapSlot: issuedSlot - 100, lastSwapSignature: "", derivationCluster: "mainnet-beta" },
    issuance: { issuedSlot, slotHash, issuedAtUnixMs: NOW_UNIX * 1000 },
    signature: signAttestationMessage(oracle, msg),
    oraclePublicKey: oracle.publicKey,
    createdAtUnixMs: NOW_UNIX * 1000,
  });
  return { oracle, bundle };
}

const baseVerifyOpts = (oracle: Awaited<ReturnType<typeof testOracle>>) => ({
  nowUnixSeconds: NOW_UNIX,
  nowSlot: NOW_SLOT,
  expectedOracle: oracle.publicKey,
  blockLookupRetries: 0,
});

describe("evidence verifier — acceptance", () => {
  test("a canonical bundle verifies end-to-end against mocked chain state", async () => {
    const { oracle, bundle } = await makeBundle();
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      journal: new ReplayJournal(null),
    });
    assert.equal(result.outcome, "verified", JSON.stringify(result.checks, null, 2));
    assert.ok(result.ok);
    const ids = result.checks.map((c) => c.id);
    for (const required of [
      "BUNDLE_WELLFORMED",
      "ATTESTATION_OFFSETS",
      "ATTESTATION_SIGNATURE",
      "ATTESTATION_ORACLE",
      "ATTESTATION_BINDING",
      "ATTESTATION_TIMESTAMP",
      "ATTESTATION_SLOT",
      "ATTESTATION_STALE",
      "ATTESTATION_SLOT_HASH",
      "ATTESTATION_REPLAY",
    ] as VerificationCheckId[]) {
      assert.ok(ids.includes(required), `missing check ${required}`);
    }
  });

  test("the default resolver reads the SlotHashes sysvar, never getBlock (F1 regression guard)", async () => {
    const { oracle, bundle } = await makeBundle();
    // A connection whose getBlock would return a hash DIFFERENT from the
    // sysvar entry (agave 3.x divergence, finding F1). The canonical
    // bundle must still verify — proving the verifier resolves the 6030
    // analogue from the sysvar only and never consults getBlock.
    let getBlockCalled = false;
    const divergentConn = {
      getSlot: async (): Promise<number> => NOW_SLOT,
      getBlock: async () => {
        getBlockCalled = true;
        return { blockhash: "11111111111111111111111111111111" };
      },
      getAccountInfo: async (address: PublicKey) => {
        if (address.equals(SYSVAR_SLOT_HASHES_PUBKEY)) return mockSysvarAccount();
        return null;
      },
    } as unknown as Connection;
    const result = await verifyEvidenceBundle(divergentConn, "devnet", bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "verified", JSON.stringify(result.checks, null, 2));
    assert.ok(!getBlockCalled, "getBlock must not be consulted by the default resolver");
  });

  test("signer == configured oracle when expectedOracle matches (positive authorization)", async () => {
    const { oracle, bundle } = await makeBundle();
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, baseVerifyOpts(oracle));
    const oracleCheck = result.checks.find((c) => c.id === "ATTESTATION_ORACLE");
    assert.ok(oracleCheck?.ok, "oracle check passes with the matching expected oracle");
  });
});

describe("evidence verifier — rejection matrix", () => {
  test("tampered signature → rejected at ATTESTATION_SIGNATURE", async () => {
    const { oracle, bundle } = await makeBundle();
    const bad = structuredClone(bundle);
    const flip = (n: number) => {
      const bytes = Uint8Array.from(Buffer.from(bad.attestation.signatureHex, "hex"));
      bytes[n] = (bytes[n]! ^ 0x01) & 0xff;
      bad.attestation.signatureHex = Buffer.from(bytes).toString("hex");
    };
    flip(3);
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bad, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SIGNATURE");
  });

  test("unauthorized signer (≠ configured oracle) → oracle-gated at ATTESTATION_ORACLE (6026 analogue)", async () => {
    const { bundle } = await makeBundle(); // signed by testOracle
    const impostor = await makeBundle({ signer: await (async () => {
      const { oracleSignerFromSeed } = await import("../src/sign.js");
      return oracleSignerFromSeed(new Uint8Array(32).fill(0x77));
    })(), poolSeed: 0xa1 });
    // Verify the impostor bundle against the REAL oracle as the configured one:
    const { oracle } = await makeBundle();
    void bundle;
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", impostor.bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "oracle-gated");
    assert.equal(result.firstFailure?.id, "ATTESTATION_ORACLE");
    assert.equal(result.firstFailure?.onChainAnalogue?.code, 6026);
    assert.ok(result.ok === false);
  });

  test("future timestamp → rejected at ATTESTATION_TIMESTAMP (6028 analogue)", async () => {
    const { oracle } = await makeBundle();
    const { bundle } = await makeBundle({ lastSwapUnixTs: NOW_UNIX + 3600, signer: oracle });
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_TIMESTAMP");
    assert.equal(result.firstFailure?.onChainAnalogue?.code, 6028);
  });

  test("stale issued_slot (outside ~512-slot window) → rejected at ATTESTATION_STALE (6029 analogue)", async () => {
    const { oracle } = await makeBundle();
    const { bundle } = await makeBundle({ issuedSlot: NOW_SLOT - 10_000, signer: oracle });
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_STALE");
    assert.equal(result.firstFailure?.onChainAnalogue?.code, 6029);
  });

  test("future issued_slot → rejected at ATTESTATION_SLOT (6031 analogue)", async () => {
    const { oracle } = await makeBundle();
    const { bundle } = await makeBundle({ issuedSlot: NOW_SLOT + 100, signer: oracle });
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SLOT");
    assert.equal(result.firstFailure?.onChainAnalogue?.code, 6031);
  });

  test("wrong slot hash → rejected at ATTESTATION_SLOT_HASH (6030 analogue)", async () => {
    const { oracle } = await makeBundle();
    const { bundle } = await makeBundle({ slotHash: new Uint8Array(32).fill(0x5a), signer: oracle });
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SLOT_HASH");
    assert.equal(result.firstFailure?.onChainAnalogue?.code, 6030);
  });

  test("issued_slot absent from the SlotHashes sysvar → rejected at ATTESTATION_SLOT_HASH (6029/6030 analogue)", async () => {
    const { oracle } = await makeBundle();
    // issuedSlot 100 slots back is inside the verifier's own freshness
    // policy (450), so the hash-resolution branch runs: the connection
    // below has no SlotHashes sysvar at all — the default resolver fails
    // closed and the check surfaces the 6029/6030 analogue.
    const issuedSlot = NOW_SLOT - 100;
    const { bundle } = await makeBundle({ issuedSlot, slotHash: mockBlockhash(issuedSlot), signer: oracle });
    const nullConn = {
      getSlot: async () => NOW_SLOT,
      getAccountInfo: async () => null,
    } as unknown as Connection;
    const result = await verifyEvidenceBundle(nullConn, "devnet", bundle, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SLOT_HASH");
  });

  test("standalone resolver: structurally invalid SlotHashes sysvar → fail-closed rejection, never indeterminate, no retries burned", async () => {
    const { oracle } = await makeBundle();
    const issuedSlot = NOW_SLOT - 100; // within the freshness window → hash resolution runs
    const { bundle } = await makeBundle({ issuedSlot, slotHash: mockBlockhash(issuedSlot), signer: oracle });
    // Malformed sysvar body: header claims 8 entries but only 3 are
    // serialized — the SDK parser rejects the length mismatch. The
    // DEFAULT (standalone) resolver path runs — no injected
    // slotHashResolver — and must classify this as a PERMANENT
    // fail-closed outcome (exactly like an absent slot), not as a
    // transient RPC outage: one fetch, no retries, check outcome "fail"
    // (never "indeterminate").
    const bad = serializeSlotHashes(
      Array.from({ length: 8 }, (_, i) => ({ slot: NOW_SLOT - i, hash: mockBlockhash(NOW_SLOT - i) })),
    ).subarray(0, 8 + 3 * 40);
    let sysvarFetches = 0;
    const malformedConn = {
      getSlot: async () => NOW_SLOT,
      getAccountInfo: async (address: PublicKey) => {
        if (address.equals(SYSVAR_SLOT_HASHES_PUBKEY)) {
          sysvarFetches++;
          return { owner: SYSVAR_PROGRAM_ID, executable: false, data: bad };
        }
        return null;
      },
    } as unknown as Connection;
    const result = await verifyEvidenceBundle(malformedConn, "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      blockLookupRetries: 8, // retries are enabled — and must NOT fire on malformed data
    });
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SLOT_HASH");
    const slotHashCheck = result.checks.find((c) => c.id === "ATTESTATION_SLOT_HASH")!;
    assert.equal(slotHashCheck.outcome, "fail", "malformed sysvar data is fail-closed, not indeterminate");
    assert.equal(sysvarFetches, 1, "no retry may burn on data no retry can repair");
  });

  test("standalone resolver: genuine RPC failure → bounded retries preserved, then an indeterminate check (not a stale/fail-closed verdict)", async () => {
    const { oracle } = await makeBundle();
    const issuedSlot = NOW_SLOT - 100;
    const { bundle } = await makeBundle({ issuedSlot, slotHash: mockBlockhash(issuedSlot), signer: oracle });
    let sysvarFetches = 0;
    const rpcDownConn = {
      getSlot: async () => NOW_SLOT,
      getAccountInfo: async (address: PublicKey) => {
        if (address.equals(SYSVAR_SLOT_HASHES_PUBKEY)) {
          sysvarFetches++;
          throw new Error("mock: connection reset by peer");
        }
        return null;
      },
    } as unknown as Connection;
    const retries = 3;
    const journal = new ReplayJournal(null);
    const result = await verifyEvidenceBundle(rpcDownConn, "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      journal,
      blockLookupRetries: retries,
    });
    assert.equal(
      sysvarFetches,
      retries + 1,
      "genuine RPC failures keep the bounded retry policy (attempts = retries + 1)",
    );
    assert.equal(result.outcome, "indeterminate", "top-level outcome must be indeterminate, not rejected");
    assert.equal(result.ok, false);
    assert.equal(journal.size, 0, "indeterminate verifications must not be journaled");
    const slotHashCheck = result.checks.find((c) => c.id === "ATTESTATION_SLOT_HASH")!;
    assert.equal(slotHashCheck.outcome, "indeterminate", "exhausted transient RPC failures stay indeterminate");
    assert.match(slotHashCheck.detail ?? "", /indeterminate, not stale/);
  });

  test("standalone resolver: transient RPC failure with blockLookupRetries=0 still returns indeterminate (not rejected)", async () => {
    const { oracle } = await makeBundle();
    const issuedSlot = NOW_SLOT - 100;
    const { bundle } = await makeBundle({ issuedSlot, slotHash: mockBlockhash(issuedSlot), signer: oracle });
    let sysvarFetches = 0;
    const rpcDownConn = {
      getSlot: async () => NOW_SLOT,
      getAccountInfo: async (address: PublicKey) => {
        if (address.equals(SYSVAR_SLOT_HASHES_PUBKEY)) {
          sysvarFetches++;
          throw new Error("mock: ECONNRESET");
        }
        return null;
      },
    } as unknown as Connection;
    const journal = new ReplayJournal(null);
    const result = await verifyEvidenceBundle(rpcDownConn, "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      journal,
      blockLookupRetries: 0,
    });
    assert.equal(sysvarFetches, 1);
    assert.equal(result.outcome, "indeterminate");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SLOT_HASH");
    assert.equal(journal.size, 0);
  });

  test("oracle mismatch combined with transient SlotHashes RPC outage returns indeterminate (not oracle-gated or rejected)", async () => {
    const { oracle } = await makeBundle();
    const otherOracle = await generateDisposableOracleSigner();
    const issuedSlot = NOW_SLOT - 100;
    const { bundle } = await makeBundle({ issuedSlot, slotHash: mockBlockhash(issuedSlot), signer: oracle });
    const rpcDownConn = {
      getSlot: async () => NOW_SLOT,
      getAccountInfo: async (address: PublicKey) => {
        if (address.equals(SYSVAR_SLOT_HASHES_PUBKEY)) {
          throw new Error("mock: timeout");
        }
        return null;
      },
    } as unknown as Connection;
    const journal = new ReplayJournal(null);
    const result = await verifyEvidenceBundle(rpcDownConn, "devnet", bundle, {
      ...baseVerifyOpts(otherOracle),
      journal,
      blockLookupRetries: 0,
    });
    assert.equal(result.outcome, "indeterminate");
    assert.equal(result.firstFailure?.id, "ATTESTATION_SLOT_HASH");
    assert.equal(journal.size, 0);
  });

  test("replayed evidence → rejected at ATTESTATION_REPLAY on second observation", async () => {
    const { oracle, bundle } = await makeBundle();
    const journal = new ReplayJournal(null);
    const first = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      journal,
    });
    assert.equal(first.outcome, "verified");
    const second = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      journal,
    });
    assert.equal(second.outcome, "rejected");
    assert.equal(second.firstFailure?.id, "ATTESTATION_REPLAY");
  });

  test("malformed bundle → rejected at BUNDLE_WELLFORMED before any RPC", async () => {
    const { bundle } = await makeBundle();
    const bad = structuredClone(bundle);
    bad.attestation.msgHex = bad.attestation.msgHex.slice(0, 220);
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bad, baseVerifyOpts(await testOracle()));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "BUNDLE_WELLFORMED");
  });

  test("summary line leaks no secret material and names the failure", async () => {
    const { oracle, bundle } = await makeBundle();
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, baseVerifyOpts(oracle));
    const line = summarizeVerifyResult(result);
    assert.match(line, /outcome=verified/);
    assert.ok(!/secret|seed|private/i.test(line));
  });

  test("GY-HIGH-06: untrusted bundle scannerProgramId is rejected when expectedOracle is omitted", async () => {
    const { bundle } = await makeBundle();
    const spoofed = structuredClone(bundle);
    const fakeScanner = synth(0xee);
    spoofed.destination.scannerProgramId = fakeScanner.toBase58();
    spoofed.destination.protocolConfigPda = scannerProtocolConfigPda(fakeScanner).toBase58();
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", spoofed, {
      nowUnixSeconds: NOW_UNIX,
      nowSlot: NOW_SLOT,
    });
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_ORACLE");
  });

  test("GY-MED-14: cluster mismatch is rejected at ATTESTATION_BINDING", async () => {
    const { oracle, bundle } = await makeBundle();
    const wrongCluster = structuredClone(bundle);
    wrongCluster.destination.cluster = "mainnet-beta";
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", wrongCluster, baseVerifyOpts(oracle));
    assert.equal(result.outcome, "rejected");
    assert.equal(result.firstFailure?.id, "ATTESTATION_BINDING");
  });

  test("GY-LOW-08: oracle-gated bundle is not appended to ReplayJournal", async () => {
    const { oracle } = await makeBundle();
    const other = await generateDisposableOracleSigner();
    const { bundle } = await makeBundle({ signer: other });
    const journal = new ReplayJournal(null);
    const result = await verifyEvidenceBundle(mockConnection(), "devnet", bundle, {
      ...baseVerifyOpts(oracle),
      journal,
    });
    assert.equal(result.outcome, "oracle-gated");
    assert.equal(journal.size, 0);
  });
});

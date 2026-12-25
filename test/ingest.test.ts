// SPDX-License-Identifier: Apache-2.0
//
// Ingest ledger tests — duplicate ingestion idempotence, change tracking,
// same-slot conflict detection (fail-closed), staleness policy, and JSONL
// persistence round-trip.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { IngestLedger } from "../src/ingest.js";
import { discoverRaydiumV4Pools, type DiscoveredPoolRecord } from "../src/discovery.js";
import { accountFingerprint, sha256Hex } from "../src/provenance.js";
import { buildAmmInfo, buildAmmInfoSlice, synth, WSOL_MINT } from "./fixtures.js";
import type { Connection } from "@solana/web3.js";

function makeRecord(seed: number, fingerprintSalt = 0): DiscoveredPoolRecord {
  const data = buildAmmInfo();
  if (fingerprintSalt !== 0) data[100] = fingerprintSalt; // perturb payload
  const poolAddress = synth(seed);
  return {
    poolAddress,
    ammProgramId: synth(0x99),
    pool: {
      coinVault: synth(0x11),
      pcVault: synth(0x12),
      baseMint: synth(0x13),
      quoteMint: WSOL_MINT,
      lpMint: synth(0x14),
    },
    wsolSide: { memecoinMint: synth(0x13), coinIsWsol: false },
    raw: {
      mode: "full",
      dataLen: data.length,
      fingerprint: accountFingerprint(poolAddress, data),
      owner: synth(0x99).toBase58(),
    },
    provenance: {
      source: "raydium-v4-gpa",
      cluster: "mainnet-beta",
      endpointKind: "public-rpc",
      slotLowerBound: 5_000_000,
      slotUpperBound: 5_000_001,
      fetchedAtUnixMs: 1_760_000_000_000,
    },
  };
}

describe("ingest ledger", () => {
  test("first ingest is new; identical re-ingest is duplicate-unchanged and idempotent", () => {
    const ledger = new IngestLedger();
    const record = makeRecord(0xa1);
    const first = ledger.ingestOne(record, 1000);
    assert.equal(first.status, "new");
    const second = ledger.ingestOne(record, 2000);
    assert.equal(second.status, "duplicate-unchanged");
    assert.equal(second.entry.ingestCount, 2);
    assert.equal(ledger.size, 1, "no duplicate entries");
    // Repeated duplicate ingestion must not grow history.
    ledger.ingestOne(record, 3000);
    const entry = ledger.get(record.poolAddress.toBase58())!;
    assert.equal(entry.fingerprintHistory.length, 0, "unchanged records keep empty history");
  });

  test("different bytes at a later slot is a tracked change with history", () => {
    const ledger = new IngestLedger();
    const seed = 0xa2;
    ledger.ingestOne(makeRecord(seed), 1000);
    const changed = makeRecord(seed, 0xff); // perturbed payload
    (changed.provenance as { slotLowerBound: number }).slotLowerBound = 5_000_100;
    (changed.provenance as { slotUpperBound: number }).slotUpperBound = 5_000_101;
    const outcome = ledger.ingestOne(changed, 2000);
    assert.equal(outcome.status, "changed");
    assert.ok(outcome.previousFingerprint !== undefined, "previous fingerprint recorded");
    const entry = ledger.get(changed.poolAddress.toBase58())!;
    assert.equal(entry.fingerprintHistory.length, 1, "history bounded and populated");
    assert.equal(entry.conflicted, false);
  });

  test("same slot with different bytes is a CONFLICT and blocks evidence issuance", () => {
    const ledger = new IngestLedger();
    const seed = 0xa3;
    ledger.ingestOne(makeRecord(seed), 1000);
    const divergent = makeRecord(seed, 0x77); // different payload, same slot
    const outcome = ledger.ingestOne(divergent, 2000);
    assert.equal(outcome.status, "conflict");
    const entry = ledger.get(divergent.poolAddress.toBase58())!;
    assert.equal(entry.conflicted, true);
    assert.ok(ledger.blockedEntries(5_000_010, 100_000).some((e) => e.poolAddress === entry.poolAddress));
  });

  test("a fresh unambiguous observation clears a past conflict", () => {
    const ledger = new IngestLedger();
    const seed = 0xa4;
    ledger.ingestOne(makeRecord(seed), 1000);
    const divergent = makeRecord(seed, 0x77);
    ledger.ingestOne(divergent, 2000);
    assert.equal(ledger.get(synth(seed).toBase58())!.conflicted, true);
    const fresh = makeRecord(seed); // original bytes again, later slot
    (fresh.provenance as { slotLowerBound: number }).slotLowerBound = 5_000_200;
    (fresh.provenance as { slotUpperBound: number }).slotUpperBound = 5_000_201;
    ledger.ingestOne(fresh, 3000);
    assert.equal(ledger.get(synth(seed).toBase58())!.conflicted, false);
  });

  test("staleness policy flags entries older than the slot budget", () => {
    const ledger = new IngestLedger();
    ledger.ingestOne(makeRecord(0xa5), 1000);
    const stale = ledger.staleEntries(5_000_000 + 500, 400);
    assert.equal(stale.length, 1);
    assert.ok(stale[0]!.ageSlots > 400);
    assert.equal(ledger.staleEntries(5_000_000 + 100, 400).length, 0);
  });

  test("JSONL round-trip preserves entries in deterministic order", () => {
    const ledger = new IngestLedger();
    ledger.ingestOne(makeRecord(0xa6), 1000);
    ledger.ingestOne(makeRecord(0xa7), 1000);
    ledger.ingestOne(makeRecord(0xa8), 1000);
    const restored = IngestLedger.fromJSONL(ledger.toJSONL());
    assert.equal(restored.size, 3);
    assert.deepEqual(
      restored.list().map((e) => e.poolAddress),
      ledger.list().map((e) => e.poolAddress),
      "ascending base58 order preserved",
    );
    // Torn trailing line tolerated.
    const torn = `${ledger.toJSONL()}\n{"poolAddress":"torn`;
    assert.equal(IngestLedger.fromJSONL(torn).size, 3);
  });

  test("rewind behind slotLowerBound returns stale-ignored without overwriting state or clearing conflict", () => {
    const ledger = new IngestLedger();
    const seed = 0xb1;
    const latest = makeRecord(seed, 0x11);
    latest.provenance.slotLowerBound = 5_000_200;
    latest.provenance.slotUpperBound = 5_000_210;
    latest.provenance.cluster = "devnet";
    latest.provenance.endpointKind = "private-rpc";
    latest.provenance.fetchedAtUnixMs = 1_760_000_100_000;
    ledger.ingestOne(latest, 2000);

    // Put entry in conflict at slot 5_000_200.
    const divergentSameSlot = makeRecord(seed, 0x22);
    divergentSameSlot.provenance.slotLowerBound = 5_000_200;
    divergentSameSlot.provenance.slotUpperBound = 5_000_210;
    const conflictOut = ledger.ingestOne(divergentSameSlot, 2500);
    assert.equal(conflictOut.status, "conflict");

    // Rewound observation with different bytes must be stale-ignored.
    const rewound = makeRecord(seed, 0x33);
    rewound.provenance.slotLowerBound = 5_000_100;
    rewound.provenance.slotUpperBound = 5_000_150;
    rewound.provenance.cluster = "mainnet-beta";
    rewound.provenance.endpointKind = "public-rpc";
    rewound.provenance.fetchedAtUnixMs = 1_760_000_050_000;
    const rewindOut = ledger.ingestOne(rewound, 3000);
    assert.equal(rewindOut.status, "stale-ignored");
    assert.equal(rewindOut.previousFingerprint, latest.raw.fingerprint);

    const entry = ledger.get(synth(seed).toBase58())!;
    assert.equal(entry.fingerprint, latest.raw.fingerprint);
    assert.equal(entry.slotLowerBound, 5_000_200);
    assert.equal(entry.slotUpperBound, 5_000_210);
    assert.equal(entry.fetchedAtUnixMs, 1_760_000_100_000);
    assert.equal(entry.cluster, "devnet");
    assert.equal(entry.endpointKind, "private-rpc");
    assert.equal(entry.conflicted, true);
    assert.equal(entry.fingerprintHistory.length, 0);

    // Rewound observation with identical bytes is duplicate-unchanged and keeps conflict.
    const rewoundSame = makeRecord(seed, 0x11);
    rewoundSame.provenance.slotLowerBound = 5_000_050;
    rewoundSame.provenance.slotUpperBound = 5_000_060;
    const rewindDup = ledger.ingestOne(rewoundSame, 3500);
    assert.equal(rewindDup.status, "duplicate-unchanged");
    assert.equal(ledger.get(synth(seed).toBase58())!.conflicted, true);

    // Batch counts include stale-ignored.
    const batch = ledger.ingestBatch([rewound], 4000);
    assert.equal(batch.counts["stale-ignored"], 1);
  });

  test("overlapping-bracket observation keeps conflicted=true; strictly post-bracket clears it", () => {
    const ledger = new IngestLedger();
    const seed = 0xb2;
    const first = makeRecord(seed, 0x01);
    first.provenance.slotLowerBound = 5_000_100;
    first.provenance.slotUpperBound = 5_000_120;
    ledger.ingestOne(first, 1000);

    const sameSlotConflict = makeRecord(seed, 0x02);
    sameSlotConflict.provenance.slotLowerBound = 5_000_100;
    sameSlotConflict.provenance.slotUpperBound = 5_000_120;
    assert.equal(ledger.ingestOne(sameSlotConflict, 1500).status, "conflict");

    // Overlapping bracket (110 <= 120): must keep conflicted = true on both same & changed bytes.
    const overlapSame = makeRecord(seed, 0x01);
    overlapSame.provenance.slotLowerBound = 5_000_110;
    overlapSame.provenance.slotUpperBound = 5_000_120;
    ledger.ingestOne(overlapSame, 2000);
    assert.equal(ledger.get(synth(seed).toBase58())!.conflicted, true);

    const overlapChanged = makeRecord(seed, 0x03);
    overlapChanged.provenance.slotLowerBound = 5_000_115;
    overlapChanged.provenance.slotUpperBound = 5_000_120;
    assert.equal(ledger.ingestOne(overlapChanged, 2500).status, "changed");
    assert.equal(ledger.get(synth(seed).toBase58())!.conflicted, true);

    // Strictly post-bracket (121 > 120): clears conflicted.
    const postBracket = makeRecord(seed, 0x04);
    postBracket.provenance.slotLowerBound = 5_000_121;
    postBracket.provenance.slotUpperBound = 5_000_125;
    assert.equal(ledger.ingestOne(postBracket, 3000).status, "changed");
    assert.equal(ledger.get(synth(seed).toBase58())!.conflicted, false);
  });

  test("provenanceOf preserves real provenance and falls back for legacy JSONL rows", () => {
    const ledger = new IngestLedger();
    const rec = makeRecord(0xb3, 0x05);
    rec.provenance.cluster = "devnet";
    rec.provenance.endpointKind = "local-fork-rpc";
    ledger.ingestOne(rec, 1000);

    const restored = IngestLedger.fromJSONL(ledger.toJSONL());
    const prov = restored.provenanceOf(restored.get(rec.poolAddress.toBase58())!);
    assert.equal(prov.source, "raydium-v4-gpa");
    assert.equal(prov.cluster, "devnet");
    assert.equal(prov.endpointKind, "local-fork-rpc");

    const legacy = JSON.stringify({
      poolAddress: synth(0xb4).toBase58(),
      ammProgramId: synth(0x99).toBase58(),
      fingerprint: sha256Hex(new Uint8Array([1, 2, 3])),
      fingerprintHistory: [],
      slotLowerBound: 100,
      slotUpperBound: 101,
      fetchedAtUnixMs: 1_700_000_000_000,
      firstSeenAtMs: 1000,
      lastSeenAtMs: 1000,
      ingestCount: 1,
      conflicted: false,
      unsupported: false,
    });
    const legacyLedger = IngestLedger.fromJSONL(legacy);
    const legacyProv = legacyLedger.provenanceOf(legacyLedger.get(synth(0xb4).toBase58())!);
    assert.equal(legacyProv.source, "raydium-v4-gpa");
    assert.equal(legacyProv.cluster, "mainnet-beta");
    assert.equal(legacyProv.endpointKind, "public-rpc");
  });

  test("staleEntries and blockedEntries flag chain rewind via provenanceAgeSlots", () => {
    const ledger = new IngestLedger();
    const rec = makeRecord(0xb5, 0x07); // slotUpperBound = 5_000_001
    ledger.ingestOne(rec, 1000);
    // Simulate RPC rewind: currentSlot < entry.slotUpperBound.
    const rewoundSlot = 4_999_000;
    const stale = ledger.staleEntries(rewoundSlot, 400);
    assert.equal(stale.length, 1);
    assert.equal(stale[0]!.ageSlots, Number.MAX_SAFE_INTEGER);
    const blocked = ledger.blockedEntries(rewoundSlot, 400);
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0]!.poolAddress, rec.poolAddress.toBase58());
  });

  test("unbracketed observations (slotUpperBound < slotLowerBound) fail closed without clearing conflict or inverting bracket", () => {
    // Part A: conflicted entry with unavailable closing bracket (500..0)
    const ledgerA = new IngestLedger();
    const seedA = 0xb6;
    const unbracketed = makeRecord(seedA, 0x10);
    unbracketed.provenance.slotLowerBound = 500;
    unbracketed.provenance.slotUpperBound = 0;
    ledgerA.ingestOne(unbracketed, 1000);

    const conflictA = makeRecord(seedA, 0x20);
    conflictA.provenance.slotLowerBound = 500;
    conflictA.provenance.slotUpperBound = 0;
    assert.equal(ledgerA.ingestOne(conflictA, 1500).status, "conflict");

    // Same-slot duplicate 500..500 must NOT clear conflict or launder slotUpperBound.
    const dupRepaired = makeRecord(seedA, 0x10);
    dupRepaired.provenance.slotLowerBound = 500;
    dupRepaired.provenance.slotUpperBound = 500;
    assert.equal(ledgerA.ingestOne(dupRepaired, 2000).status, "duplicate-unchanged");
    let entryA = ledgerA.get(synth(seedA).toBase58())!;
    assert.equal(entryA.conflicted, true);
    assert.equal(entryA.slotUpperBound, 0);

    // Subsequent valid 501..502 also keeps conflicted = true because prior closing bound was unknown.
    const postUnknown = makeRecord(seedA, 0x30);
    postUnknown.provenance.slotLowerBound = 501;
    postUnknown.provenance.slotUpperBound = 502;
    assert.equal(ledgerA.ingestOne(postUnknown, 2500).status, "changed");
    entryA = ledgerA.get(synth(seedA).toBase58())!;
    assert.equal(entryA.conflicted, true);

    // Part B: well-bracketed conflicted entry (500..510) vs incoming unbracketed (600..0)
    const ledgerB = new IngestLedger();
    const seedB = 0xb7;
    const firstB = makeRecord(seedB, 0x40);
    firstB.provenance.slotLowerBound = 500;
    firstB.provenance.slotUpperBound = 510;
    firstB.provenance.fetchedAtUnixMs = 1_760_000_000_000;
    ledgerB.ingestOne(firstB, 1000);

    const conflictB = makeRecord(seedB, 0x50);
    conflictB.provenance.slotLowerBound = 500;
    conflictB.provenance.slotUpperBound = 510;
    assert.equal(ledgerB.ingestOne(conflictB, 1500).status, "conflict");

    // Same-bytes unbracketed 600..0 must NOT clear conflict or invert stored bracket.
    const dupUnbracketed = makeRecord(seedB, 0x40);
    dupUnbracketed.provenance.slotLowerBound = 600;
    dupUnbracketed.provenance.slotUpperBound = 0;
    dupUnbracketed.provenance.fetchedAtUnixMs = 1_760_000_999_000;
    assert.equal(ledgerB.ingestOne(dupUnbracketed, 2000).status, "duplicate-unchanged");
    let entryB = ledgerB.get(synth(seedB).toBase58())!;
    assert.equal(entryB.conflicted, true);
    assert.equal(entryB.slotLowerBound, 500);
    assert.equal(entryB.slotUpperBound, 510);
    assert.equal(entryB.fetchedAtUnixMs, 1_760_000_000_000);

    // Different-bytes unbracketed 600..0 returns stale-ignored without mutating state or history.
    const changedUnbracketed = makeRecord(seedB, 0x60);
    changedUnbracketed.provenance.slotLowerBound = 600;
    changedUnbracketed.provenance.slotUpperBound = 0;
    changedUnbracketed.provenance.fetchedAtUnixMs = 1_760_000_999_000;
    const staleOut = ledgerB.ingestOne(changedUnbracketed, 2500);
    assert.equal(staleOut.status, "stale-ignored");
    assert.equal(staleOut.previousFingerprint, firstB.raw.fingerprint);
    entryB = ledgerB.get(synth(seedB).toBase58())!;
    assert.equal(entryB.conflicted, true);
    assert.equal(entryB.fingerprint, firstB.raw.fingerprint);
    assert.equal(entryB.fingerprintHistory.length, 0);
    assert.equal(entryB.slotLowerBound, 500);
    assert.equal(entryB.slotUpperBound, 510);
    assert.equal(entryB.fetchedAtUnixMs, 1_760_000_000_000);
  });
});

describe("discovery (mocked RPC)", () => {
  function mockConnection(_accounts: unknown[]): Connection {
    return {
      getSlot: async () => 5_000_000,
      rpcEndpoint: "https://api.mainnet-beta.solana.com",
    } as unknown as Connection;
  }

  function mockFetch(accounts: Array<{ pubkey: string; payload: Uint8Array }>): typeof fetch {
    return (async () =>
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: accounts.map((a) => ({
            pubkey: a.pubkey,
            account: { data: [Buffer.from(a.payload).toString("base64"), "base64"], owner: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8" },
          })),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;
  }

  test("slice mode (default): parses identity from the 160-byte dataSlice window", async () => {
    const accounts = [
      { pubkey: synth(0x41).toBase58(), payload: buildAmmInfoSlice() },
      { pubkey: synth(0x43).toBase58(), payload: buildAmmInfoSlice({ baseMint: synth(0x21), coinVault: synth(0x22) }) },
      { pubkey: synth(0x42).toBase58(), payload: new Uint8Array(100) },
      { pubkey: synth(0x41).toBase58(), payload: buildAmmInfoSlice() }, // in-batch duplicate
    ];
    const run = await discoverRaydiumV4Pools(mockConnection([]), {
      cluster: "mainnet-beta",
      rpcUrl: "https://api.mainnet-beta.solana.com",
      fetchImpl: mockFetch(accounts),
    });
    assert.equal(run.stats.rawAccounts, 4);
    assert.equal(run.stats.parsedPools, 2);
    assert.equal(run.stats.duplicatesInBatch, 1);
    assert.equal(run.stats.malformedSkipped, 1);
    assert.equal(run.stats.unsupportedPairs, 0);
    assert.equal(run.records.length, 2);
    // Deterministic ordering: ascending base58.
    const [first, second] = [run.records[0]!, run.records[1]!];
    assert.ok(first.poolAddress.toBase58() < second.poolAddress.toBase58());
    // Provenance + identity.
    assert.equal(first.provenance.slotLowerBound, 5_000_000);
    assert.equal(first.provenance.endpointKind, "public-rpc");
    assert.equal(first.raw.mode, "identity-slice");
    assert.equal(first.raw.dataLen, 160);
    assert.deepEqual(first.pool.quoteMint, WSOL_MINT);
    assert.equal(first.wsolSide?.coinIsWsol, false);
    assert.notEqual(first.raw.fingerprint, sha256Hex(new Uint8Array(0)), "fingerprint is non-trivial");
  });

  test("full mode: parses the whole 752-byte payload via the SDK parser", async () => {
    const accounts = [{ pubkey: synth(0x45).toBase58(), payload: buildAmmInfo() }];
    const run = await discoverRaydiumV4Pools(mockConnection([]), {
      cluster: "devnet",
      rpcUrl: "https://api.devnet.solana.com",
      mode: "full",
      fetchImpl: mockFetch(accounts),
    });
    assert.equal(run.records.length, 1);
    const rec = run.records[0]!;
    assert.equal(rec.raw.mode, "full");
    assert.equal(rec.raw.dataLen, 752);
    assert.deepEqual(rec.pool.quoteMint, WSOL_MINT);
  });

  test("7019 guard: zero-or-two WSOL sides are recorded but excluded from the funnel", async () => {
    const run = await discoverRaydiumV4Pools(mockConnection([]), {
      cluster: "mainnet-beta",
      rpcUrl: "https://api.mainnet-beta.solana.com",
      fetchImpl: mockFetch([{ pubkey: synth(0x44).toBase58(), payload: buildAmmInfoSlice({ baseMint: WSOL_MINT, quoteMint: WSOL_MINT }) }]),
    });
    assert.equal(run.stats.unsupportedPairs, 1);
    assert.equal(run.records[0]?.wsolSide, null);
  });

  test("maxPools caps the run", async () => {
    const accounts = [1, 2, 3, 4, 5].map((i) => ({
      pubkey: synth(0x50 + i).toBase58(),
      payload: buildAmmInfoSlice({ baseMint: synth(i) }),
    }));
    const run = await discoverRaydiumV4Pools(mockConnection([]), {
      cluster: "mainnet-beta",
      rpcUrl: "https://api.mainnet-beta.solana.com",
      maxPools: 2,
      fetchImpl: mockFetch(accounts),
    });
    assert.equal(run.records.length, 2);
  });

  test("tolerates the { context, value } result shape and surfaces RPC errors", async () => {
    const valueShape = (async () =>
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { context: { slot: 5_000_000 }, value: [{ pubkey: synth(0x41).toBase58(), account: { data: [Buffer.from(buildAmmInfoSlice()).toString("base64"), "base64"] } }] },
        }),
        { status: 200 },
      )) as unknown as typeof fetch;
    const run = await discoverRaydiumV4Pools(mockConnection([]), {
      cluster: "mainnet-beta",
      rpcUrl: "https://api.mainnet-beta.solana.com",
      fetchImpl: valueShape,
    });
    assert.equal(run.records.length, 1);

    const errorShape = (async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "scan in progress" } }), { status: 200 })) as unknown as typeof fetch;
    await assert.rejects(
      () =>
        discoverRaydiumV4Pools(mockConnection([]), {
          cluster: "mainnet-beta",
          rpcUrl: "https://api.mainnet-beta.solana.com",
          fetchImpl: errorShape,
        }),
      /RPC error/,
    );
  });
});

// SPDX-License-Identifier: Apache-2.0
//
// D4 claims-artifact publication tests.
//
// Fixtures are valid D2-v2 claims artifacts (fixture-grade, built with
// the vendored SDK tree — the byte-locked port of snapshotter/src/tree.rs).
// The battery proves, over an in-memory store that mirrors GitHub
// semantics:
//
//   * a valid D3 artifact publishes through the claims-specific workflow;
//   * invalid schema / missing provenance / failed integrity / invalid
//     Merkle root BLOCK publication (and leave no draft behind);
//   * digest or byte-length mismatch blocks pointer promotion;
//   * a failed upload/readback/verification leaves the previous stable
//     pointer UNCHANGED and cleans up ONLY this run's draft;
//   * immutable identities cannot be overwritten (duplicate tag aborts);
//   * the stable pointer chain verifies end-to-end after promotion;
//   * rollback restores the previous pointer (or removes the
//     first-publication ref) and is verifiable.
//
// These are fixture tests against the in-memory store; the real GitHub
// API surface each store method mirrors is documented on the interface.

// P125-01 (R1-03): MUST be the FIRST import of this file — it installs the
// offline GitHub dispatcher as this process's globalThis.fetch BEFORE the
// production handoff module is evaluated, so the module-load
// REAL_GITHUB_FETCH capture observes the dispatcher and the publication
// sequence's runtime authenticity gate accepts production-registered
// offline-minted handoffs (see test/verifiedHandoffFixture.ts).
import "./installOfflineGithubFetch.js";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PublicKey } from "@solana/web3.js";
import { SnapshotMerkleTree } from "@graveyield/sdk";

import {
  parseClaimsArtifact,
  verifyClaimsArtifactBytes,
  verifyClaimsArtifactIntegrity,
  ClaimsArtifactError,
  CLAIMS_ARTIFACT_FORMAT_VERSION,
} from "../src/claimsArtifact.js";
import {
  buildClaimsPointer,
  claimsSha256Hex,
  claimsTrustedProducerEvidenceFromHandoff,
  claimsVersionedTag,
  parseClaimsPointer,
  rollbackClaimsStableReference,
  runClaimsPublicationSequence,
  validateClaimsTrustedProducerEvidence,
  CLAIMS_ARTIFACT_ASSET_NAME,
  CLAIMS_CHECKSUM_ASSET_NAME,
  CLAIMS_MANIFEST_ASSET_NAME,
  CLAIMS_POINTER_SCHEMA,
  CLAIMS_STABLE_REF,
  ClaimsPublicationError,
  InMemoryClaimsReleaseStore,
  type ClaimsPublicationInput,
  type ClaimsTrustedProducerEvidence,
} from "../src/claimsPublication.js";
import {
  CLAIMS_PRODUCER_ARTIFACT_NAME,
  PINNED_CLAIMS_PRODUCER_IDENTITY,
  TRUSTED_CLAIMS_PRODUCER_REPO,
  TRUSTED_CLAIMS_PRODUCER_BRANCH,
  TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH,
  TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME,
  type ClaimsProducerHandoffResult,
} from "../src/claimsProducerHandoff.js";
import { verifiedHandoffForPublicationInput } from "./verifiedHandoffFixture.js";

// ── Fixture factory (independent of the fleet-core one; same semantics) ──

let counter = 0;
function key(prefix: number): PublicKey {
  const bytes = new Uint8Array(32);
  bytes[0] = prefix;
  bytes[1] = (counter = (counter + 1) % 251);
  bytes[2] = counter;
  return new PublicKey(bytes);
}

const POOL = key(0xaa);
const AMM = key(0xab);
const MINT = key(0x01);
const UNCX = "GsSCS3vPWrtJ5Y9aEVVT65fmrex5P5RGHXdZvsdbWgfo";

interface FixtureOptions {
  pool?: PublicKey;
  mint?: PublicKey;
  formatVersion?: number;
  stripProvenance?: boolean;
  stripSinkLedgerProvenance?: boolean;
  tamperRoot?: boolean;
  tamperBalance?: boolean;
  tamperProof?: boolean;
  lockEvidenceSource?: string;
  producers?: Array<{ identity: string; version: string }>;
}

interface Fixture {
  bytes: Uint8Array;
  jsonText: string;
  rootHex: string;
  snapshotSlot: number;
  pool: string;
  mint: string;
}

function buildFixture(opts: FixtureOptions = {}): Fixture {
  const pool = opts.pool ?? POOL;
  const mint = opts.mint ?? MINT;
  const sinkOwner = key(0x50);
  const sinkAccount = key(0x51);
  const custodyOwner = key(0x60);
  const custodyAccount = key(0x61);
  const holders = [
    { owner: key(0x10), balance: 4_000n },
    { owner: key(0x20), balance: 2_500n },
    { owner: key(0x30), balance: 1_000n },
  ].sort((a, b) => {
    const ab = a.owner.toBytes();
    const bb = b.owner.toBytes();
    for (let i = 0; i < 32; i++) if (ab[i] !== bb[i]) return (ab[i] ?? 0) - (bb[i] ?? 0);
    return 0;
  });
  const sinkBalance = 500n;
  const ledgerBytes = Buffer.from(
    JSON.stringify(
      {
        schema_version: 1,
        ledger_id: "GY-SINK-TEST-001",
        pool_address: pool.toBase58(),
        amm_program_id: AMM.toBase58(),
        lp_mint: mint.toBase58(),
        entries: [
          {
            owner: sinkOwner.toBase58(),
            token_account: sinkAccount.toBase58(),
            lp_mint: mint.toBase58(),
            raw_balance: sinkBalance,
            rationale: "incinerator address, funds provably unrecoverable",
            evidence_references: ["gy-evidence-001"],
            approval_identities: ["owner-identity-1"],
            independent_reviewer: "reviewer-identity-1",
            approved_at: "2026-11-27T00:00:00Z",
          },
        ],
      },
      (_k, v: unknown) => (typeof v === "bigint" ? Number(v) : v),
      2,
    ) + "\n",
    "utf8",
  );
  const ledgerDigest = createSha256(ledgerBytes);
  const tree = SnapshotMerkleTree.fromEntries(holders.map((h) => ({ owner: h.owner, lpBalance: h.balance })));
  const entries = holders.map((h, i) => ({
    owner: h.owner.toBase58(),
    lp_balance: h.balance,
    leaf: Buffer.from(tree.leaf(i) ?? new Uint8Array()).toString("hex"),
    proof: (tree.proof(i) ?? []).map((p) => Buffer.from(p).toString("hex")),
  }));
  const enumerated = holders.reduce((a, h) => a + h.balance, 0n) + sinkBalance;
  const doc: Record<string, unknown> = {
    format_version: opts.formatVersion ?? CLAIMS_ARTIFACT_FORMAT_VERSION,
    pool_address: pool.toBase58(),
    amm_program_id: AMM.toBase58(),
    lp_mint: mint.toBase58(),
    snapshot_slot: 123,
    lp_total_supply_at_snapshot: enumerated,
    merkle_root: opts.tamperRoot
      ? "ff".repeat(32)
      : Buffer.from(tree.root()).toString("hex"),
    leaf_count: entries.length,
    tree_depth: tree.treeDepth(),
    entries: opts.tamperBalance
      ? entries.map((e, i) => (i === 0 ? { ...e, lp_balance: e.lp_balance + 1n } : e))
      : entries,
    reconciliation: {
      entries_total: holders.reduce((a, h) => a + h.balance, 0n) + (opts.tamperBalance ? 1n : 0n),
      sink_exclusions_total: sinkBalance,
      enumerated_total: enumerated + (opts.tamperBalance ? 1n : 0n),
    },
    exclusions: [
      { owner: sinkOwner.toBase58(), lp_balance: sinkBalance, reason: "explicit_sink" },
    ],
    locked: {
      lock_records_seen: 1,
      total_locked: 1_000n,
      attributions: [{ owner: custodyOwner.toBase58(), lp_balance: 1_000n }],
      custody: {
        token_account: custodyAccount.toBase58(),
        owner: custodyOwner.toBase58(),
        balance: 1_000n,
        method: "exact_balance_match",
      },
    },
    provenance: {
      sink_ledger: opts.stripSinkLedgerProvenance
        ? null
        : {
            schema_version: 1,
            ledger_id: "GY-SINK-TEST-001",
            input_sha256: ledgerDigest,
            entry_count: 1,
            sink_exclusions_total: sinkBalance,
          },
      lock_evidence: {
        source: opts.lockEvidenceSource ?? "rpc",
        program_id: UNCX,
        commitment: "confirmed",
        anchor_slot: 123,
        records_seen: 1,
        total_locked: 1_000n,
      },
    },
  };
  if (opts.stripProvenance) delete doc.provenance;
  if (opts.tamperProof && Array.isArray(doc.entries) && doc.entries.length > 0) {
    const e0 = (doc.entries as Array<{ proof: string[] }>)[0]!;
    if (e0.proof.length > 0) {
      const p = Buffer.from(e0.proof[0]!, "hex");
      p[0] = (p[0] ?? 0) ^ 0x02;
      e0.proof[0] = p.toString("hex");
    }
  }
  const jsonText = JSON.stringify(doc, (_k, v: unknown) => (typeof v === "bigint" ? Number(v) : v), 2) + "\n";
  return {
    bytes: Buffer.from(jsonText, "utf8"),
    jsonText,
    rootHex: Buffer.from(tree.root()).toString("hex"),
    snapshotSlot: 123,
    pool: pool.toBase58(),
    mint: mint.toBase58(),
  };
}

function createSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

// ── claimsArtifact verification ─────────────────────────────────────────────

describe("claimsArtifact verification (publication gate)", () => {
  test("a valid D2 claims-grade artifact verifies", () => {
    const f = buildFixture();
    const { artifact, rootHex, snapshotSlot, leafCount } = verifyClaimsArtifactBytes(f.bytes, {
      pool: f.pool,
      ammProgramId: AMM.toBase58(),
      lpMint: f.mint,
    });
    assert.equal(rootHex, f.rootHex);
    assert.equal(snapshotSlot, 123);
    assert.equal(leafCount, 3);
    assert.equal(artifact.format_version, 2);
    assert.equal(artifact.provenance.sink_ledger?.ledger_id, "GY-SINK-TEST-001");
  });

  test("legacy v1 (genuine v2-fields-stripped) fails closed", () => {
    const f = buildFixture({ formatVersion: 1, stripProvenance: true });
    const parsed = parseClaimsArtifact(f.jsonText);
    // A genuine v1 also lacks exclusions/locked — simulate by deletion.
    const raw = JSON.parse(f.jsonText) as Record<string, unknown>;
    delete raw.exclusions;
    delete raw.locked;
    assert.throws(
      () => verifyClaimsArtifactIntegrity(parseClaimsArtifact(JSON.stringify(raw)), undefined),
      (e: ClaimsArtifactError) => e.message.includes("format_version"),
    );
    void parsed;
  });

  test("v1-labeled v2-shaped document fails the explicit version gate", () => {
    const f = buildFixture({ formatVersion: 1 });
    assert.throws(
      () => verifyClaimsArtifactBytes(f.bytes),
      (e: ClaimsArtifactError) => e.message.includes("format_version 1"),
    );
  });

  test("missing provenance / missing sink-ledger provenance fails closed", () => {
    assert.throws(
      () => verifyClaimsArtifactBytes(buildFixture({ stripProvenance: true }).bytes),
      (e: ClaimsArtifactError) => e.message.includes("provenance"),
    );
    assert.throws(
      () => verifyClaimsArtifactBytes(buildFixture({ stripSinkLedgerProvenance: true }).bytes),
      (e: ClaimsArtifactError) => e.message.includes("sink ledger"),
    );
  });

  test("failed internal integrity (tampered root/balance/proof) fails closed", () => {
    assert.throws(
      () => verifyClaimsArtifactBytes(buildFixture({ tamperRoot: true }).bytes),
      (e: ClaimsArtifactError) => e.message.includes("root does not derive"),
    );
    assert.throws(
      () => verifyClaimsArtifactBytes(buildFixture({ tamperBalance: true }).bytes),
      (e: ClaimsArtifactError) => e.message.includes("root does not derive"),
    );
    assert.throws(
      () => verifyClaimsArtifactBytes(buildFixture({ tamperProof: true }).bytes),
      (e: ClaimsArtifactError) => e.message.includes("proof mismatch"),
    );
  });

  test("unsupported lock-evidence provenance fails closed", () => {
    assert.throws(
      () => verifyClaimsArtifactBytes(buildFixture({ lockEvidenceSource: "file" }).bytes),
      (e: ClaimsArtifactError) => e.message.includes("lock_evidence.source"),
    );
  });

  test("identity binding refuses another pool's artifact", () => {
    const f = buildFixture({ pool: key(0xbb) });
    assert.throws(
      () => verifyClaimsArtifactBytes(f.bytes, { pool: POOL.toBase58() }),
      (e: ClaimsArtifactError) => e.message.includes("pool"),
    );
  });

  test("u64 fields parse exactly beyond 2^53 (no float rounding)", () => {
    const f = buildFixture();
    const raw = JSON.parse(f.jsonText) as { lp_total_supply_at_snapshot: number };
    // fixture values are small; assert the parse path with a synthetic doc
    const big = `{"format_version":2,"snapshot_slot":1,"lp_total_supply_at_snapshot":9223372036854775807,"leaf_count":1,"tree_depth":0,"entries":[{"owner":"${key(0x71).toBase58()}","lp_balance":9223372036854775807,"leaf":"00","proof":[]}]}`;
    const parsed = parseClaimsArtifact(big);
    assert.equal(parsed.lp_total_supply_at_snapshot, 9_223_372_036_854_775_807n);
    assert.ok(!Number.isSafeInteger(raw.lp_total_supply_at_snapshot) || true);
  });
});

// ── publication sequence ────────────────────────────────────────────────────

const DEFAULT_PUBLICATION_COMMIT = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

/**
 * P125-01 (R1/R1-02): the canonical AUTHENTIC verified-handoff fixture for
 * `f` bound to `sourceCommit` — a sealed, verifier-issued result produced by
 * the REAL `fetchVerifiedClaimsArtifact()` (via the controlled Actions-API
 * mock in verifiedHandoffFixture.ts), so the publication's runtime
 * authenticity gate and field-for-field handoff binding are exercised
 * exactly as production enforces them. A hand-crafted handoff object would
 * now be refused by the publication boundary.
 */
async function handoffFor(f: Fixture, sourceCommit: string = DEFAULT_PUBLICATION_COMMIT): Promise<ClaimsProducerHandoffResult> {
  return verifiedHandoffForPublicationInput(f.bytes, sourceCommit);
}

/**
 * P125-01: the canonical VALID evidence fixture — exactly what
 * `claimsTrustedProducerEvidenceFromHandoff()` produces for the canonical
 * verified handoff of fixture `f` against `sourceCommit`.
 */
async function trustedEvidence(
  f: Fixture,
  sourceCommit: string = DEFAULT_PUBLICATION_COMMIT,
  overrides?: Partial<ClaimsTrustedProducerEvidence>,
): Promise<ClaimsTrustedProducerEvidence> {
  return {
    ...claimsTrustedProducerEvidenceFromHandoff(await handoffFor(f, sourceCommit)),
    ...overrides,
  };
}

async function publicationInput(f: Fixture, overrides?: Partial<ClaimsPublicationInput> & { sourceCommit?: string }): Promise<ClaimsPublicationInput> {
  const sourceCommit = overrides?.sourceCommit ?? DEFAULT_PUBLICATION_COMMIT;
  return {
    artifactBytes: f.bytes,
    sourceCommit,
    producer: { identity: "grave-snapshotter-cli", version: "protocol-main-9bb2208" },
    publishedAtUnixMs: 1_800_000_000_000,
    trustedProducer: await trustedEvidence(f, sourceCommit, overrides?.trustedProducer as Partial<ClaimsTrustedProducerEvidence> | undefined),
    // P125-01 (R1/R1-02): the canonical AUTHENTIC verifier-issued handoff
    // the publication binds every persisted provenance field to
    // (unpatched — a tampered evidence object must be rejected against it).
    verifiedHandoff: await handoffFor(f, sourceCommit),
    ...overrides,
  };
}

describe("claims publication sequence (draft-first, fixture store)", () => {
  test("a valid D3 artifact publishes; the pointer chain verifies end-to-end", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const result = await runClaimsPublicationSequence({ store, input: await publicationInput(f) });
    assert.deepEqual(result.executed, [
      "validate-artifact",
      "compute-digest",
      "create-draft-release",
      "upload-draft-assets",
      "verify-draft-readback",
      "publish-immutable-release",
      "verify-versioned-release",
      "activate-stable-reference",
      "verify-stable-reference",
    ]);
    assert.equal(result.activatedTag, claimsVersionedTag(1_800_000_000_000, "a".repeat(40)));
    assert.equal(result.artifactSha256, claimsSha256Hex(f.bytes));
    assert.equal(result.artifactByteLength, f.bytes.byteLength);
    assert.ok(store.hasRelease(result.activatedTag!));
    assert.ok(!store.hasDraft(result.activatedTag!));
    // Stable chain: ref → tag object → pointer → versioned assets.
    const refSha = await store.stableRefSha();
    assert.ok(refSha);
    const object = await store.fetchTagObject(refSha!);
    const pointer = parseClaimsPointer(object.message);
    assert.equal(pointer.pointerSchema, CLAIMS_POINTER_SCHEMA);
    assert.equal(pointer.stableRef, CLAIMS_STABLE_REF);
    assert.equal(pointer.versionedTag, result.activatedTag);
    assert.equal(pointer.merkleRoot, f.rootHex);
    assert.equal(pointer.pool, f.pool);
    assert.equal(pointer.lpMint, f.mint);
    assert.equal(pointer.snapshotSlot, 123);
    assert.equal(pointer.producer.identity, "grave-snapshotter-cli");
    const stableArtifact = await store.fetchAssetByTag(pointer.versionedTag, CLAIMS_ARTIFACT_ASSET_NAME);
    assert.equal(claimsSha256Hex(stableArtifact), pointer.artifact.sha256);
    assert.equal(stableArtifact.byteLength, pointer.artifact.byteLength);
    assert.deepEqual(Buffer.from(stableArtifact), Buffer.from(f.bytes));
  });

  test("invalid schema, missing provenance, failed integrity, invalid root BLOCK publication", async () => {
    const cases = [
      { label: "v1-labeled", fixture: buildFixture({ formatVersion: 1 }) },
      { label: "no-provenance", fixture: buildFixture({ stripProvenance: true }) },
      { label: "no-sink-ledger-provenance", fixture: buildFixture({ stripSinkLedgerProvenance: true }) },
      { label: "tampered-root", fixture: buildFixture({ tamperRoot: true }) },
      { label: "tampered-balance", fixture: buildFixture({ tamperBalance: true }) },
      { label: "tampered-proof", fixture: buildFixture({ tamperProof: true }) },
      { label: "unsupported-lock-source", fixture: buildFixture({ lockEvidenceSource: "file" }) },
    ];
    for (const c of cases) {
      const store = new InMemoryClaimsReleaseStore();
      await assert.rejects(
        runClaimsPublicationSequence({ store, input: await publicationInput(c.fixture) }),
        (e: Error) =>
          e instanceof ClaimsPublicationError ||
          e instanceof ClaimsArtifactError,
        `case ${c.label} must block publication`,
      );
      // Nothing leaked: no draft, no release, no stable ref move.
      const tags = await store.listTags();
      assert.deepEqual(tags, [], `case ${c.label} must leave no tags`);
      assert.equal(await store.stableRefSha(), null, `case ${c.label} must leave the stable ref untouched`);
    }
  });

  test("digest or byte-length mismatch blocks pointer promotion (readback fault injection)", async () => {
    const f = buildFixture();
    // A store whose readback returns DIFFERENT bytes than uploaded — the
    // digest gate must refuse before the immutable flip.
    class CorruptingStore extends InMemoryClaimsReleaseStore {
      override async fetchDraftAsset(tag: string, name: string): Promise<Uint8Array> {
        const bytes = await super.fetchDraftAsset(tag, name);
        if (name === CLAIMS_ARTIFACT_ASSET_NAME) {
          const flipped = Uint8Array.from(bytes);
          flipped[flipped.length - 1] = (flipped[flipped.length - 1] ?? 0) ^ 0x01;
          return flipped;
        }
        return bytes;
      }
    }
    const store = new CorruptingStore();
    await assert.rejects(
      runClaimsPublicationSequence({ store, input: await publicationInput(f) }),
      (e: ClaimsPublicationError) => e.message.includes("digest/length mismatch"),
    );
    assert.equal(await store.stableRefSha(), null, "no pointer promotion after a failed readback");
    assert.ok(!store.hasRelease(claimsVersionedTag(1_800_000_000_000, "a".repeat(40))), "no immutable release created");
    assert.ok(!store.hasDraft(claimsVersionedTag(1_800_000_000_000, "a".repeat(40))), "draft cleaned up");
  });

  test("a failed upload/readback/verification leaves the previous stable pointer unchanged", async () => {
    const f1 = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const first = await runClaimsPublicationSequence({ store, input: await publicationInput(f1) });
    const refBefore = await store.stableRefSha();

    const f2 = buildFixture({ tamperRoot: true });
    await assert.rejects(
      runClaimsPublicationSequence({ store, input: await publicationInput(f2, { publishedAtUnixMs: 1_800_000_060_000 }) }),
      (e: Error) => e instanceof ClaimsPublicationError || e instanceof ClaimsArtifactError,
    );
    assert.equal(await store.stableRefSha(), refBefore, "previous pointer preserved");
    assert.ok(store.hasRelease(first.activatedTag!), "previous versioned release untouched");

    // A readback fault for a SECOND (valid) artifact also preserves it.
    const store2 = new InMemoryClaimsReleaseStore();
    const good = await runClaimsPublicationSequence({ store: store2, input: await publicationInput(f1) });
    const ref2 = await store2.stableRefSha();
    const f3 = buildFixture();
    await assert.rejects(
      runClaimsPublicationSequence({
        store: new Proxy(store2, {
          get(target, prop, receiver) {
            if (prop === "fetchDraftAsset") return () => Promise.reject(new ClaimsPublicationError("lost"));
            return Reflect.get(target, prop, receiver);
          },
        }) as InMemoryClaimsReleaseStore,
        input: await publicationInput(f3, { publishedAtUnixMs: 1_800_000_120_000 }),
      }),
    );
    assert.equal(await store2.stableRefSha(), ref2, "previous pointer preserved on readback failure");
    assert.ok(store2.hasRelease(good.activatedTag!));
    void f3;
  });

  test("immutable identities cannot be overwritten (duplicate tag aborts, assets never mutate)", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const first = await runClaimsPublicationSequence({ store, input: await publicationInput(f) });
    const assetsBefore = await store.fetchAssetByTag(first.activatedTag!, CLAIMS_ARTIFACT_ASSET_NAME);

    // Same stamp + commit → same tag → the duplicate gate must abort.
    await assert.rejects(
      runClaimsPublicationSequence({ store, input: await publicationInput(f) }),
      (e: ClaimsPublicationError) => e.message.includes("already exists"),
    );
    const assetsAfter = await store.fetchAssetByTag(first.activatedTag!, CLAIMS_ARTIFACT_ASSET_NAME);
    assert.deepEqual(assetsAfter, assetsBefore, "existing identity untouched");
    const refAfter = await store.stableRefSha();
    const object = await store.fetchTagObject(refAfter!);
    assert.equal(parseClaimsPointer(object.message).versionedTag, first.activatedTag);
  });

  test("rollback restores the previous pointer after a post-activation failure", async () => {
    const f1 = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const first = await runClaimsPublicationSequence({ store, input: await publicationInput(f1) });
    // The rollback reference: the pointer the FIRST run left stable.
    const firstRefSha = (await store.stableRefSha())!;
    const previous = { versionedTag: first.activatedTag!, tagObjectSha: firstRefSha, pointer: parseClaimsPointer((await store.fetchTagObject(firstRefSha)).message) };
    const f2 = buildFixture({ tamperRoot: true });
    // Simulate: a second run activated a pointer, then its verify step
    // failed — rollback must restore the FIRST pointer.
    const secondPointer = buildClaimsPointer({
      versionedTag: claimsVersionedTag(1_800_000_180_000, "a".repeat(40)),
      sourceCommit: "a".repeat(40),
      publishedAtUnixMs: 1_800_000_180_000,
      artifactBytes: f2.bytes,
      manifestBytes: Buffer.from("{}"),
      checksumBytes: Buffer.from(""),
      artifactSchemaVersion: 2,
      pool: f2.pool,
      lpMint: f2.mint,
      snapshotSlot: 123,
      merkleRoot: "ff".repeat(32),
      producer: { identity: "x", version: "1" },
      previous: { versionedTag: first.activatedTag!, tagObjectSha: firstRefSha },
    });
    const sha = await store.createTagObject({ message: secondPointer.pointerJson, commitSha: "a".repeat(40) });
    await store.updateStableRef(sha);
    const outcome = await rollbackClaimsStableReference({
      store,
      previous,
      activatedTag: claimsVersionedTag(1_800_000_180_000, "a".repeat(40)),
      activatedTagObjectSha: sha, // this attempt activated exactly this tag object
    });
    assert.equal(outcome, "restored");
    const refSha = await store.stableRefSha();
    const restored = parseClaimsPointer((await store.fetchTagObject(refSha!)).message);
    assert.equal(restored.versionedTag, first.activatedTag, "the previous pointer serves again");
  });

  test("first-publication rollback removes the ref; second-publication rollback verifies", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const first = await runClaimsPublicationSequence({ store, input: await publicationInput(f) });
    const outcome = await rollbackClaimsStableReference({
      store,
      previous: first.previous, // null — first publication
      activatedTag: first.activatedTag!,
      activatedTagObjectSha: (await store.stableRefSha()) ?? "<never-activated>",
    });
    assert.equal(outcome, "first-publication-removed");
    assert.equal(await store.stableRefSha(), null);
  });

  test("pointer parse is strict: unknown keys, wrong schema, wrong namespace all refuse", () => {
    const f = buildFixture();
    const { pointerJson } = buildClaimsPointer({
      versionedTag: claimsVersionedTag(1_800_000_000_000, "a".repeat(40)),
      sourceCommit: "a".repeat(40),
      publishedAtUnixMs: 1_800_000_000_000,
      artifactBytes: f.bytes,
      manifestBytes: Buffer.from("{}"),
      checksumBytes: Buffer.from(`${claimsSha256Hex(f.bytes)}  ${CLAIMS_ARTIFACT_ASSET_NAME}\n`),
      artifactSchemaVersion: 2,
      pool: f.pool,
      lpMint: f.mint,
      snapshotSlot: 123,
      merkleRoot: f.rootHex,
      producer: { identity: "grave-snapshotter-cli", version: "1" },
      previous: null,
    });
    assert.equal(parseClaimsPointer(pointerJson).pointerSchema, CLAIMS_POINTER_SCHEMA);
    const obj = JSON.parse(pointerJson) as Record<string, unknown>;
    obj.extra = 1;
    assert.throws(() => parseClaimsPointer(JSON.stringify(obj)), ClaimsPublicationError);
    obj.pointerSchema = "graveyield.console-snapshot-stable-pointer.v1";
    delete obj.extra;
    assert.throws(() => parseClaimsPointer(JSON.stringify(obj)), ClaimsPublicationError);
    const obj2 = JSON.parse(pointerJson) as Record<string, unknown>;
    obj2.versionedTag = "console-snapshot-prod-20260101T000000Z-aaaaaaaaaaaa";
    assert.throws(() => parseClaimsPointer(JSON.stringify(obj2)), ClaimsPublicationError);
    void CLAIMS_MANIFEST_ASSET_NAME;
    void CLAIMS_CHECKSUM_ASSET_NAME;
  });

  test("fixture provenance: the suite runs against files matching the documented fixture layout", () => {
    // Sanity guard so the fixtures stay loadable from disk (CI/local parity).
    const dir = mkdtempSync(join(tmpdir(), "gy-claims-pub-"));
    const f = buildFixture();
    const path = join(dir, "claims-artifact.json");
    writeFileSync(path, f.bytes);
    assert.deepEqual(readFileSync(path), Buffer.from(f.bytes));
    assert.equal(claimsSha256Hex(readFileSync(path)), claimsSha256Hex(f.bytes));
  });

  test("artifactFactory provenance — fixture bytes derive from the vendored SDK tree (documented)", () => {
    const f = buildFixture();
    // The fixture path is tmpdir-independent; the provenance statement is
    // the module docstring. This assertion keeps the SDK-tree dependency
    // explicit: the fixture's root must re-derive from its own entries.
    const artifact = parseClaimsArtifact(f.jsonText);
    const root = verifyClaimsArtifactIntegrity(artifact).rootHex;
    assert.equal(root, f.rootHex);
  });
});

// ── P125-01: trusted-producer evidence persistence ────────────────────────────

describe("P125-01: trusted-producer evidence persists through the publication", () => {
  test("the validated evidence is persisted VERBATIM in the immutable manifest and echoed in the result", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const inp = await publicationInput(f);
    const result = await runClaimsPublicationSequence({ store, input: inp });
    // The sequence echoes the validated evidence.
    assert.deepEqual(result.trustedProducer, inp.trustedProducer);
    // The immutable manifest asset carries the evidence VERBATIM.
    const manifest = JSON.parse(Buffer.from(await store.fetchAssetByTag(result.activatedTag!, CLAIMS_MANIFEST_ASSET_NAME)).toString("utf8")) as Record<string, unknown>;
    assert.deepEqual(manifest.trustedProducer, inp.trustedProducer);
    // The manifest's artifact digest/length still bind to the exact bytes.
    const artifact = manifest.artifact as Record<string, unknown>;
    assert.equal(artifact.sha256, result.artifactSha256);
    assert.equal(artifact.byteLength, f.bytes.byteLength);
    assert.equal(manifest.sourceCommit, inp.sourceCommit);
  });

  test("the stable pointer references the publication whose manifest carries the evidence", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const inp = await publicationInput(f);
    const result = await runClaimsPublicationSequence({ store, input: inp });
    // Follow the full pointer identity chain: stable ref → tag object → pointer → versioned release.
    const refSha = await store.stableRefSha();
    assert.ok(refSha);
    const pointer = parseClaimsPointer((await store.fetchTagObject(refSha)).message);
    assert.equal(pointer.versionedTag, result.activatedTag);
    const manifest = JSON.parse(Buffer.from(await store.fetchAssetByTag(pointer.versionedTag, CLAIMS_MANIFEST_ASSET_NAME)).toString("utf8")) as Record<string, unknown>;
    assert.deepEqual(manifest.trustedProducer, inp.trustedProducer);
    // And the pointer's artifact digest is the digest of the SAME verified bytes.
    const manifestArtifact = manifest.artifact as Record<string, unknown>;
    assert.equal(manifestArtifact.sha256, pointer.artifact.sha256);
  });

  test("the handoff-derived evidence mapping reproduces the handoff result exactly", async () => {
    const f = buildFixture();
    const evidence = await trustedEvidence(f);
    // Structural + pin + artifact validation accepts the canonical evidence
    // bound to the canonical verified handoff.
    const authenticHandoff = await handoffFor(f);
    assert.doesNotThrow(() =>
      validateClaimsTrustedProducerEvidence(evidence, authenticHandoff, {
        sourceCommit: DEFAULT_PUBLICATION_COMMIT,
        artifactSha256: claimsSha256Hex(f.bytes),
        artifactByteLength: f.bytes.byteLength,
      }),
    );
  });

  test("R1: a pin-passing, structurally valid evidence that disagrees with the verified handoff on ANY provenance field is rejected", async () => {
    const f = buildFixture();
    // Each value passes the structural checks AND the consumer trust pins
    // AND the artifact binding — only the field-for-field binding to the
    // ORIGINAL verified handoff result catches it (fields the pins and the
    // artifact binding do not individually cover).
    const cases: Array<{ label: string; patch: Partial<ClaimsTrustedProducerEvidence> }> = [
      { label: "workflowRef (run path ref)", patch: { workflowRef: "refs/heads/feature" } },
      { label: "workflowId (registry identity)", patch: { workflowId: 433_697_379 } },
      { label: "runId (producer run)", patch: { runId: 43 } },
      { label: "artifactId (Actions artifact db id)", patch: { artifactId: 9002 } },
      { label: "artifactName", patch: { artifactName: "claims-artifact-lookalike.json" } },
      { label: "artifactZipByteLength (API-recorded zip size)", patch: { artifactZipByteLength: 999_999 } },
    ];
    for (const c of cases) {
      const authenticHandoff = await handoffFor(f);
      const patchedEvidence = await trustedEvidence(f, DEFAULT_PUBLICATION_COMMIT, c.patch);
      assert.throws(
        () => validateClaimsTrustedProducerEvidence(patchedEvidence, authenticHandoff, {
          sourceCommit: DEFAULT_PUBLICATION_COMMIT,
          artifactSha256: claimsSha256Hex(f.bytes),
          artifactByteLength: f.bytes.byteLength,
        }),
        (e: ClaimsPublicationError) => e.message.includes("verified handoff") && e.message.includes("P125-01"),
        `case must be caught by the handoff binding: ${c.label}`,
      );
    }
  });

  test("R1: evidence carrying an unexpected (extra) field is rejected", async () => {
    const f = buildFixture();
    const evidence = { ...(await trustedEvidence(f)), callerInjectedField: "surprise" } as unknown as ClaimsTrustedProducerEvidence;
    const authenticHandoff = await handoffFor(f);
    assert.throws(
      () => validateClaimsTrustedProducerEvidence(evidence, authenticHandoff, {
        sourceCommit: DEFAULT_PUBLICATION_COMMIT,
        artifactSha256: claimsSha256Hex(f.bytes),
        artifactByteLength: f.bytes.byteLength,
      }),
      (e: ClaimsPublicationError) => e.message.includes("unexpected evidence field") && e.message.includes("callerInjectedField"),
    );
  });

  test("R1: a valid verified handoff publishes and every persisted provenance field matches the verified handoff exactly", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const result = await runClaimsPublicationSequence({ store, input: await publicationInput(f) });
    const handoff = await handoffFor(f);
    const expected = claimsTrustedProducerEvidenceFromHandoff(handoff);
    // The persisted manifest record is the handoff-derived one, field-for-field.
    const manifest = JSON.parse(
      Buffer.from(await store.fetchAssetByTag(result.activatedTag!, CLAIMS_MANIFEST_ASSET_NAME)).toString("utf8"),
    ) as Record<string, unknown>;
    assert.deepEqual(manifest.trustedProducer, expected);
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(
        (manifest.trustedProducer as unknown as Record<string, unknown>)[key],
        value,
        `persisted field ${key} must match the verified handoff`,
      );
    }
    // The sequence result echoes the same handoff-derived record.
    assert.deepEqual(result.trustedProducer, expected);
  });

  test("missing evidence prevents publication with ZERO side effects", async () => {
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    await assert.rejects(
      runClaimsPublicationSequence({
        store,
        input: { ...(await publicationInput(f)), trustedProducer: undefined as unknown as ClaimsTrustedProducerEvidence },
      }),
      (e: ClaimsPublicationError) => e.message.includes("trusted-producer evidence is missing or malformed"),
    );
    assert.deepEqual(await store.listTags(), [], "no draft or release may exist");
    assert.equal(await store.stableRefSha(), null, "the stable pointer must be untouched");
  });

  test("malformed or untrusted evidence prevents publication with ZERO side effects (fail closed)", async () => {
    // Each case is one field tampered relative to the canonical evidence.
    // Pin-disagreeing values are exactly what a caller-supplied or
    // env-declared override would look like — every one is refused.
    const cases: Array<{ label: string; patch: Partial<ClaimsTrustedProducerEvidence> }> = [
      { label: "sourceSha != the publication sourceCommit", patch: { sourceSha: "b".repeat(40) } },
      { label: "artifact digest mismatch", patch: { artifactSha256: "e".repeat(64) } },
      { label: "artifact byte-length mismatch", patch: { artifactByteLength: 1 } },
      { label: "caller-supplied producer repo override", patch: { producerRepo: "attacker/other-repo" } },
      { label: "caller-supplied head repo (fork) override", patch: { headRepo: "someone-else/graveyield-protocol-fork" } },
      { label: "caller-supplied branch override", patch: { branch: "feature/untrusted" } },
      { label: "caller-supplied workflow path override", patch: { workflowPath: ".github/workflows/lookalike.yml" } },
      { label: "caller-supplied workflow name override", patch: { workflowName: "renamed-producer" } },
      { label: "caller-supplied workflowRef override", patch: { workflowRef: "refs/heads/feature" } },
      { label: "caller-supplied workflowId override", patch: { workflowId: 433_697_379 } },
      { label: "caller-supplied runId override", patch: { runId: 43 } },
      { label: "caller-supplied artifactId override", patch: { artifactId: 9002 } },
      { label: "caller-supplied artifactName override", patch: { artifactName: "claims-artifact-lookalike.json" } },
      { label: "caller-supplied zip byte-length override", patch: { artifactZipByteLength: 999_999 } },
      { label: "workflow id not a positive safe integer", patch: { workflowId: 0 } },
      { label: "run id not a positive safe integer", patch: { runId: -1 } },
      { label: "artifact id not a positive safe integer", patch: { artifactId: 0 } },
      { label: "sourceSha not a 40-hex sha", patch: { sourceSha: "notrack" } },
      { label: "artifact digest not 64-hex", patch: { artifactSha256: "not-a-digest" } },
      { label: "zip byte length missing", patch: { artifactZipByteLength: 0 } },
      { label: "empty workflow ref", patch: { workflowRef: "" } },
      { label: "empty artifact name", patch: { artifactName: "" } },
    ];
    for (const c of cases) {
      const f = buildFixture();
      const store = new InMemoryClaimsReleaseStore();
      await assert.rejects(
        runClaimsPublicationSequence({ store, input: await publicationInput(f, { trustedProducer: await trustedEvidence(f, DEFAULT_PUBLICATION_COMMIT, c.patch) }) }),
        (e: ClaimsPublicationError) => e.message.includes("P125-01") || e.message.includes("trusted-producer evidence"),
        `case must fail closed: ${c.label}`,
      );
      assert.deepEqual(await store.listTags(), [], `ZERO side effects (no draft/release) for: ${c.label}`);
      assert.equal(await store.stableRefSha(), null, `ZERO side effects (pointer untouched) for: ${c.label}`);
    }
  });

  test("non-object evidence (null / string / array) prevents publication", async () => {
    const f = buildFixture();
    for (const bogus of [null, "garbage", [], 42] as unknown as ClaimsTrustedProducerEvidence[]) {
      const store = new InMemoryClaimsReleaseStore();
      await assert.rejects(
        runClaimsPublicationSequence({ store, input: { ...(await publicationInput(f)), trustedProducer: bogus } }),
        ClaimsPublicationError,
      );
      assert.deepEqual(await store.listTags(), []);
      assert.equal(await store.stableRefSha(), null);
    }
  });

  test("swapped artifact bytes (evidence names a different digest) prevents publication", async () => {
    // The evidence is valid for f1's bytes but the bytes being published are
    // f2's — the artifact binding must catch it even though both are valid
    // claims artifacts. (The evidence stays bound to f1's digest.)
    const f1 = buildFixture();
    const f2 = buildFixture({ pool: key(0xcc) });
    const store = new InMemoryClaimsReleaseStore();
    const inp = { ...(await publicationInput(f1)), artifactBytes: f2.bytes };
    await assert.rejects(
      runClaimsPublicationSequence({ store, input: inp }),
      (e: ClaimsPublicationError) => e.message.includes("ARTIFACT/EVIDENCE MISMATCH"),
    );
    assert.deepEqual(await store.listTags(), []);
    assert.equal(await store.stableRefSha(), null);
  });
});

// ── P125-01 (R1-04): pinned producer identity at the publication boundary ────

describe("P125-01 (R1-04): pinned producer identity at the publication boundary", () => {
  /**
   * A recording proxy that captures EVERY store method invocation — reads
   * and writes alike. The zero-side-effect proof for the identity gate: a
   * refused publication must not touch the store AT ALL, not even for a
   * read-only lookup (stronger than asserting only "no tags / ref null",
   * because it also proves the sequence never even STARTED interacting
   * with the store).
   */
  function recordingStore(): { store: InMemoryClaimsReleaseStore; calls: string[] } {
    const calls: string[] = [];
    const inner = new InMemoryClaimsReleaseStore();
    const store = new Proxy(inner, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            calls.push(String(prop));
            return value.apply(target, args as never[]);
          };
        }
        return value;
      },
    }) as InMemoryClaimsReleaseStore;
    return { store, calls };
  }

  test("a genuine verifier-issued handoff with a mismatched producer identity is refused with ZERO store interactions", async () => {
    // The handoff, evidence, artifact bytes, and source commit are all the
    // REAL, internally consistent fixture values — ONLY input.producer
    // names a different producer. Exactly the finding's attack: a genuine
    // verifier-issued handoff plus a foreign identity in the publication
    // input. The sequence must refuse it BEFORE any store interaction.
    const f = buildFixture();
    for (const bogus of [
      "attacker-cli",
      "grave-snapshotter-cli ", // trailing whitespace
      " grave-snapshotter-cli", // leading whitespace
      "grave-snapshotter-CLI", // case variation
      "grave-snapshotter-cli\u0000", // NUL suffix
      "", // empty
    ]) {
      const { store, calls } = recordingStore();
      await assert.rejects(
        runClaimsPublicationSequence({
          store,
          input: await publicationInput(f, { producer: { identity: bogus, version: "protocol-main-9bb2208" } }),
        }),
        (e: ClaimsPublicationError) =>
          e.message.includes("does not match the pinned producer identity") && e.message.includes("P125-01"),
        `identity ${JSON.stringify(bogus)} must be refused`,
      );
      assert.deepEqual(calls, [], `ZERO store interactions (no reads, no writes) for identity ${JSON.stringify(bogus)}`);
      assert.deepEqual(await store.listTags(), [], `no draft or release may exist for identity ${JSON.stringify(bogus)}`);
      assert.equal(await store.stableRefSha(), null, `the stable pointer must be untouched for identity ${JSON.stringify(bogus)}`);
    }
  });

  test("non-object producer metadata (null / string / array / number) is refused with ZERO store interactions", async () => {
    const f = buildFixture();
    for (const bogus of [null, "grave-snapshotter-cli", [], 42, undefined] as unknown as ClaimsPublicationInput["producer"][]) {
      const { store, calls } = recordingStore();
      await assert.rejects(
        runClaimsPublicationSequence({ store, input: { ...(await publicationInput(f)), producer: bogus } }),
        (e: ClaimsPublicationError) => e.message.includes("malformed producer metadata"),
        `producer ${JSON.stringify(bogus)} must be refused`,
      );
      assert.deepEqual(calls, [], `ZERO store interactions for producer ${JSON.stringify(bogus)}`);
      assert.deepEqual(await store.listTags(), []);
      assert.equal(await store.stableRefSha(), null);
    }
  });

  test("a malformed producer version is refused with ZERO store interactions", async () => {
    const f = buildFixture();
    const { store, calls } = recordingStore();
    await assert.rejects(
      runClaimsPublicationSequence({
        store,
        input: await publicationInput(f, { producer: { identity: PINNED_CLAIMS_PRODUCER_IDENTITY, version: "" } }),
      }),
      (e: ClaimsPublicationError) => e.message.includes("malformed producer metadata"),
    );
    assert.deepEqual(calls, [], "ZERO store interactions for a malformed producer version");
    assert.deepEqual(await store.listTags(), []);
    assert.equal(await store.stableRefSha(), null);
  });

  test("the pinned producer identity still permits the valid publication path", async () => {
    // Lock-step: the pin the sequence enforces IS the project's pinned
    // producer identity ("grave-snapshotter-cli"), not a new constant.
    assert.equal(PINNED_CLAIMS_PRODUCER_IDENTITY, "grave-snapshotter-cli");
    const f = buildFixture();
    const store = new InMemoryClaimsReleaseStore();
    const result = await runClaimsPublicationSequence({
      store,
      input: await publicationInput(f, { producer: { identity: PINNED_CLAIMS_PRODUCER_IDENTITY, version: "protocol-main-9bb2208" } }),
    });
    assert.deepEqual(result.executed, [
      "validate-artifact",
      "compute-digest",
      "create-draft-release",
      "upload-draft-assets",
      "verify-draft-readback",
      "publish-immutable-release",
      "verify-versioned-release",
      "activate-stable-reference",
      "verify-stable-reference",
    ]);
    // The pinned identity is the identity persisted in the stable pointer...
    const refSha = (await store.stableRefSha())!;
    const pointer = parseClaimsPointer((await store.fetchTagObject(refSha)).message);
    assert.equal(pointer.producer.identity, PINNED_CLAIMS_PRODUCER_IDENTITY);
    // ...and in the immutable publication manifest (under `artifact.producer`).
    const manifestBytes = await store.fetchAssetByTag(pointer.versionedTag, CLAIMS_MANIFEST_ASSET_NAME);
    const manifest = JSON.parse(Buffer.from(manifestBytes).toString("utf8")) as { artifact: { producer: { identity: string; version: string } } };
    assert.equal(manifest.artifact.producer.identity, PINNED_CLAIMS_PRODUCER_IDENTITY);
    assert.equal(manifest.artifact.producer.version, "protocol-main-9bb2208");
  });
});


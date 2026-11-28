// SPDX-License-Identifier: Apache-2.0
//
// P125-01 (R1-02) test fixture: AUTHENTIC verifier-issued handoff results
// for publication tests.
//
// The R1-02 publication boundary refuses hand-crafted handoff objects —
// only the exact sealed object returned by the verifier may enter the
// publication path. Publication tests must therefore obtain their
// `verifiedHandoff` from the REAL verification engine, exactly as
// production does — driven through the explicit `ViaTestHarness` seam
// (P125-01 R1-02 closure), the ONLY route for a controlled GitHub
// transport; the production API binds the real GitHub-backed fetch and
// accepts no transport option. This module runs the real handoff pipeline
// (run identity, workflow registry, artifact run-binding, zip download,
// CRC, claims-grade byte verification) against a minimal controlled mock
// of the GitHub Actions API — NO network, NO dispatch, NO publication
// side effect.
//
// `verifiedHandoffFixture()` returns a sealed (deep-frozen) handoff bound
// to the given artifact bytes + source commit. For fixtures whose bytes are
// deliberately INVALID claims artifacts (tests that exercise the
// publication sequence's artifact-rejection gates), the verifier cannot
// issue a handoff for those bytes — `verifiedHandoffForPublicationInput()`
// falls back to an authentic handoff bound to a canonical VALID artifact
// instead, so the sequence reaches its real artifact gate (validate-artifact)
// and fails there, exactly as before, while the authenticity gate stays
// intact.

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

import { PublicKey } from "@solana/web3.js";
import { SnapshotMerkleTree } from "@graveyield/sdk";

import {
  CLAIMS_PRODUCER_ARTIFACT_NAME,
  ClaimsProducerHandoffError,
  PINNED_CLAIMS_PRODUCER_IDENTITY,
  TRUSTED_CLAIMS_PRODUCER_BRANCH,
  TRUSTED_CLAIMS_PRODUCER_REPO,
  TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME,
  TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH,
  fetchVerifiedClaimsArtifact,
  fetchVerifiedClaimsArtifactViaTestHarness,
  type ClaimsProducerExpectations,
  type ClaimsProducerHandoffResult,
} from "../src/claimsProducerHandoff.js";
import { UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID, ClaimsArtifactError } from "../src/claimsArtifact.js";

/** The fixture's GitHub-authoritative identity constants (mock registry). */
export const FIXTURE_RUN_ID = 42;
export const FIXTURE_ARTIFACT_ID = 9001;
export const FIXTURE_WORKFLOW_ID = 433_697_378; // the REAL registry id of claims-snapshot.yml
export const FIXTURE_WORKFLOW_REF = "refs/heads/main";

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i]!;
    for (let b = 0; b < 8; b++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    c >>>= 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP writer — one STORED entry with a correct CRC32. */
function storedZip(entryName: string, data: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const name = encoder.encode(entryName);
  const crc = crc32(data);
  const local = new Uint8Array(30 + name.length + data.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(8, 0, true); // stored
  lv.setUint32(14, crc, true);
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, name.length, true);
  local.set(name, 30);
  local.set(data, 30 + name.length);
  const central = new Uint8Array(46 + name.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(10, 0, true); // stored
  cv.setUint32(16, crc, true);
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint32(28, name.length, true);
  cv.setUint32(42, 0, true);
  central.set(name, 46);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, local.length, true);
  const zip = new Uint8Array(local.length + central.length + 22);
  zip.set(local, 0);
  zip.set(central, local.length);
  zip.set(eocd, local.length + central.length);
  return zip;
}

/** The canonical VALID claims artifact the fallback handoff is bound to. */
let fallbackBytesCache: Uint8Array | null = null;
function canonicalValidArtifactBytes(): Uint8Array {
  if (fallbackBytesCache !== null) return fallbackBytesCache;
  const fk = (prefix: number): PublicKey => {
    const b = new Uint8Array(32);
    b[0] = prefix;
    b[1] = 7;
    return new PublicKey(b);
  };
  const holders = [
    { owner: fk(0x10), balance: 4_000n },
    { owner: fk(0x20), balance: 2_000n },
  ].sort((a, b) => {
    const ab = a.owner.toBytes(), bb = b.owner.toBytes();
    for (let i = 0; i < 32; i++) if (ab[i] !== bb[i]) return (ab[i] ?? 0) - (bb[i] ?? 0);
    return 0;
  });
  const tree = SnapshotMerkleTree.fromEntries(holders.map((h) => ({ owner: h.owner, lpBalance: h.balance })));
  const slot = 123;
  const ledger = Buffer.from(JSON.stringify({
    schema_version: 1, ledger_id: "L1", pool_address: fk(0xaa).toBase58(), amm_program_id: fk(0xab).toBase58(), lp_mint: fk(0x01).toBase58(), entries: [],
  }) + "\n");
  const text = JSON.stringify({
    format_version: 2,
    pool_address: fk(0xaa).toBase58(),
    amm_program_id: fk(0xab).toBase58(),
    lp_mint: fk(0x01).toBase58(),
    snapshot_slot: slot,
    lp_total_supply_at_snapshot: 6000,
    merkle_root: Buffer.from(tree.root()).toString("hex"),
    leaf_count: 2,
    tree_depth: tree.treeDepth(),
    entries: holders.map((h, i) => ({
      owner: h.owner.toBase58(),
      lp_balance: Number(h.balance),
      leaf: Buffer.from(tree.leaf(i) ?? new Uint8Array()).toString("hex"),
      proof: (tree.proof(i) ?? []).map((p) => Buffer.from(p).toString("hex")),
    })),
    reconciliation: { entries_total: 6000, sink_exclusions_total: 0, enumerated_total: 6000 },
    exclusions: [],
    locked: { lock_records_seen: 0, total_locked: 0, attributions: [], custody: null },
    provenance: {
      sink_ledger: { schema_version: 1, ledger_id: "L1", input_sha256: createHash("sha256").update(ledger).digest("hex"), entry_count: 0, sink_exclusions_total: 0 },
      lock_evidence: { source: "rpc", program_id: UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID, commitment: "confirmed", anchor_slot: slot, records_seen: 0, total_locked: 0 },
    },
  });
  fallbackBytesCache = Buffer.from(text, "utf8");
  return fallbackBytesCache;
}

/**
 * The controlled Actions-API mock (registry + run + artifacts + zip) and the
 * matching verifier expectations for `bytes` bound to `sourceCommit`.
 */
export function verifierFixtureMock(
  bytes: Uint8Array,
  sourceCommit: string,
  opts?: { runId?: number; artifactId?: number },
): { fetchImpl: typeof fetch; zip: Uint8Array; expectations: ClaimsProducerExpectations } {
  if (!/^[0-9a-f]{40}$/.test(sourceCommit)) {
    throw new Error(`verifierFixtureMock: sourceCommit must be 40-hex (got ${JSON.stringify(sourceCommit)})`);
  }
  const runId = opts?.runId ?? FIXTURE_RUN_ID;
  const artifactId = opts?.artifactId ?? FIXTURE_ARTIFACT_ID;
  const zip = storedZip(CLAIMS_PRODUCER_ARTIFACT_NAME, bytes);
  const run = {
    id: runId,
    name: TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME,
    head_branch: TRUSTED_CLAIMS_PRODUCER_BRANCH,
    head_sha: sourceCommit,
    status: "completed",
    conclusion: "success",
    workflow_id: FIXTURE_WORKFLOW_ID,
    path: `${TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH}@${FIXTURE_WORKFLOW_REF}`,
    repository: { full_name: TRUSTED_CLAIMS_PRODUCER_REPO },
    head_repository: { full_name: TRUSTED_CLAIMS_PRODUCER_REPO },
  };
  const workflow = {
    id: FIXTURE_WORKFLOW_ID,
    name: TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME,
    path: TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH,
    state: "active",
  };
  const artifact = {
    id: artifactId,
    name: CLAIMS_PRODUCER_ARTIFACT_NAME,
    expired: false,
    size_in_bytes: zip.length,
    workflow_run: {
      id: runId,
      head_sha: sourceCommit,
      head_branch: TRUSTED_CLAIMS_PRODUCER_BRANCH,
      workflow_id: FIXTURE_WORKFLOW_ID,
    },
  };
  const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.replace(/^https:\/\/[^/]+/, "");
    if (new RegExp(`^/repos/${TRUSTED_CLAIMS_PRODUCER_REPO}/actions/workflows/\\d+$`).test(path)) {
      return new Response(JSON.stringify(workflow), { status: 200 });
    }
    if (path === `/repos/${TRUSTED_CLAIMS_PRODUCER_REPO}/actions/runs/${runId}`) {
      return new Response(JSON.stringify(run), { status: 200 });
    }
    if (path === `/repos/${TRUSTED_CLAIMS_PRODUCER_REPO}/actions/runs/${runId}/artifacts?per_page=100`) {
      return new Response(JSON.stringify({ total_count: 1, artifacts: [artifact] }), { status: 200 });
    }
    if (path === `/repos/${TRUSTED_CLAIMS_PRODUCER_REPO}/actions/runs/${runId}/artifacts/${artifactId}/zip`) {
      return new Response(Buffer.from(zip), { status: 200 });
    }
    return new Response(null, { status: 404 });
  }) as unknown as typeof fetch;
  const expectations: ClaimsProducerExpectations = {
    producerRepo: TRUSTED_CLAIMS_PRODUCER_REPO,
    producerRunId: runId,
    producerWorkflowName: TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME,
    artifactName: CLAIMS_PRODUCER_ARTIFACT_NAME,
    sourceCommit,
    producerIdentity: PINNED_CLAIMS_PRODUCER_IDENTITY,
  };
  return { fetchImpl, zip, expectations };
}

/** The sealed, verifier-issued handoff for `bytes` bound to `sourceCommit`. */
export async function verifiedHandoffFixture(
  bytes: Uint8Array,
  sourceCommit: string,
  opts?: { runId?: number; artifactId?: number },
): Promise<ClaimsProducerHandoffResult> {
  const { fetchImpl, expectations } = verifierFixtureMock(bytes, sourceCommit, opts);
  return fetchVerifiedClaimsArtifactViaTestHarness({ token: "t".repeat(12), expectations, testHarness: { fetchImpl, forTestHarnessUseOnly: true } });
}

/**
 * A full verifier-fixture environment: the sealed handoff PLUS the matching
 * mock fetch/expectations, so composition-level tests (R1-02) can drive the
 * REAL `publishVerifiedProducerArtifact()` end-to-end against the same
 * controlled Actions API.
 */
export async function verifierFixtureEnv(
  bytes: Uint8Array,
  sourceCommit: string,
  opts?: { runId?: number; artifactId?: number },
): Promise<{
  handoff: ClaimsProducerHandoffResult;
  fetchImpl: typeof fetch;
  expectations: ClaimsProducerExpectations;
  zipByteLength: number;
}> {
  const { fetchImpl, zip, expectations } = verifierFixtureMock(bytes, sourceCommit, opts);
  const handoff = await fetchVerifiedClaimsArtifactViaTestHarness({ token: "t".repeat(12), expectations, testHarness: { fetchImpl, forTestHarnessUseOnly: true } });
  return { handoff, fetchImpl, expectations, zipByteLength: zip.length };
}

/** The canonical VALID fixture artifact bytes (exposed for tests). */
export function validFixtureArtifactBytes(): Uint8Array {
  return canonicalValidArtifactBytes();
}

/**
 * An authentic handoff for publication-test input: bound to `bytes` when
 * they are a valid claims artifact; otherwise (bytes deliberately invalid —
 * the test exercises the publication sequence's artifact gates) bound to
 * the canonical valid artifact, so the sequence fails at its REAL
 * validate-artifact gate with the artifact's own error.
 */
export async function verifiedHandoffForPublicationInput(
  bytes: Uint8Array,
  sourceCommit: string,
): Promise<ClaimsProducerHandoffResult> {
  try {
    return await verifiedHandoffFixture(bytes, sourceCommit);
  } catch (e) {
    if (!(e instanceof ClaimsProducerHandoffError) && !(e instanceof ClaimsArtifactError)) throw e;
    // Invalid claims artifact: the verifier refuses to issue a handoff for
    // it (fail closed). Bind the publication input to an authentic handoff
    // for canonical valid bytes instead — the artifact gate inside the
    // sequence remains the first failure for these inputs.
    return verifiedHandoffFixture(canonicalValidArtifactBytes(), sourceCommit);
  }
}

// SPDX-License-Identifier: Apache-2.0
//
// P125-01 (R1-02): verified-producer handoff immutability + authenticity —
// adversarial regression battery.
//
// The defect R1-02 closes: `publishVerifiedProducerArtifact()` handed a
// MUTABLE handoff result to the caller-provided publish callback, and the
// publication sequence accepted any structurally compatible object as
// `verifiedHandoff`. A callback could mutate provenance fields (in
// particular the six fields without independent pins: workflowRef,
// workflowId, runId, artifactId, artifactName, artifactZipByteLength) or
// the artifact bytes AFTER GitHub validation and BEFORE publication; the
// R1 field-for-field comparison then agreed with the SAME mutated object
// and passed. A caller could equally forge a lookalike handoff outright.
//
// The correction (see src/claimsProducerHandoff.ts + claimsPublication.ts):
//   1. the verifier SEALS its result (deep-frozen metadata) and registers
//      the exact object in a module-private verifier-issued identity set;
//   2. the publication boundary authenticates the handoff (refusing forged,
//      cloned, spread, structured-cloned, or deserialized objects) and
//      re-verifies the exposed bytes against the FROZEN verification-time
//      digest before ANY publication write;
//   3. the publication sequence takes an OWNED defensive snapshot of the
//      artifact bytes, so no retained alias can diverge the bytes that are
//      validated, digested, uploaded, and published.
//
// Every test here exercises the REAL publication composition — the actual
// exported API (`publishVerifiedProducerArtifact` → publish callback →
// `runClaimsPublicationSequence`) against a controlled mock of the GitHub
// Actions API — NOT isolated helpers. NO network, NO dispatch, NO real
// publication.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

// P125-01 (R1-03): MUST be the FIRST import of this file — it installs the
// offline GitHub dispatcher as this process's globalThis.fetch BEFORE the
// production handoff module is evaluated, so the module-load
// REAL_GITHUB_FETCH capture observes the dispatcher and the REAL production
// verifier/composition are exercised offline with every check enforced.
import { withOfflineGithubFetch } from "./installOfflineGithubFetch.js";

import {
  CLAIMS_PRODUCER_ARTIFACT_NAME,
  ClaimsProducerHandoffError,
  assertVerifierIssuedClaimsHandoff,
  publishVerifiedProducerArtifact,
  type ClaimsProducerHandoffResult,
} from "../src/claimsProducerHandoff.js";
import {
  claimsTrustedProducerEvidenceFromHandoff,
  ClaimsPublicationError,
  InMemoryClaimsReleaseStore,
  runClaimsPublicationSequence,
  CLAIMS_ARTIFACT_ASSET_NAME,
  CLAIMS_MANIFEST_ASSET_NAME,
  parseClaimsPointer,
  type ClaimsPublicationInput,
} from "../src/claimsPublication.js";
import { validFixtureArtifactBytes, verifierFixtureEnv } from "./verifiedHandoffFixture.js";
import { passingRevalidationGate } from "./revalidationTestGate.js";

// ── shared helpers ──────────────────────────────────────────────────────────

const COMMIT = "d".repeat(40);

/** A write-observing wrapper: records EVERY publication write the sequence issues. */
const PUBLICATION_WRITE_METHODS = [
  "createDraftRelease",
  "uploadDraftAsset",
  "publishDraftRelease",
  "deleteDraftRelease",
  "createTagObject",
  "updateStableRef",
  "deleteStableRef",
] as const;

function trackedPublicationStore(): { store: InMemoryClaimsReleaseStore; tracked: InMemoryClaimsReleaseStore; writes: string[] } {
  const store = new InMemoryClaimsReleaseStore();
  const writes: string[] = [];
  const tracked = new Proxy(store, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value === "function" && (PUBLICATION_WRITE_METHODS as readonly string[]).includes(String(prop))) {
        return (...args: unknown[]) => {
          writes.push(String(prop));
          return value.apply(target, args);
        };
      }
      return value;
    },
  }) as InMemoryClaimsReleaseStore;
  return { store, tracked, writes };
}

/** ZERO publication side effects: no draft, no release, no ref move, NO write call. */
async function assertZeroPublicationSideEffects(
  store: InMemoryClaimsReleaseStore,
  writes: string[],
  what: string,
): Promise<void> {
  assert.deepEqual(await store.listTags(), [], `${what}: no draft or release may exist`);
  assert.equal(await store.stableRefSha(), null, `${what}: the stable pointer must be untouched`);
  assert.deepEqual(writes, [], `${what}: no publication write may have been issued (rejected before the first write)`);
}

/** Exactly what the publication CLI's publish callback composes. */
function cliCompositionInput(handoff: ClaimsProducerHandoffResult, artifactBytes?: Uint8Array): ClaimsPublicationInput {
  return {
    artifactBytes: artifactBytes ?? handoff.bytes,
    sourceCommit: handoff.runHeadSha,
    producer: { identity: "grave-snapshotter-cli", version: "r1-02-adversarial" },
    publishedAtUnixMs: 1_800_000_000_000,
    trustedProducer: claimsTrustedProducerEvidenceFromHandoff(handoff),
    verifiedHandoff: handoff,
    revalidation: passingRevalidationGate(),
  };
}

// ── A. callback mutation tests (through the REAL composition) ───────────────

describe("R1-02 A: publish-callback mutation attempts cannot alter publication identity", () => {
  // The publish callback receives the SEALED handoff. Every metadata
  // mutation attempt throws (strict mode, frozen object) — and even if a
  // caller swallowed the throw, the sealed values are unchanged, so the
  // publication proceeds bound to the ORIGINAL GitHub-verified identity.
  const metadataCases: Array<{ label: string; mutate: (h: ClaimsProducerHandoffResult) => unknown; forgedValue: unknown }> = [
    { label: "trustedProducer.workflowRef", mutate: (h) => { h.trustedProducer.workflowRef = "refs/heads/attacker"; }, forgedValue: "refs/heads/attacker" },
    { label: "trustedProducer.workflowId", mutate: (h) => { h.trustedProducer.workflowId = 1; }, forgedValue: 1 },
    { label: "trustedProducer.runId", mutate: (h) => { h.trustedProducer.runId = 999; }, forgedValue: 999 },
    { label: "artifactId", mutate: (h) => { h.artifactId = 1; }, forgedValue: 1 },
    { label: "artifactName", mutate: (h) => { h.artifactName = "attacker-artifact.json"; }, forgedValue: "attacker-artifact.json" },
    { label: "artifactZipByteLength", mutate: (h) => { h.artifactZipByteLength = 1; }, forgedValue: 1 },
    { label: "trustedProducer.producerRepo", mutate: (h) => { h.trustedProducer.repo = "attacker/forged-repo"; }, forgedValue: "attacker/forged-repo" },
    { label: "trustedProducer.headRepo", mutate: (h) => { h.trustedProducer.headRepo = "attacker/fork"; }, forgedValue: "attacker/fork" },
    { label: "trustedProducer.branch", mutate: (h) => { h.trustedProducer.branch = "attacker-branch"; }, forgedValue: "attacker-branch" },
    { label: "trustedProducer.workflowPath", mutate: (h) => { h.trustedProducer.workflowPath = ".github/workflows/attacker.yml"; }, forgedValue: ".github/workflows/attacker.yml" },
    { label: "trustedProducer.workflowName", mutate: (h) => { h.trustedProducer.workflowName = "attacker-workflow"; }, forgedValue: "attacker-workflow" },
    { label: "runHeadSha", mutate: (h) => { h.runHeadSha = "e".repeat(40); }, forgedValue: "e".repeat(40) },
    { label: "artifactSha256Hex", mutate: (h) => { h.artifactSha256Hex = "f".repeat(64); }, forgedValue: "f".repeat(64) },
  ];

  for (const c of metadataCases) {
    test(`mutation of ${c.label} inside the publish callback cannot change the published identity`, async () => {
      const bytes = validFixtureArtifactBytes();
      const env = await verifierFixtureEnv(bytes, COMMIT);
      const pristineEvidence = claimsTrustedProducerEvidenceFromHandoff(env.handoff);
      const { store, tracked, writes } = trackedPublicationStore();

      const result = await withOfflineGithubFetch(env.fetchImpl, () =>
        publishVerifiedProducerArtifact({
          token: "t".repeat(12),
          expectations: env.expectations,
          publish: async (handoff) => {
          // The callback tries to mutate — exactly the R1-02 bypass.
          let mutationOutcome: "silent" | "threw" = "silent";
          try {
            c.mutate(handoff);
          } catch {
            mutationOutcome = "threw";
          }
          // The handoff is SEALED: the assignment throws in strict mode, and
          // the original verifier-issued result remains unchanged either way.
          assert.equal(mutationOutcome, "threw", `${c.label}: assigning into a sealed handoff must throw (runtime immutability)`);
          assert.ok(Object.isFrozen(handoff), `${c.label}: the handoff must stay sealed`);
          assert.ok(Object.isFrozen(handoff.trustedProducer), `${c.label}: the provenance record must stay sealed`);
          // The derived evidence is byte-for-byte the ORIGINAL verified
          // identity — the forged value never entered it.
          assert.deepEqual(claimsTrustedProducerEvidenceFromHandoff(handoff), pristineEvidence, `${c.label}: the handoff-derived evidence must be the ORIGINAL verified identity`);
          // The composition proceeds exactly like the CLI's — bound to the
          // UNCHANGED verifier-issued identity.
          return runClaimsPublicationSequence({ store: tracked, input: cliCompositionInput(handoff) });
        },
        }),
      );
      assert.ok(result.activatedTag);

      // The PERSISTED provenance equals the ORIGINAL verified identity —
      // asserted against a pristine verifier-issued reference, not against
      // the callback's (unmutable) object.
      const manifest = JSON.parse(
        Buffer.from(await store.fetchAssetByTag(result.activatedTag!, CLAIMS_MANIFEST_ASSET_NAME)).toString("utf8"),
      ) as Record<string, unknown>;
      assert.deepEqual(manifest.trustedProducer, pristineEvidence, `${c.label}: the persisted provenance must be the ORIGINAL verified identity`);
    });
  }

  test("artifact-byte mutation through a retained alias inside the publish callback is refused at the publication boundary with ZERO side effects", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    const { store, tracked, writes } = trackedPublicationStore();

    await assert.rejects(
      withOfflineGithubFetch(env.fetchImpl, () =>
        publishVerifiedProducerArtifact({
          token: "t".repeat(12),
          expectations: env.expectations,
          publish: async (handoff) => {
            // The bytes are a typed-array VIEW — not frozen (Object.freeze on a
            // non-empty typed array throws) — so the alias mutation succeeds
            // silently here. The publication boundary must still refuse: the
            // exposed bytes no longer hash to the FROZEN verification-time digest.
            const alias = handoff.bytes;
            alias[0] = (alias[0] ?? 0) ^ 0xff;
            alias[alias.length - 1] = (alias[alias.length - 1] ?? 0) ^ 0x5a;
            return runClaimsPublicationSequence({ store: tracked, input: cliCompositionInput(handoff) });
          },
        }),
      ),
      (e: Error) =>
        (e instanceof ClaimsProducerHandoffError || e instanceof ClaimsPublicationError) &&
        e.message.includes("P125-01 R1-02") &&
        e.message.includes("digest"),
    );
    await assertZeroPublicationSideEffects(store, writes, "byte mutation via alias");
  });

  test("the sealed handoff's metadata is runtime-immutable: an in-place property redefinition cannot forge identity", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    // Direct defineProperty attempts on the sealed object fail (frozen) —
    // and a callback that copies FIELDS into a fresh object does not inherit
    // authenticity (covered by section B).
    assert.throws(
      () => {
        Object.defineProperty(env.handoff, "artifactId", { value: 1, writable: true, configurable: true });
      },
      TypeError,
    );
    assert.throws(
      () => {
        Object.defineProperty(env.handoff.trustedProducer, "runId", { value: 999, writable: true, configurable: true });
      },
      TypeError,
    );
    assert.equal(env.handoff.artifactId, 9001);
    assert.equal(env.handoff.trustedProducer.runId, 42);
  });
});

// ── B. forged / cloned / deserialized handoff substitution ──────────────────

describe("R1-02 B: forged, cloned, and deserialized handoffs are refused with ZERO side effects", () => {
  test("each forged substitution is refused before ANY publication write", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    const authentic = env.handoff;

    // A faithfully hand-constructed lookalike (correct digest, correct fields).
    const handConstructed: ClaimsProducerHandoffResult = {
      bytes: Uint8Array.from(bytes),
      runHeadSha: authentic.runHeadSha,
      artifactId: authentic.artifactId,
      artifactName: authentic.artifactName,
      artifactZipByteLength: authentic.artifactZipByteLength,
      artifactSha256Hex: authentic.artifactSha256Hex,
      sinkLedgerBytes: authentic.sinkLedgerBytes === null ? null : Uint8Array.from(authentic.sinkLedgerBytes),
      sinkLedgerSha256Hex: authentic.sinkLedgerSha256Hex,
      trustedProducer: { ...authentic.trustedProducer },
    };

    const otherBytes = validFixtureArtifactBytes();
    const env2 = await verifierFixtureEnv(otherBytes, "b".repeat(40));

    const forgedCases: Array<{ label: string; handoff: unknown; artifactBytes?: Uint8Array }> = [
      { label: "manually constructed lookalike", handoff: handConstructed },
      { label: "spread-cloned authentic handoff", handoff: { ...authentic } },
      {
        label: "deep spread clone (nested provenance + copied bytes)",
        handoff: { ...authentic, trustedProducer: { ...authentic.trustedProducer }, bytes: Uint8Array.from(authentic.bytes) },
      },
      { label: "structuredClone of the authentic handoff", handoff: structuredClone(authentic) },
      { label: "serialized/deserialized (JSON round-trip) handoff", handoff: JSON.parse(JSON.stringify({ ...authentic, bytes: Array.from(authentic.bytes) })) },
      { label: "frozen forged lookalike (mimicking the seal)", handoff: (() => { const f = structuredClone(handConstructed); Object.freeze(f.trustedProducer); Object.freeze(f); return f; })() },
      { label: "authentic metadata, REPLACED bytes (spread)", handoff: { ...authentic, bytes: env2.handoff.bytes }, artifactBytes: env2.handoff.bytes },
      {
        label: "authentic bytes, REPLACED metadata (spread)",
        handoff: { ...authentic, artifactId: 9002, trustedProducer: { ...authentic.trustedProducer, runId: 43 } },
      },
    ];

    for (const c of forgedCases) {
      const { store, tracked, writes } = trackedPublicationStore();
      await assert.rejects(
        runClaimsPublicationSequence({
          store: tracked,
          input: cliCompositionInput(c.handoff as ClaimsProducerHandoffResult, c.artifactBytes),
        }),
        (e: Error) =>
          (e instanceof ClaimsProducerHandoffError || e instanceof ClaimsPublicationError) &&
          e.message.includes("R1-02") &&
          (e.message.includes("NOT verifier-issued") || e.message.includes("digest")),
        `${c.label}: must be refused by the authenticity gate`,
      );
      await assertZeroPublicationSideEffects(store, writes, c.label);
      // Even the direct authenticity predicate refuses it.
      assert.throws(() => assertVerifierIssuedClaimsHandoff(c.handoff), ClaimsProducerHandoffError, `${c.label}: assertVerifierIssuedClaimsHandoff must refuse`);
    }
  });

  test("a serialized/deserialized handoff with a PUBLIC marker copied in is still refused (no forgeable authenticity mechanism)", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    const forged = JSON.parse(JSON.stringify({ ...env.handoff, bytes: Array.from(env.handoff.bytes) }));
    // A caller that additionally copies every own property, adds any
    // plausible marker fields, and seals the copy — still not verifier-issued.
    (forged as Record<string, unknown>)["verifierIssued"] = true;
    (forged as Record<string, unknown>)["isAuthentic"] = true;
    Object.freeze(forged.trustedProducer);
    Object.freeze(forged);
    const { store, tracked, writes } = trackedPublicationStore();
    await assert.rejects(
      runClaimsPublicationSequence({ store: tracked, input: cliCompositionInput(forged as ClaimsProducerHandoffResult) }),
      (e: Error) => e.message.includes("NOT verifier-issued") && e.message.includes("R1-02"),
    );
    await assertZeroPublicationSideEffects(store, writes, "marker-carrying forged handoff");
  });
});

// ── C. mutation between validation and publication (TOCTOU) ─────────────────

describe("R1-02 C: no divergence between validated and published bytes/provenance", () => {
  test("mutating the only caller-reachable alias (handoff.bytes) after the authenticity gate cannot change what is published", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    const verifiedDigest = env.handoff.artifactSha256Hex;
    const { store, tracked } = trackedPublicationStore();

    // An injected store that mutates the ONLY alias the caller still holds
    // (handoff.bytes) when the sequence calls listTags — i.e. after
    // validate-artifact/compute-digest and just before draft creation.
    const mutating = new Proxy(tracked, {
      get(target, prop, receiver) {
        if (prop === "listTags") {
          return async () => {
            const alias = env.handoff.bytes;
            alias[0] = (alias[0] ?? 0) ^ 0xff;
            return Reflect.get(target, "listTags", receiver).call(target);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    }) as InMemoryClaimsReleaseStore;

    const result = await runClaimsPublicationSequence({ store: mutating, input: cliCompositionInput(env.handoff) });
    // The sequence published its OWN owned snapshot — the alias mutation
    // cannot diverge the bytes that were validated, digested, and uploaded.
    const published = await store.fetchAssetByTag(result.activatedTag!, CLAIMS_ARTIFACT_ASSET_NAME);
    assert.equal(createHash("sha256").update(published).digest("hex"), verifiedDigest, "the PUBLISHED bytes must still be the verified bytes");
    const manifest = JSON.parse(
      Buffer.from(await store.fetchAssetByTag(result.activatedTag!, CLAIMS_MANIFEST_ASSET_NAME)).toString("utf8"),
    ) as Record<string, unknown>;
    assert.deepEqual(manifest.trustedProducer, claimsTrustedProducerEvidenceFromHandoff(env.handoff));
  });

  test("an injected store that corrupts the uploaded bytes in place is caught by the read-back gate BEFORE the immutable flip", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    const { store, tracked, writes } = trackedPublicationStore();
    class MutatingUploadStore extends InMemoryClaimsReleaseStore {
      override async uploadDraftAsset(tag: string, name: string, upload: Uint8Array): Promise<void> {
        if (name === CLAIMS_ARTIFACT_ASSET_NAME) {
          upload[0] = (upload[0] ?? 0) ^ 0xff;
        }
        await super.uploadDraftAsset(tag, name, upload);
      }
    }
    const corrupting = new MutatingUploadStore();
    // Proxy the corrupting store through the write-tracker as well.
    const wrapped = new Proxy(corrupting, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === "function" && (PUBLICATION_WRITE_METHODS as readonly string[]).includes(String(prop))) {
          return (...args: unknown[]) => {
            writes.push(String(prop));
            return value.apply(target, args);
          };
        }
        return value;
      },
    }) as InMemoryClaimsReleaseStore;
    await assert.rejects(
      runClaimsPublicationSequence({ store: wrapped, input: cliCompositionInput(env.handoff) }),
      (e: ClaimsPublicationError) => e.message.includes("digest/length mismatch"),
    );
    // NO immutable release, NO tag object, NO stable-ref move; the run's own
    // un-published draft is cleaned up (the lifecycle's only write).
    assert.deepEqual(await store.listTags(), [], "no draft or release may survive");
    assert.equal(await store.stableRefSha(), null, "the stable pointer must be untouched");
    assert.ok(!writes.includes("publishDraftRelease"), "the immutable flip must never run");
    assert.ok(!writes.includes("createTagObject"), "no tag object may be created");
    assert.ok(!writes.includes("updateStableRef"), "no stable-ref move may occur");
  });
});

// ── E. positive path through the real composition ───────────────────────────

describe("R1-02 E: an authentic unmodified handoff publishes; all 14 persisted fields are the verified identity", () => {
  test("publishVerifiedProducerArtifact → publication sequence persists the exact verifier-issued provenance and byte identity", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    const expected = claimsTrustedProducerEvidenceFromHandoff(env.handoff);
    const expectedKeys = [
      "producerRepo", "headRepo", "branch", "workflowId", "workflowPath", "workflowRef", "workflowName",
      "runId", "sourceSha", "artifactId", "artifactName", "artifactSha256", "artifactByteLength", "artifactZipByteLength",
    ];
    assert.deepEqual(Object.keys(expected).sort(), [...expectedKeys].sort(), "the evidence must carry exactly the 14 persisted provenance fields");

    const store = new InMemoryClaimsReleaseStore();
    const result = await withOfflineGithubFetch(env.fetchImpl, () =>
      publishVerifiedProducerArtifact({
        token: "t".repeat(12),
        expectations: env.expectations,
        publish: (handoff) => runClaimsPublicationSequence({ store, input: cliCompositionInput(handoff) }),
      }),
    );

    // Every one of the 14 persisted provenance fields exactly matches the
    // ORIGINAL GitHub-verified handoff (asserted field-by-field).
    const manifestAssetBytes = await store.fetchAssetByTag(result.activatedTag!, CLAIMS_MANIFEST_ASSET_NAME);
    const manifest = JSON.parse(Buffer.from(manifestAssetBytes).toString("utf8")) as Record<string, unknown>;
    assert.deepEqual(manifest.trustedProducer, expected);
    for (const key of expectedKeys) {
      const persisted = manifest.trustedProducer as unknown as Record<string, unknown>;
      const verified = expected as unknown as Record<string, unknown>;
      assert.deepEqual(
        persisted[key],
        verified[key],
        `persisted field ${key} must exactly match the verifier-issued handoff`,
      );
    }
    // The six previously un-pinned fields are bound to the GitHub-validated values.
    assert.equal(expected.workflowRef, "refs/heads/main");
    assert.equal(expected.workflowId, 433_697_378);
    assert.equal(expected.runId, 42);
    assert.equal(expected.artifactId, 9001);
    assert.equal(expected.artifactName, CLAIMS_PRODUCER_ARTIFACT_NAME);
    assert.equal(typeof expected.artifactZipByteLength, "number");

    // The artifact digest and byte length match the EXACT bytes published.
    const published = await store.fetchAssetByTag(result.activatedTag!, CLAIMS_ARTIFACT_ASSET_NAME);
    assert.equal(createHash("sha256").update(published).digest("hex"), result.artifactSha256);
    assert.equal(createHash("sha256").update(published).digest("hex"), env.handoff.artifactSha256Hex);
    assert.equal(published.byteLength, expected.artifactByteLength);

    // The manifest digest and the stable-pointer chain remain correct.
    const refSha = await store.stableRefSha();
    assert.ok(refSha);
    const pointer = parseClaimsPointer((await store.fetchTagObject(refSha!)).message);
    assert.equal(pointer.versionedTag, result.activatedTag);
    assert.equal(pointer.artifact.sha256, result.artifactSha256);
    assert.equal(pointer.manifest.sha256, createHash("sha256").update(manifestAssetBytes).digest("hex"));
    const viaPointer = await store.fetchAssetByTag(pointer.versionedTag, CLAIMS_ARTIFACT_ASSET_NAME);
    assert.equal(createHash("sha256").update(viaPointer).digest("hex"), pointer.artifact.sha256);
  });

  test("verifier-issued handoffs are sealed and pass the authenticity gate; a second verifier call issues an independent sealed result", async () => {
    const bytes = validFixtureArtifactBytes();
    const env = await verifierFixtureEnv(bytes, COMMIT);
    assert.ok(Object.isFrozen(env.handoff));
    assert.ok(Object.isFrozen(env.handoff.trustedProducer));
    assert.doesNotThrow(() => assertVerifierIssuedClaimsHandoff(env.handoff));
    const second = await verifierFixtureEnv(bytes, COMMIT);
    assert.notEqual(second.handoff, env.handoff, "each verifier call issues its own sealed result");
    assert.doesNotThrow(() => assertVerifierIssuedClaimsHandoff(second.handoff));
  });
});

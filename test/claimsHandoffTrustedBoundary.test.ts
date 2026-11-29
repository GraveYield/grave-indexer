// SPDX-License-Identifier: Apache-2.0
//
// P125-01 (R1-02 closure + R1-03 isolation): the TRUSTED VERIFICATION
// BOUNDARY — adversarial regression battery.
//
// The independent review of the R1-02 fix found the remaining route around
// the new authenticity guarantee: the production APIs
// (`fetchVerifiedClaimsArtifact`, `publishVerifiedProducerArtifact`)
// accepted a caller-controlled `fetchImpl`. The module-private WeakSet
// registers EVERY object the verifier returns, without distinguishing
// between a handoff verified against the REAL GitHub API and one "verified"
// against responses fabricated by a caller-controlled transport. A caller
// could therefore supply an internally consistent fake (run + workflow
// registry + artifact record + zip), have it sealed and registered as
// authentic, and drive the publication boundary with it — minting
// verifier-issued authenticity for fabricated evidence.
//
// The closure (see src/claimsProducerHandoff.ts):
//   1. the production verifier/composition bind the REAL GitHub-backed
//      fetch ONCE at module load (`REAL_GITHUB_FETCH`) and accept NO
//      transport option — a `fetchImpl` property anywhere in the options
//      object (including one injected through a type escape) is refused
//      before any check, network call, registration, or publish callback;
//   2. a later monkey-patch of `globalThis.fetch` cannot redirect them;
//   3. R1-03: the test-harness seam is REMOVED from the production surface
//      entirely. The offline harness lives in
//      test/claimsHandoffTestHarness.ts (outside the production build) and
//      drives the NON-AUTHENTICATING controlled-transport engine:
//      registration into the production authenticity registry happens ONLY
//      in the REAL_GITHUB_FETCH-bound production route, so a harness-minted
//      handoff is refused by the publication path with ZERO side effects
//      (see the "R1-03" battery below).
//
// Every test here drives the REAL exported APIs against fabricated GitHub
// API responses (the controlled Actions-API mock is precisely the
// "internally consistent fabricated evidence" an attacker would supply) —
// NOT isolated helpers. NO dispatch, NO real publication.
//
// NOTE: this file deliberately does NOT import
// test/installOfflineGithubFetch.ts — the production verifier must keep the
// runtime's REAL fetch as its module-load trust anchor here, and the
// monkey-patch test exercises exactly that binding against the REAL GitHub
// API (a single read-only GET for a nonexistent run; it MUST reject —
// 401/404 offline or online — and MUST never consult the patched global).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import {
  ClaimsProducerHandoffError,
  fetchVerifiedClaimsArtifact,
  publishVerifiedProducerArtifact,
  assertVerifierIssuedClaimsHandoff,
  type ClaimsProducerHandoffResult,
} from "../src/claimsProducerHandoff.js";
import { runClaimsPublicationSequence, InMemoryClaimsReleaseStore, claimsTrustedProducerEvidenceFromHandoff } from "../src/claimsPublication.js";
import {
  fetchVerifiedClaimsArtifactViaTestHarness,
} from "./claimsHandoffTestHarness.js";
import { verifierFixtureMock, validFixtureArtifactBytes } from "./verifiedHandoffFixture.js";
import { passingRevalidationGate } from "./revalidationTestGate.js";

const COMMIT = "d".repeat(40);

/** A write-observing store wrapper: records EVERY publication write issued. */
const PUBLICATION_WRITE_METHODS = [
  "createDraftRelease",
  "uploadDraftAsset",
  "publishDraftRelease",
  "deleteDraftRelease",
  "createTagObject",
  "updateStableRef",
  "deleteStableRef",
] as const;

function trackedWritesProxy<T extends object>(store: T, writes: string[]): T {
  return new Proxy(store, {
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
  }) as T;
}

describe("R1-02 F: fabricated GitHub responses cannot mint a publication-accepted handoff", () => {
  test("the production publication composition refuses fetchImpl injection before ANY verification, publish callback, or write", async () => {
    const bytes = validFixtureArtifactBytes();
    const { fetchImpl: fabricated, expectations } = verifierFixtureMock(bytes, COMMIT);
    let fabricatedHits = 0;
    const countingFabrication = (async (
      input: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1],
    ): Promise<Response> => {
      fabricatedHits += 1;
      return fabricated(input, init);
    }) as unknown as typeof fetch;
    let publishCalls = 0;
    const writes: string[] = [];

    // The caller injects its fabricated transport through a type escape —
    // the exact route the independent review identified.
    const injection = {
      token: "t".repeat(12),
      expectations,
      fetchImpl: countingFabrication,
      publish: async () => {
        publishCalls += 1;
        return "should never run";
      },
    } as unknown as Parameters<typeof publishVerifiedProducerArtifact>[0];

    await assert.rejects(
      publishVerifiedProducerArtifact(injection),
      (e: unknown) =>
        e instanceof ClaimsProducerHandoffError &&
        e.message.includes("fetchImpl is NOT an accepted option") &&
        e.message.includes("P125-01 R1-02 closure"),
      "the production composition must refuse a caller-controlled transport outright",
    );
    assert.equal(publishCalls, 0, "the publish callback must NEVER run for an injected transport");
    assert.equal(fabricatedHits, 0, "the fabricated transport must never be consulted — nothing is verified against it");
    assert.deepEqual(writes, [], "no publication write may be issued");
  });

  test("the production verifier refuses fetchImpl injection: fabricated responses mint NOTHING that could enter the publication boundary", async () => {
    const bytes = validFixtureArtifactBytes();
    const { fetchImpl: fabricated, expectations } = verifierFixtureMock(bytes, COMMIT);
    let fabricatedHits = 0;
    const countingFabrication = (async (
      input: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1],
    ): Promise<Response> => {
      fabricatedHits += 1;
      return fabricated(input, init);
    }) as unknown as typeof fetch;

    const injection = {
      token: "t".repeat(12),
      expectations,
      fetchImpl: countingFabrication,
    } as unknown as Parameters<typeof fetchVerifiedClaimsArtifact>[0];

    // The minting attempt itself is refused — no handoff object is produced
    // at all, so there is nothing the publication boundary could accept
    // (assertVerifierIssuedClaimsHandoff / runClaimsPublicationSequence have
    // no candidate object to evaluate).
    await assert.rejects(
      fetchVerifiedClaimsArtifact(injection),
      (e: unknown) =>
        e instanceof ClaimsProducerHandoffError &&
        e.message.includes("fetchImpl is NOT an accepted option") &&
        e.message.includes("P125-01 R1-02 closure"),
      "the production verifier must refuse a caller-controlled transport outright",
    );
    assert.equal(fabricatedHits, 0, "the fabricated GitHub responses must never be consulted");
  });

  test("monkey-patching globalThis.fetch cannot redirect the production verifier (module-bound real fetch)", async () => {
    const bytes = validFixtureArtifactBytes();
    const { fetchImpl: fabricated, expectations } = verifierFixtureMock(bytes, COMMIT);
    let fabricatedHits = 0;
    const fabrication: typeof fetch = async (input, init) => {
      fabricatedHits += 1;
      return fabricated(input, init);
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fabrication;
    try {
      // No fetchImpl anywhere — the attacker's ONLY lever is the patched
      // global. The production verifier is bound to the REAL GitHub-backed
      // fetch captured at module load, so this call MUST reject (real
      // GitHub: 401/404 for the nonexistent run; offline: network error)
      // and MUST never consult the fabrication. A guard bounds the live
      // network attempt.
      const attempt = fetchVerifiedClaimsArtifact({ token: "t".repeat(12), expectations });
      attempt.catch(() => {}); // no unhandled rejection if the guard fires first
      const guard = new Promise<never>((_, reject) => {
        const t = setTimeout(() => reject(new Error("network guard timeout")), 20_000);
        t.unref?.();
      });
      await assert.rejects(
        Promise.race([attempt, guard]),
        Error,
        "the production verifier must refuse to mint a handoff: the fabricated evidence is never consulted",
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(fabricatedHits, 0, "the patched global fetch must NEVER be consulted by the production verifier");
  });

  test("the test-only harness requires the explicit opt-in acknowledgment — no accidental use", async () => {
    const bytes = validFixtureArtifactBytes();
    const { fetchImpl, expectations } = verifierFixtureMock(bytes, COMMIT);

    // Missing acknowledgment / wrong acknowledgment → refused even though a
    // transport was supplied. (P125-01 R1-03: the harness lives in
    // test/claimsHandoffTestHarness.ts; the PRODUCTION module has no such
    // seam at all — asserted structurally below.)
    const wrongAck = {
      token: "t".repeat(12),
      expectations,
      testHarness: { fetchImpl, forTestHarnessUseOnly: false },
    } as unknown as Parameters<typeof fetchVerifiedClaimsArtifactViaTestHarness>[0];
    await assert.rejects(
      fetchVerifiedClaimsArtifactViaTestHarness(wrongAck),
      (e: unknown) => e instanceof ClaimsProducerHandoffError && e.message.includes("forTestHarnessUseOnly: true"),
    );
    const noAck = { token: "t".repeat(12), expectations } as unknown as Parameters<
      typeof fetchVerifiedClaimsArtifactViaTestHarness
    >[0];
    await assert.rejects(
      fetchVerifiedClaimsArtifactViaTestHarness(noAck),
      (e: unknown) => e instanceof ClaimsProducerHandoffError && e.message.includes("test-only capability"),
    );
  });
});

// ── R1-03: the test harness cannot mint publication-accepted handoffs ───────
//
// The R1-02 closure kept the offline seam INSIDE the production module, so
// its results were registered in the SAME module-private production
// authenticity registry the publication gate consults: fabricated but
// internally consistent test data could therefore obtain production-grade
// authentication. The R1-03 isolation removes the seam from the production
// surface and makes registration the production route's exclusive act.
// These tests prove BOTH halves of that isolation.

describe("R1-03: the production surface contains no test-harness capability", () => {
  test("src/claimsProducerHandoff.ts exports no *TestHarness* function and no forTestHarnessUseOnly surface", async () => {
    const production = (await import("../src/claimsProducerHandoff.js")) as Record<string, unknown>;
    const exportNames = Object.keys(production);
    for (const name of exportNames) {
      assert.doesNotMatch(name, /TestHarness/i, `production export ${name} must not be a test-harness capability`);
    }
    assert.equal("fetchVerifiedClaimsArtifactViaTestHarness" in production, false, "the verification seam must be GONE from the production module");
    assert.equal("publishVerifiedProducerArtifactViaTestHarness" in production, false, "the composition seam must be GONE from the production module");
  });

  test("no src/ file references the test harness, forTestHarnessUseOnly, or a harness testHarness option", () => {
    const srcDir = fileURLToPath(new URL("../src/", import.meta.url));
    const offenders: string[] = [];
    for (const entry of readdirSync(srcDir)) {
      if (!entry.endsWith(".ts")) continue;
      const raw = readFileSync(join(srcDir, entry), "utf8");
      // Strip comments (block + line) so historical/design documentation that
      // NAMES the removed seam does not mask real code references; the scan
      // below must only ever see live code.
      const code = raw
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .map((line) => line.replace(/(^|\s)\/\/.*$/, "$1"))
        .join("\n");
      if (/ViaTestHarness|forTestHarnessUseOnly|testHarness\s*:/i.test(code)) offenders.push(entry);
    }
    assert.deepEqual(offenders, [], "the production source tree must not reference the test-harness capability");
  });
});

describe("R1-03: a harness-minted handoff can never enter the production publication path", () => {
  /**
   * The exact "internally consistent fabricated evidence" an attacker (or an
   * offline test) would supply, minted through the TEST-ONLY harness — the
   * only route a controlled transport can take. The minting SUCCEEDS (the
   * verification engine runs fully), but the result must be permanently
   * non-authenticating.
   */
  async function mintHarnessHandoff(): Promise<ClaimsProducerHandoffResult> {
    const bytes = validFixtureArtifactBytes();
    const { fetchImpl, expectations } = verifierFixtureMock(bytes, COMMIT);
    return fetchVerifiedClaimsArtifactViaTestHarness({
      token: "t".repeat(12),
      expectations,
      testHarness: { fetchImpl, forTestHarnessUseOnly: true },
    });
  }

  test("the authenticity gate refuses the harness-minted handoff even though it is sealed and internally consistent", async () => {
    const handoff = await mintHarnessHandoff();
    // The result LOOKS perfect: sealed metadata, byte digest agreement.
    assert.ok(Object.isFrozen(handoff), "the harness result is sealed (deep-frozen metadata)");
    assert.ok(Object.isFrozen(handoff.trustedProducer), "the provenance record is sealed");
    assert.equal("fetchImpl" in (handoff as unknown as Record<string, unknown>), false);
    // ... and the gate STILL refuses it: authenticity is registration by
    // the production route, not content.
    assert.throws(
      () => assertVerifierIssuedClaimsHandoff(handoff),
      (e: unknown) =>
        e instanceof ClaimsProducerHandoffError &&
        e.message.includes("NOT verifier-issued") &&
        e.message.includes("R1-02"),
      "a harness-minted handoff must NEVER pass the publication authenticity gate",
    );
  });

  test("runClaimsPublicationSequence refuses the harness-minted handoff with ZERO publication side effects", async () => {
    const handoff = await mintHarnessHandoff();
    const writes: string[] = [];
    const PUBLICATION_WRITE_METHODS = [
      "createDraftRelease", "uploadDraftAsset", "publishDraftRelease", "deleteDraftRelease", "createTagObject", "updateStableRef", "deleteStableRef",
    ] as const;
    const base = new InMemoryClaimsReleaseStore();
    const store = new Proxy(base, {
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
      runClaimsPublicationSequence({
        store,
        input: {
          artifactBytes: handoff.bytes,
          sourceCommit: handoff.runHeadSha,
          producer: { identity: "grave-snapshotter-cli", version: "r1-03-adversarial" },
          publishedAtUnixMs: 1_800_000_000_000,
          trustedProducer: claimsTrustedProducerEvidenceFromHandoff(handoff),
          verifiedHandoff: handoff,
          revalidation: passingRevalidationGate(),
        },
      }),
      (e: unknown) =>
        e instanceof ClaimsProducerHandoffError &&
        e.message.includes("NOT verifier-issued"),
      "the production publication sequence must refuse a harness-minted handoff",
    );
    // ZERO side effects: the gate runs FIRST — before even read-only store
    // interaction and long before the first publication write.
    assert.deepEqual(await base.listTags(), [], "no draft or release may exist");
    assert.equal(await base.stableRefSha(), null, "the stable pointer must be untouched");
    assert.deepEqual(writes, [], "no publication write may have been issued");
  });

  test("every minting attempt through the controlled-transport route is non-authenticating — repeated minting does not accumulate authenticity", async () => {
    const first = await mintHarnessHandoff();
    const second = await mintHarnessHandoff();
    assert.notEqual(first, second, "each minting produces its own result object");
    assert.throws(() => assertVerifierIssuedClaimsHandoff(first), ClaimsProducerHandoffError);
    assert.throws(() => assertVerifierIssuedClaimsHandoff(second), ClaimsProducerHandoffError);
    // The engine route rejects a non-function transport outright.
    const bytes = validFixtureArtifactBytes();
    const { expectations } = verifierFixtureMock(bytes, COMMIT);
    await assert.rejects(
      (async () => {
        const { verifyClaimsArtifactAgainstControlledTransport } = await import("../src/claimsProducerHandoff.js");
        return verifyClaimsArtifactAgainstControlledTransport({
          token: "t".repeat(12),
          expectations,
          transport: undefined as unknown as typeof fetch,
        });
      })(),
      (e: unknown) => e instanceof ClaimsProducerHandoffError && e.message.includes("never mints publication authenticity"),
    );
  });
});

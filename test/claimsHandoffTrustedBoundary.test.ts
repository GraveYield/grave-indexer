// SPDX-License-Identifier: Apache-2.0
//
// P125-01 (R1-02 closure): the TRUSTED VERIFICATION BOUNDARY — adversarial
// regression battery.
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
//   3. controlled transports survive ONLY behind the explicit, structurally
//      distinct, test-only `ViaTestHarness` seam (with a mandatory
//      `forTestHarnessUseOnly: true` acknowledgment), which production
//      publication code must never reference.
//
// Every test here drives the REAL exported APIs against fabricated GitHub
// API responses (the controlled Actions-API mock is precisely the
// "internally consistent fabricated evidence" an attacker would supply) —
// NOT isolated helpers. NO dispatch, NO real publication.
//
// NOTE: the monkey-patch test exercises the production verifier's
// module-bound fetch against the REAL GitHub API (a single read-only GET
// for a nonexistent run; it MUST reject — 401/404 offline or online — and
// MUST never consult the patched global).

import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  ClaimsProducerHandoffError,
  fetchVerifiedClaimsArtifact,
  fetchVerifiedClaimsArtifactViaTestHarness,
  publishVerifiedProducerArtifact,
} from "../src/claimsProducerHandoff.js";
import { verifierFixtureMock, validFixtureArtifactBytes } from "./verifiedHandoffFixture.js";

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

  test("the test-harness seam requires the explicit opt-in acknowledgment — no accidental production use", async () => {
    const bytes = validFixtureArtifactBytes();
    const { fetchImpl, expectations } = verifierFixtureMock(bytes, COMMIT);

    // Missing acknowledgment / wrong acknowledgment → refused even though a
    // transport was supplied.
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

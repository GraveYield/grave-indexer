// SPDX-License-Identifier: Apache-2.0
//
// P125-01 (R1-03) — TEST-ONLY handoff verification harness.
//
// This module is the SOLE home of the offline test-harness seam. It exists
// so the offline unit battery can drive the REAL verification engine (run
// identity, workflow registry, artifact run-binding, zip download, CRC,
// claims-grade byte verification) against a controlled GitHub Actions mock
// — NO network, NO dispatch, NO publication side effect.
//
// P125-01 (R1-03) — WHY THIS IS OUTSIDE THE PRODUCTION SURFACE: the former
// in-production seam exports (`fetchVerifiedClaimsArtifactViaTestHarness` /
// `publishVerifiedProducerArtifactViaTestHarness` in
// src/claimsProducerHandoff.ts) shared the module-private production
// authenticity registry with the production verifier, so a handoff minted
// from fabricated-but-internally-consistent test data could obtain
// PRODUCTION-GRADE authentication and enter the publication path. That
// channel is now closed structurally AND at runtime:
//
//   * STRUCTURAL (Plan A): this harness lives in test/ — outside the
//     production build (tsconfig build compiles `src/**/*` with
//     `rootDir: src`, so a src -> test import is a compile error), outside
//     every production entry point (CLI, workflows, bundles), and the
//     production module exports NO test-harness function at all
//     (regression-tested by scanning the whole src/ tree).
//
//   * RUNTIME (Plan B): the harness drives
//     `verifyClaimsArtifactAgainstControlledTransport` — the verification
//     engine's NON-AUTHENTICATING form. Registration into the module-private
//     production registry (`VERIFIER_ISSUED_CLAIMS_HANDOFFS`) happens ONLY
//     in the REAL_GITHUB_FETCH-bound production route; a harness-minted
//     handoff is therefore permanently refused by
//     `assertVerifierIssuedClaimsHandoff()` and by
//     `runClaimsPublicationSequence()` — with ZERO publication side effects
//     — no matter how internally consistent its evidence is (adversarially
//     regression-tested).
//
// Tests that need a PRODUCTION-ISSUED (registry-registered) handoff offline
// (e.g. positive-path publication-sequence coverage) must instead install
// the controlled mock as the test process's GitHub transport via
// test/installOfflineGithubFetch.ts and mint through the REAL production
// verifier — see test/verifiedHandoffFixture.ts.

import { verifyClaimsArtifactAgainstControlledTransport } from "../src/claimsProducerHandoff.js";
import { ClaimsProducerHandoffError } from "../src/claimsProducerHandoff.js";
import type { ClaimsProducerExpectations, ClaimsProducerHandoffResult } from "../src/claimsProducerHandoff.js";

/**
 * Drive the REAL verification engine offline against a controlled GitHub
 * Actions mock. The result is SEALED (deep-frozen metadata) but NOT
 * production-registered: it can NEVER pass the publication authenticity
 * gate. The explicit `forTestHarnessUseOnly: true` acknowledgment is kept
 * as a guard against accidental use of this test-only capability.
 */
export async function fetchVerifiedClaimsArtifactViaTestHarness(opts: {
  token: string;
  expectations: ClaimsProducerExpectations;
  testHarness: { fetchImpl: typeof fetch; forTestHarnessUseOnly: true };
}): Promise<ClaimsProducerHandoffResult> {
  const seam = opts.testHarness;
  if (!seam || seam.forTestHarnessUseOnly !== true || typeof seam.fetchImpl !== "function") {
    throw new ClaimsProducerHandoffError(
      "the test-harness verification seam requires testHarness: { fetchImpl, forTestHarnessUseOnly: true } — a controlled transport is an explicit, opt-in, test-only capability and is never part of the production verification surface (P125-01 R1-03)",
    );
  }
  return verifyClaimsArtifactAgainstControlledTransport({
    token: opts.token,
    expectations: opts.expectations,
    transport: seam.fetchImpl,
  });
}

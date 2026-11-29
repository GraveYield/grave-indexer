// SPDX-License-Identifier: Apache-2.0
//
// P125-01 (R1-03) — TEST-ONLY offline GitHub fetch dispatcher.
//
// This module is the offline rig that lets tests obtain PRODUCTION-ISSUED
// (registry-registered) handoff results without a network: it installs a
// delegating dispatcher as `globalThis.fetch` and, because the production
// handoff module captures its trusted verification binding
// (`REAL_GITHUB_FETCH`) ONCE at module load, a test process that loads THIS
// module before the production module runs its entire production
// verification/publication stack against the per-test controlled mock —
// with every production check (run identity, workflow registry, artifact
// run-binding, zip/CRC, claims-grade verification, the authenticity gate,
// and the whole draft-first publication sequence) fully enforced. Nothing
// is bypassed: in this process "the real GitHub API" IS the dispatcher, and
// the per-test mock plays GitHub.
//
// ISOLATION PROPERTIES (why this rig cannot weaken the production boundary):
//   * `node --test` runs each test FILE in its own child process, so the
//     dispatcher is process-local by construction; files that do NOT import
//     this module (e.g. test/claimsHandoffTrustedBoundary.test.ts, the
//     adversarial battery) keep the runtime's REAL fetch as the captured
//     trust anchor and prove the production boundary's properties against
//     it.
//   * The production authenticity registry can only be written by the
//     REAL_GITHUB_FETCH-bound production route. The test-only harness
//     (test/claimsHandoffTestHarness.ts) drives the NON-registering
//     controlled-transport engine instead, so a harness-minted handoff can
//     never enter the publication path — in THIS process or anywhere else.
//
// USAGE CONTRACT: any test file whose tests need production-issued handoffs
// MUST import this module FIRST (before any import that transitively loads
// ../src/claimsProducerHandoff.js). ESM evaluates imports in order; the
// first import patches `globalThis.fetch` and then force-loads the
// production module, so its module-load capture observes the dispatcher
// regardless of the rest of the file's import list. If the production module
// was somehow loaded earlier, minting through the production route would
// loudly fail against the real network (401) rather than silently pass.
//
// This file lives in test/ and is excluded from the production build
// (tsconfig build: rootDir `src`, include `src/**/*`); production source
// code cannot import it (a src -> test import is a compile error under that
// configuration).

interface OfflineGithubFetchState {
  /** The currently installed per-test mock, or null for pass-through to the real network. */
  current: typeof fetch | null;
  /** The dispatcher function installed as `globalThis.fetch`. */
  readonly dispatcher: typeof fetch;
}

const realFetch = globalThis.fetch;
const state: OfflineGithubFetchState = {
  current: null,
  dispatcher: (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const impl = state.current ?? realFetch;
    return impl(input, init);
  }) as unknown as typeof fetch,
};

const stateKey = "__GRAVE_INDEXER_OFFLINE_GITHUB_FETCH_STATE__";
if ((globalThis as unknown as Record<string, unknown>)[stateKey] !== undefined) {
  throw new Error("installOfflineGithubFetch must be imported at most once per test process");
}
(globalThis as unknown as Record<string, unknown>)[stateKey] = state;
globalThis.fetch = state.dispatcher;

// Force the production handoff module to evaluate NOW — inside this
// installer's evaluation — so its module-load REAL_GITHUB_FETCH capture
// observes the dispatcher even if a later static import in the importing
// file would otherwise have loaded it first.
await import("../src/claimsProducerHandoff.js");

export const offlineGithubFetch = state;

/**
 * Run `fn` with `impl` installed as THIS process's GitHub transport,
 * restoring the previous installation afterwards (nested/sequential safe —
 * tests within a file run sequentially).
 */
export async function withOfflineGithubFetch<T>(impl: typeof fetch, fn: () => Promise<T>): Promise<T> {
  const previous = state.current;
  state.current = impl;
  try {
    return await fn();
  } finally {
    state.current = previous;
  }
}

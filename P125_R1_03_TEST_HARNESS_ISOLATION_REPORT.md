# P125-01 R1-03 — Test-harness verification vs. production authenticity: structural and runtime isolation

Status: **completed** (round 3 of the P125-01 trust-boundary remediation).
Scope: `GraveYield/grave-indexer` PR #11 only. No protocol-repository change, no workflow dispatch, no real publication, no stable-pointer movement.

## Round 3 finding (this task)

The independent review of the R1-02 closure identified the residual
trust-boundary defect: **the test harness could mint PRODUCTION-GRADE
authenticated handoffs.** The R1-02 closure removed caller-controlled
transports from the production APIs but kept the offline seam inside the
production module:

* `fetchVerifiedClaimsArtifactViaTestHarness()` and
  `publishVerifiedProducerArtifactViaTestHarness()` were exported from
  `src/claimsProducerHandoff.ts` — part of the production surface and
  production build artifact.
* Both drove the SAME private verification engine
  (`verifyClaimsArtifactWith`) and, through it, the SAME
  `sealVerifiedClaimsHandoff()` registration into the production
  authenticity registry (`VERIFIER_ISSUED_CLAIMS_HANDOFFS`).
* The `forTestHarnessUseOnly: true` acknowledgment was a caller-supplied
  boolean — a convention, not an enforcement mechanism.
* Consequence: a caller able to import the module in-process could supply
  an internally consistent fake (run record, workflow registry record,
  artifact record with its run binding, artifact zip), mint a sealed,
  REGISTRY-REGISTERED handoff, and `assertVerifierIssuedClaimsHandoff()`
  — and therefore `runClaimsPublicationSequence()` — would accept it.
  Fabricated evidence could obtain production-grade authentication.

## Round-3 correction

### 1. Structural isolation (Plan A)

* The two `…ViaTestHarness` exports are **removed from the production
  module and from the entire production source tree**. A regression test
  scans every `src/*.ts` file (with comments stripped) and fails if any
  code references `ViaTestHarness`, `forTestHarnessUseOnly`, or a
  `testHarness:` option, and asserts the production module's export list
  contains no test-harness capability.
* The offline harness now lives in `test/claimsHandoffTestHarness.ts` —
  outside the production build (`tsc -p tsconfig.json` compiles `src/**/*`
  with `rootDir: src`, so a src → test import is a compile error), outside
  every production entry point (CLI, workflows, bundles), and therefore
  unreachable from any production artifact.

### 2. Runtime authenticity isolation (Plan B)

* The verification engine **never registers** its result. It deep-freezes
  the metadata (unchanged R1-02 immutability) and returns.
* Registration into `VERIFIER_ISSUED_CLAIMS_HANDOFFS` happens in exactly
  one private function (`verifyAndRegisterClaimsHandoff`), called from
  exactly two places — the production verifier and the production
  composition — both of which bind `REAL_GITHUB_FETCH` (the module-load
  capture) unconditionally and refuse a `fetchImpl` option.
* The controlled-transport engine is exposed ONLY as
  `verifyClaimsArtifactAgainstControlledTransport()` — full pipeline, but
  **permanently non-authenticating**: its results can never pass
  `assertVerifierIssuedClaimsHandoff()` and are refused by
  `runClaimsPublicationSequence()` with ZERO publication side effects.

### 3. Why the boundary is ENFORCED, not conventional

* **Registry exclusivity is architectural.** The only code that can write
  the production registry is a module-private function whose two call
  sites pass the module-private `REAL_GITHUB_FETCH` binding. There is no
  export, no flag, no marker, and no parameter that can register a
  handoff from caller-controlled evidence. The `forTestHarnessUseOnly`
  boolean no longer guards any authenticity property; the only
  caller-controlled route (`verifyClaimsArtifactAgainstControlledTransport`)
  is incapable of registration by construction.
* **Content cannot substitute for registration.** A harness-minted
  handoff is sealed, digest-consistent, and field-for-field valid — and
  still refused, because the gate consults object identity in the
  registry, not content (regression-tested explicitly).
* **Structural exclusion is build-enforced.** The harness module sits in
  `test/`; the production build's `rootDir`/`include` make a production
  import of it a compile error, and the export-scan test keeps the
  production surface free of harness capability going forward.
* **The offline rig is process-local.** `node --test` runs each test file
  in its own child process. Files that need production-registered handoffs
  import `test/installOfflineGithubFetch.ts` FIRST (it installs a
  delegating dispatcher as `globalThis.fetch` before the production module
  is evaluated and force-loads it, so the module-load capture observes the
  dispatcher); the adversarial battery file deliberately does NOT import
  it and keeps the runtime's real fetch as the captured trust anchor. No
  production check is bypassed anywhere: in a dispatcher process, "the
  real GitHub API" IS the per-test mock — every check (run identity,
  workflow registry, artifact run-binding, zip/CRC, claims-grade
  verification, authenticity gate, draft-first sequence) still runs.

### 4. Everything from Rounds 1–2 preserved unchanged

* The deep-freeze seal and the byte-digest re-verification in
  `assertVerifierIssuedClaimsHandoff()`; the module-private registry; the
  owned-byte snapshot in the publication sequence; the R1 field-for-field
  binding of all 14 persisted provenance fields; the production APIs'
  refusal of a `fetchImpl` property (message updated to cite the R1-03
  isolation); the monkey-patch resistance of the module-load capture.

## Changed files

| File | Change |
| --- | --- |
| `src/claimsProducerHandoff.ts` | Removed both `…ViaTestHarness` exports; engine (`verifyClaimsArtifactWith`) no longer registers — freeze only; new private `verifyAndRegisterClaimsHandoff()` is the sole registration route (REAL_GITHUB_FETCH-bound verifier + composition); new exported `verifyClaimsArtifactAgainstControlledTransport()` (non-authenticating offline engine form); composition `publishVerifiedArtifactWith` bound to `REAL_GITHUB_FETCH` only; documentation updated (R1-03). |
| `test/claimsHandoffTestHarness.ts` | NEW — the TEST-ONLY harness (`fetchVerifiedClaimsArtifactViaTestHarness`) driving the non-authenticating engine; explicit `forTestHarnessUseOnly: true` acknowledgment kept as an accidental-use guard; documents the structural + runtime isolation. |
| `test/installOfflineGithubFetch.ts` | NEW — TEST-ONLY offline GitHub fetch dispatcher; installs the delegating dispatcher as `globalThis.fetch` and force-loads the production module so its module-load capture observes the dispatcher; exports `withOfflineGithubFetch`. |
| `test/verifiedHandoffFixture.ts` | Mints publication-test handoffs through the REAL production verifier with the controlled mock installed as the process's GitHub transport (production-registered results); reads the dispatcher state via the global WITHOUT importing the installer (so the adversarial battery file does not transitively patch its fetch). |
| `test/claimsProducerHandoff.test.ts` | Installer imported FIRST; composition-level tests migrated from the removed seam to the REAL `publishVerifiedProducerArtifact` under `withOfflineGithubFetch`; engine tests keep the test-only harness. |
| `test/claimsHandoffImmutability.test.ts` | Installer FIRST; all three composition seam call sites migrated to the REAL production composition; assertions unchanged (stronger: the real production boundary is exercised). |
| `test/claimsPublication.test.ts`, `test/claimsReview.test.ts`, `test/claimsRollbackGitHubAdapter.test.ts` | Installer imported FIRST (side-effect import); no assertion changed. |
| `test/claimsHandoffTrustedBoundary.test.ts` | NEW "R1-03" adversarial batteries (see below); harness import moved to the test-only module; file explicitly does NOT install the dispatcher (real-fetch trust anchor preserved for the monkey-patch test). |
| `docs/CLAIMS_PUBLICATION.md` | New section "Test verification vs. production authenticity (P125-01 R1-03)". |

## New adversarial regression battery (R1-03)

1. **Production surface scan**: the production module exports no
   `*TestHarness*` capability; the two removed seam exports are absent.
2. **Production source-tree scan**: no `src/*.ts` file references the
   harness, `forTestHarnessUseOnly`, or a `testHarness:` option (comments
   stripped before matching).
3. **Gate refusal**: a harness-minted handoff (fabricated but internally
   consistent evidence, sealed, digest-consistent) is REFUSED by
   `assertVerifierIssuedClaimsHandoff()`.
4. **Publication refusal with ZERO side effects**: the same handoff passed
   to the REAL `runClaimsPublicationSequence()` is refused with
   `NOT verifier-issued` — no draft/release, stable pointer untouched, and
   zero publication write calls (the gate runs before even read-only store
   interaction).
5. **Non-accumulating non-authenticity**: repeated harness minting never
   becomes authentic; the controlled-transport route refuses a
   non-function transport outright.
6. **R1-02 battery preserved unchanged**: production composition/verifier
   refuse `fetchImpl` injection before any verification or write; the
   monkey-patch cannot redirect the module-load-captured binding; the
   harness acknowledgment guard still refuses missing/false opt-ins.
7. **Offline positive coverage preserved**: the publication-sequence,
   immutability, review, and rollback suites mint production-registered
   handoffs through the REAL production verifier in a dispatcher process
   and pass unchanged (no assertion weakened, no test deleted).

## Verification

* `pnpm exec tsc -p tsconfig.typecheck.json --noEmit` — clean.
* Full offline battery (`pnpm run test:offline`): 814 tests / 114 suites —
  **all pass** (pre-R1-03 baseline: 809 tests / 112 suites, all pass;
  +5 new R1-03 adversarial tests and 2 new suites, plus the two new
  test-only support modules; no test deleted, no assertion weakened).

## Limitations (stated, not hidden)

* **The producer side of the handoff is still UNPROVEN end-to-end.** The
  graveyield-protocol `claims-snapshot.yml` workflow (protocol PR #125)
  has never been dispatched and no claims-grade artifact exists yet; the
  real producer → indexer handoff and a real production deployment remain
  unverified. No simulated fixture substitutes for that dependency.
* **Pre-load trust-anchor initialization is out of scope** (unchanged from
  R1-02): code that controls the runtime BEFORE the production module is
  evaluated can influence the module-load `REAL_GITHUB_FETCH` capture.
  That is equivalent to controlling process initialization and is outside
  the API-level trust boundary; the module-load capture remains immune to
  any LATER monkey-patching (regression-tested).
* **A caller that deliberately imports test-file code into a production
  runtime** could invoke the offline harness — but the result is
  permanently non-authenticating, so this gains an attacker nothing: the
  publication gate still refuses it. Importing and executing arbitrary
  test code in a production process is equivalent to arbitrary in-process
  code execution and outside the API-level boundary.
* The offline dispatcher rig relies on `node --test` per-file process
  isolation (verified for the pinned Node 24 runner); a runner that shared
  one process across all files would require the battery file to run in a
  separate command.

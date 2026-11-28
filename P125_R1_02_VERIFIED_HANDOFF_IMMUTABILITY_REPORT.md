# P125 R1-02 — Verified Producer Handoff: Immutable and Non-Forgeable at the Publication Boundary

- **Date:** 2026-11-29
- **Repository:** `GraveYield/grave-indexer`
- **PR:** #11 (OPEN, unmerged) — "P125-01: consolidated trusted-producer handoff …"
- **Branch:** `p125-01-consolidated-trusted-producer-handoff` (base: `main`)
- **Initial live head SHA (at task start):** `28223a3a4505069c4e0bf6573efd7237f8ee71a5` (identical to the last independently reviewed head)
- **Initial live base SHA:** `6b775d20cc154c0b791cea7d097506bad5387f3d` (live `main` — unchanged, identical to the base SHA at last review)
- **Exact commit SHA for this correction:** `16dbdb7f98509c822125f4aacb31ea02c1d7c872` ("fix(P125-01 R1-02): make the verified producer handoff immutable and non-forgeable at the publication boundary")
- **Final live head SHA:** the commit that carries this report is the final head of PR #11; it is reproducibly obtained with
  `git log -1 --format=%H -- P125_R1_02_VERIFIED_HANDOFF_IMMUTABILITY_REPORT.md`
  and equals the live PR head recorded in the task completion response (a commit object cannot contain its own SHA; the self-locating expression above is exact). The final base SHA remains `6b775d20cc154c0b791cea7d097506bad5387f3d`.
- **PR state after the task:** open, not merged, no history rewrite (forward-only commits on the existing branch; no force-push).

## Defect closed (R1-02)

`publishVerifiedProducerArtifact()` handed a **mutable** handoff result to the caller-provided `publish` callback, and `runClaimsPublicationSequence()` accepted any structurally compatible object as `verifiedHandoff`. A callback could mutate provenance fields — in particular the six fields lacking independent pins (`workflowRef`, `workflowId`, `runId`, `artifactId`, `artifactName`, `artifactZipByteLength`) — or the artifact bytes **after** GitHub validation and **before** publication; the R1 field-for-field comparison then compared the replacement evidence against the **same mutated object** and passed, even though the handoff no longer represented the identity originally validated against GitHub. A caller could equally forge a lookalike handoff outright.

## Changed files and purpose

| File | Purpose |
| --- | --- |
| `src/claimsProducerHandoff.ts` | Verifier-side sealing + verifier-issued identity: module-private `VERIFIER_ISSUED_CLAIMS_HANDOFFS` WeakSet, `sealVerifiedClaimsHandoff()` (deep-freeze of the top-level result and the nested `trustedProducer` record, registration of the exact object), exported `assertVerifierIssuedClaimsHandoff()` authenticity/integrity gate (no registration API, brand value, or marker is exported), seal applied to the return value of `fetchVerifiedClaimsArtifact()`, authenticity re-assertion in `publishVerifiedProducerArtifact()` before the publish callback runs. |
| `src/claimsPublication.ts` | Publication-boundary enforcement: `runClaimsPublicationSequence()` runs the authenticity gate FIRST (before even read-only store interaction), then takes an OWNED defensive snapshot (`Uint8Array.from`) of the artifact bytes used by every later step (validation, digest, evidence binding, manifest, draft upload, read-back, release verification). Interface documentation updated. The existing R1 field-for-field binding of all 14 persisted provenance fields is preserved unchanged. |
| `test/verifiedHandoffFixture.ts` (new) | Test fixture producing AUTHENTIC verifier-issued handoffs by running the REAL `fetchVerifiedClaimsArtifact()` against a controlled Actions-API mock (run + numeric-id workflow registry + artifact run-binding + zip, CRC-checked, claims-grade verification). Provides `verifiedHandoffForPublicationInput()` (fallback to canonical valid bytes for deliberately-invalid artifact fixtures), `verifierFixtureEnv()` (handoff + matching fetch/expectations for composition tests), and `validFixtureArtifactBytes()`. |
| `test/claimsHandoffImmutability.test.ts` (new) | The R1-02 adversarial regression battery (21 tests — see below). |
| `test/claimsPublication.test.ts` | Handoff/evidence fixtures converted from hand-crafted objects to authentic verifier-issued handoffs (async); all existing assertions, pins, and rollback/pointer guarantees retained. One deep-equal assertion adapted to the owned-byte snapshot (content-level comparison). |
| `test/claimsReview.test.ts` | Same fixture conversion (`input()` builds evidence exclusively from the authentic handoff; non-SHA sourceCommit overrides still fail at the sourceCommit gate with the original message). No check weakened. |
| `test/claimsRollbackGitHubAdapter.test.ts` | Same fixture conversion; all adapter/rollback/concurrency tests retained unchanged. |

No trust pins, producer workflow identity, branch allowlists, artifact size limits, or other security policy values were changed. No existing test or check was weakened or deleted; the fixture conversion routes tests through the real verifier, which is strictly stronger.

## Runtime immutability strategy (metadata)

Immediately after all GitHub-authoritative checks pass, `fetchVerifiedClaimsArtifact()` calls `sealVerifiedClaimsHandoff()`, which `Object.freeze()`s the nested `trustedProducer` provenance record and then the top-level handoff result. All identity fields (top-level scalars and the nine provenance fields) are primitives; freezing the containing objects makes every assignment throw in strict mode (ESM) and makes `Object.defineProperty` refuse, so the recorded identity cannot change after verification. TypeScript `readonly` declarations are not relied upon for runtime safety — the freeze is a runtime mechanism. `publishVerifiedProducerArtifact()` additionally re-asserts the full invariant before exposing the handoff to the callback.

## Artifact-byte ownership / immutability strategy

`Object.freeze()` is deliberately **not** applied to the `Uint8Array` view (freezing a non-empty typed array throws in Node.js — verified and explicitly avoided). Byte ownership is enforced by three cooperating mechanisms:

1. **Frozen digest anchor:** `artifactSha256Hex` (computed at verification time) is a frozen property.
2. **Boundary re-verification:** `assertVerifierIssuedClaimsHandoff()` re-hashes the exposed bytes and refuses any divergence from the frozen digest — so post-verification byte mutation through any retained alias is rejected before any publication side effect.
3. **Owned-byte snapshot:** `runClaimsPublicationSequence()` snapshots its own defensive copy (`Uint8Array.from(input.artifactBytes)`) at the trust boundary, immediately after the authenticity gate. Validation, digest computation, evidence binding, manifest, draft upload, draft read-back, versioned-release verification, and the activated-pointer verification all refer to that same isolated copy; mutation of any caller-retained alias after entry cannot diverge the bytes that are validated, digested, and published. (Mutation of the copy by an injected store dependency is caught by the pre-existing draft read-back digest gate before the immutable flip — regression-tested.)

Exact byte content and all existing byte-level validation semantics are preserved: the bytes are copied, never transformed.

## How verifier-issued authenticity is enforced

- The module-private `VERIFIER_ISSUED_CLAIMS_HANDOFFS = new WeakSet<object>()` is populated **only** inside `fetchVerifiedClaimsArtifact()`, via the module-private `sealVerifiedClaimsHandoff()`. Nothing that can mint authenticity is exported: no registration function, no brand/secret value, no public boolean or string marker, no copyable symbol, no exported constructor.
- The publication boundary (`runClaimsPublicationSequence()`) and the composition boundary (`publishVerifiedProducerArtifact()`) call `assertVerifierIssuedClaimsHandoff()`, which requires: object identity in the WeakSet, intact freeze seals, and byte-digest agreement.

## Why caller-created / cloned / spread / deserialized objects cannot pass

Any object that was not returned by this verifier is a different object identity and is absent from the module-private WeakSet. Spreading (`{...h}`), nested spread clones, `structuredClone()`, `JSON.parse(JSON.stringify(...))`, manual field-by-field reconstruction, property-copied + `Object.freeze`-sealed lookalikes, and lookalikes decorated with plausible public markers (`verifierIssued`, `isAuthentic`) all fail the WeakSet membership test and are refused with zero side effects. Markers copied from an authentic handoff carry no authority because no marker is consulted — only the verifier's private registry. The gate function itself is exported, but it is a pure predicate/assertion: it can only confirm or reject, never register.

## How the 14 persisted provenance fields remain bound to the original verified result

The R1 mechanism is fully preserved: `validateClaimsTrustedProducerEvidence()` compares every persisted field (`producerRepo`, `headRepo`, `branch`, `workflowId`, `workflowPath`, `workflowRef`, `workflowName`, `runId`, `sourceSha`, `artifactId`, `artifactName`, `artifactSha256`, `artifactByteLength`, `artifactZipByteLength`) field-for-field against `claimsTrustedProducerEvidenceFromHandoff(verifiedHandoff)`, rejects extra evidence fields, and the manifest persists the handoff-derived record itself. R1-02 removes the residual loophole: because `verifiedHandoff` is now guaranteed authentic and sealed (metadata frozen, bytes digest-bound), the comparison's expected values can no longer be replaced between verification and publication. The six previously un-pinned fields are anchored by the seal + authenticity gate; the pin-covered fields and the exact-digest/length bindings are unchanged.

## How source commit, artifact digest and byte length remain bound to exact publication inputs

- `sourceSha` ↔ `sourceCommit`: unchanged R1 binding (`validateClaimsTrustedProducerEvidence`).
- `artifactSha256` / `artifactByteLength` ↔ published bytes: the frozen handoff digest is compared against the digest computed over the owned-byte snapshot; the same snapshot is uploaded, read back, re-verified, and re-verified again from the versioned release and the activated stable pointer (existing multi-gate design, unchanged).
- All refer to the same owned byte sequence created at the single trust boundary described above; no second copy path exists.

## Evidence that validation precedes all publication writes

`runClaimsPublicationSequence()` order: authenticity gate → owned-byte snapshot → sourceCommit gate → previous-pointer read (read-only) → `validate-artifact` → `compute-digest` → `validateClaimsTrustedProducerEvidence` (all 14 field bindings + source-commit + digest/length binding) → **first write** (`create-draft-release`). The write-observing tracker in the adversarial battery (`trackedPublicationStore()`) asserts for every rejection case that **no** write method was ever invoked, no draft/release exists, and the stable ref is untouched.

## New adversarial test cases and results

`test/claimsHandoffImmutability.test.ts` — 21 tests, all pass on the final commit:

- **A. Callback mutation (15 tests, through the real `publishVerifiedProducerArtifact` → callback → `runClaimsPublicationSequence` composition):** mutation attempts of `trustedProducer.workflowRef`, `workflowId`, `runId`, `artifactId`, `artifactName`, `artifactZipByteLength`, `producerRepo`, `headRepo`, `branch`, `workflowPath`, `workflowName`, `runHeadSha`, `artifactSha256Hex` — each attempt throws against the sealed object, the derived evidence remains the pristine verified identity, and the persisted manifest equals the original GitHub-verified values. Artifact-byte mutation through a retained alias inside the callback is refused at the boundary (frozen-digest gate) with zero side effects. `Object.defineProperty` redefinition attempts on the sealed handoff throw and change nothing.
- **B. Forgery/cloning (2 tests, 9 forged shapes):** hand-constructed lookalike (with correct digest), spread clone, deep spread clone (nested provenance + copied bytes), `structuredClone`, JSON round-trip, forged lookalike sealed with `Object.freeze` to mimic the result, authentic metadata + replaced bytes, authentic bytes + replaced metadata, and a deserialized lookalike decorated with copied public markers — every one refused before any publication write (zero writes observed), and each also refused by the direct authenticity predicate.
- **C. TOCTOU (2 tests):** mutating the only caller-reachable alias (`handoff.bytes`) after the gate cannot change what is published (the published bytes still hash to the verified digest; the owned snapshot isolates publication); an injected store corrupting the uploaded bytes in place is caught by the draft read-back gate before the immutable flip (no release, no tag object, no stable-ref move, draft cleaned up).
- **E. Positive path (2 tests):** authentic unmodified handoff publishes; all 14 persisted provenance fields exactly match the original GitHub-verified handoff (field-by-field); artifact digest/byte length match the exact published bytes; manifest digest and the stable-pointer chain (ref → tag object → pointer → versioned release) remain correct; each verifier call issues an independent sealed result.

**Baseline regression proof:** the same battery, run against the pre-fix head `28223a3a4505069c4e0bf6573efd7237f8ee71a5` in a temporary git worktree (removed afterwards; the PR branch was never touched), fails **19 of 21** tests — exactly the mutation and forgery cases the correction targets. (The two passing cases are the positive-path control and the injected-store read-back case, which the pre-fix read-back gate already covered.)

## Full and targeted test counts/results (final commit `16dbdb7f98509c822125f4aacb31ea02c1d7c872`)

- Full offline battery (`pnpm run test:offline`): **805 tests / 111 suites — 805 pass, 0 fail** (baseline before the correction: 784 tests, all pass; +21 new adversarial tests).
- Targeted: `claimsProducerHandoff` 50/50, `claimsPublication` 28/28, `claimsReview` 30/30, `claimsRollbackGitHubAdapter` 16/16, `claimsHandoffImmutability` 21/21 — all pass.

## Typecheck and lint/format

- Typecheck (`tsc -p tsconfig.typecheck.json --noEmit` after SDK build): **PASS** on the final commit.
- Lint/format: **no lint or format check is configured in this repository** (`package.json` defines no `lint`/`format` script; no ESLint/Prettier config exists). No lint result is claimed.

## CI on the final head

CI runs are associated with the exact final head SHA and were inspected via the GitHub API after pushing (run IDs, job names, and conclusions are recorded in the task completion response for this task; the `ci` workflow runs `build + typecheck + unit battery` and `devnet evidence-path smoke` on every PR head). Checks were NOT relied on from any prior commit.

## Prohibited actions — explicit confirmation

No protocol PR #125 or salvor-bots PR #9 modification; no indexer PR #9/#10 modification; no new PR created; PR #11 NOT merged; no producer workflow dispatch; no claims artifact published or released anywhere; no stable pointer moved or mutated in any live repository; no Testnet or Mainnet transaction; no credentials, tokens, private keys, or secret-bearing RPC URLs generated, exposed in output, or committed (the repository PAT was used only for API reads, clone, and push and appears nowhere in the diff, tests, or this report); no trust pins or security policy relaxed. All GitHub interactions were GET-only except the two forward-only commits pushed to the existing PR branch.

## Remaining limitations

- **No genuine cross-repository producer-to-indexer integration has been demonstrated.** The producer workflow (`GraveYield/graveyield-protocol` `claims-snapshot.yml`, protocol PR #125) still has zero runs and no `claims-artifact.json` artifact has ever been produced or retrieved from it. All verification here is consumer-side machinery proven against controlled API mocks. This task did not authorize dispatching the producer workflow, and that limitation remains unless independently verified through an explicitly authorized process.
- Branch protection / rulesets on the producer repository remain owner-configured operational controls that code cannot enforce.
- The `Uint8Array` view inside a sealed handoff is not itself frozen (JS cannot freeze typed-array memory); immutability of byte content is enforced by the frozen digest anchor, boundary re-verification, and the owned-byte snapshot — the design intent, verified by the adversarial battery.

# P125 R1-02 — Verified Producer Handoff: Immutable and Non-Forgeable at the Publication Boundary

- **Date:** 2026-11-29
- **Repository:** `GraveYield/grave-indexer`
- **PR:** #11 (OPEN, unmerged) — "P125-01: consolidated trusted-producer handoff …"
- **Branch:** `p125-01-consolidated-trusted-producer-handoff` (base: `main`)
- **Base SHA (both rounds):** `6b775d20cc154c0b791cea7d097506bad5387f3d` (live `main` — never changed)
- **Round 1** (sealing + verifier-issued authenticity):
  - Initial live head SHA: `28223a3a4505069c4e0bf6573efd7237f8ee71a5` (identical to the last independently reviewed head at that time)
  - Correction commit: `16dbdb7f98509c822125f4aacb31ea02c1d7c872`
  - Reviewed head (independent review found the remaining fetch-injection weakness): `f771d43304a32fc9c9772047986cb50f9330b7bc`
- **Round 2 — R1-02 closure** (this task; trusted verification boundary):
  - Initial live head SHA at task start: `f771d43304a32fc9c9772047986cb50f9330b7bc` (verified live via the GitHub API: PR open, unmerged, mergeable, head and base exactly as reviewed)
  - Correction commit: `3f95b52e4e59d3afb376a3196b2bc13b26d9ec07` ("fix(P125-01 R1-02 closure): trusted verification boundary — production handoffs only minted against the real GitHub API")
- **Final live head SHA:** the commit that carries this report is the final head of PR #11; it is reproducibly obtained with
  `git log -1 --format=%H -- P125_R1_02_VERIFIED_HANDOFF_IMMUTABILITY_REPORT.md`
  and equals the live PR head recorded in the task completion response (a commit object cannot contain its own SHA; the self-locating expression above is exact). The final base SHA remains `6b775d20cc154c0b791cea7d097506bad5387f3d`.
- **PR state after the task:** open, not merged, no history rewrite (forward-only commits on the existing branch; no force-push).

## Defect closed in Round 1 (R1-02, original)

`publishVerifiedProducerArtifact()` handed a **mutable** handoff result to the caller-provided `publish` callback, and `runClaimsPublicationSequence()` accepted any structurally compatible object as `verifiedHandoff`. A callback could mutate provenance fields — in particular the six fields lacking independent pins (`workflowRef`, `workflowId`, `runId`, `artifactId`, `artifactName`, `artifactZipByteLength`) — or the artifact bytes **after** GitHub validation and **before** publication; the R1 field-for-field comparison then compared the replacement evidence against the **same mutated object** and passed, even though the handoff no longer represented the identity originally validated against GitHub. A caller could equally forge a lookalike handoff outright.

## Defect closed in Round 2 (R1-02 closure — the remaining route found by independent review)

The independent review of the Round-1 head (`f771d433…`) confirmed all Round-1 properties but identified the residual weakness: **the verifier authenticity guarantee could be bypassed through the injectable fetch function.** `fetchVerifiedClaimsArtifact()` accepted a caller-supplied `fetchImpl` (and `publishVerifiedProducerArtifact()` exposed and forwarded the same option), and the module-private WeakSet registered **every** object the verifier returned — without distinguishing between a handoff verified against the REAL GitHub API and one "verified" against responses fabricated by a caller-controlled transport. A caller could supply an internally consistent fake (run record, workflow registry record, artifact record with its run binding, artifact zip), the verifier would accept those responses, seal the result, and register it as authentic, and the publication boundary would then accept it because the object was in the private registry. The problem was not that the WeakSet could be forged; it was that the public verifier API let callers control the evidence used to mint a registry-registered object.

### Round-2 correction (trusted verification boundary)

1. **No caller-controlled transport in the production API.** `fetchVerifiedClaimsArtifact()` and `publishVerifiedProducerArtifact()` accept **no** `fetchImpl` option (removed from the exported option types). A `fetchImpl` property anywhere in the options object — including one injected through a type escape (`as unknown as …`) — is refused at runtime **before any check, any network call, any registry registration, and any publish-callback invocation** (zero publication side effects).
2. **Production handoffs only minted against the real GitHub API.** The production verifier is hard-wired to `REAL_GITHUB_FETCH` — the runtime's real GitHub-backed fetch implementation captured **once at module load** — and never reads `globalThis.fetch` at call time, so a later monkey-patch of the global cannot redirect it. A verifier-issued (registry-registered) handoff can therefore only be minted against REAL GitHub API responses.
3. **Mock injection only behind an explicit test-harness seam.** Controlled/mock GitHub transports survive exclusively behind `fetchVerifiedClaimsArtifactViaTestHarness()` / `publishVerifiedProducerArtifactViaTestHarness()`, whose options are structurally distinct from the production API (`testHarness: { fetchImpl, forTestHarnessUseOnly: true }` — the acknowledgment is validated at runtime). The seam shares the exact same private verification engine and composition logic (verify → assert verifier-issued authenticity → publish), so offline tests exercise the EXACT production boundary; production publication code (the publication CLI and every caller of the production composition) must not reference it, and the production API surface offers no route to it.
4. **Everything from Round 1 preserved unchanged:** the deep-freeze seal, the module-private `VERIFIER_ISSUED_CLAIMS_HANDOFFS` WeakSet, `assertVerifierIssuedClaimsHandoff()` (registry membership + intact freeze + byte-digest re-verification), the owned-byte snapshot in the publication sequence, and the R1 field-for-field binding of all 14 persisted provenance fields.

## Round-2 changed files and purpose

| File | Purpose |
| --- | --- |
| `src/claimsProducerHandoff.ts` | Trusted verification boundary: module-load-captured `REAL_GITHUB_FETCH` binding; the verification engine is now the module-private `verifyClaimsArtifactWith()` (never exported); production `fetchVerifiedClaimsArtifact()` / `publishVerifiedProducerArtifact()` accept no transport option and refuse a `fetchImpl` property at runtime; new explicit test-harness seam exports `fetchVerifiedClaimsArtifactViaTestHarness()` / `publishVerifiedProducerArtifactViaTestHarness()` with runtime-validated `forTestHarnessUseOnly: true` acknowledgment; the composition engine `publishVerifiedArtifactWith()` keeps the authenticity re-assertion before the publish callback. |
| `test/claimsHandoffTrustedBoundary.test.ts` (new) | The Round-2 adversarial regression battery (4 tests — see below). |
| `test/verifiedHandoffFixture.ts` | Fixture now mints authentic handoffs through the `ViaTestHarness` seam (the only sanctioned controlled-transport route); header documentation updated. All fixture behavior unchanged. |
| `test/claimsProducerHandoff.test.ts` | Mechanical migration of every verifier/composition call that passed a mock `fetchImpl` to the seam (option shape `testHarness: { fetchImpl, forTestHarnessUseOnly: true }`). No assertion changed; no test weakened or deleted. The one call that passes no transport (`producerRunId: 0` local-validation test) now exercises the PRODUCTION verifier directly. |
| `test/claimsHandoffImmutability.test.ts` | Same mechanical migration for the three composition-level tests (callback-mutation battery, byte-alias refusal, positive path). No assertion changed. |
| `docs/CLAIMS_PUBLICATION.md` | New section "Verifier-issued authenticity and the trusted verification boundary (P125-01 R1-02)" documenting the seal, the authenticity gate, and the Round-2 boundary (no transport option, module-bound real fetch, test-only seam). |

No trust pins, producer workflow identity, branch allowlists, artifact size limits, or other security policy values were changed. No existing test or check was weakened or deleted; the only test-source changes are mechanical seam migrations and the new battery.

## Runtime immutability strategy (metadata — Round 1, unchanged)

Immediately after all GitHub-authoritative checks pass, the verifier calls `sealVerifiedClaimsHandoff()`, which `Object.freeze()`s the nested `trustedProducer` provenance record and then the top-level handoff result. All identity fields (top-level scalars and the nine provenance fields) are primitives; freezing the containing objects makes every assignment throw in strict mode (ESM) and makes `Object.defineProperty` refuse, so the recorded identity cannot change after verification. TypeScript `readonly` declarations are not relied upon for runtime safety — the freeze is a runtime mechanism. The composition additionally re-asserts the full invariant before exposing the handoff to the callback.

## Artifact-byte ownership / immutability strategy (Round 1, unchanged)

`Object.freeze()` is deliberately **not** applied to the `Uint8Array` view (freezing a non-empty typed array throws in Node.js — verified and explicitly avoided). Byte ownership is enforced by three cooperating mechanisms:

1. **Frozen digest anchor:** `artifactSha256Hex` (computed at verification time) is a frozen property.
2. **Boundary re-verification:** `assertVerifierIssuedClaimsHandoff()` re-hashes the exposed bytes and refuses any divergence from the frozen digest — so post-verification byte mutation through any retained alias is rejected before any publication side effect.
3. **Owned-byte snapshot:** `runClaimsPublicationSequence()` snapshots its own defensive copy (`Uint8Array.from(input.artifactBytes)`) at the trust boundary, immediately after the authenticity gate. Validation, digest computation, evidence binding, manifest, draft upload, draft read-back, versioned-release verification, and the activated-pointer verification all refer to that same isolated copy; mutation of any caller-retained alias after entry cannot diverge the bytes that are validated, digested, and published. (Mutation of the copy by an injected store dependency is caught by the pre-existing draft read-back digest gate before the immutable flip — regression-tested.)

Exact byte content and all existing byte-level validation semantics are preserved: the bytes are copied, never transformed.

## How verifier-issued authenticity is enforced (Round 1 + Round 2)

- The module-private `VERIFIER_ISSUED_CLAIMS_HANDOFFS = new WeakSet<object>()` is populated **only** inside the verifier, via the module-private `sealVerifiedClaimsHandoff()`. Nothing that can mint authenticity is exported: no registration function, no brand/secret value, no public boolean or string marker, no copyable symbol, no exported constructor.
- The publication boundary (`runClaimsPublicationSequence()`) and the composition boundary call `assertVerifierIssuedClaimsHandoff()`, which requires: object identity in the WeakSet, intact freeze seals, and byte-digest agreement.
- **Round 2 closes the evidence-supply side:** registry registration can only happen through the verifier, and the production verifier can only be driven by `REAL_GITHUB_FETCH` — the evidence used to mint a registry-registered object is therefore always the real GitHub API's response to read-only GET requests, never caller-fabricated transport output. The only alternative transport route is the explicit, opt-in, structurally distinct test-harness seam, which is not reachable from any production publication API.

## Why caller-created / cloned / spread / deserialized / fabricated objects cannot pass

Any object that was not returned by this verifier is a different object identity and is absent from the module-private WeakSet. Spreading (`{...h}`), nested spread clones, `structuredClone()`, `JSON.parse(JSON.stringify(...))`, manual field-by-field reconstruction, property-copied + `Object.freeze`-sealed lookalikes, and lookalikes decorated with plausible public markers (`verifierIssued`, `isAuthentic`) all fail the WeakSet membership test and are refused with zero side effects. Markers copied from an authentic handoff carry no authority because no marker is consulted — only the verifier's private registry. The gate function itself is exported, but it is a pure predicate/assertion: it can only confirm or reject, never register.

**Fabricated evidence (Round 2):** an attempt to mint through the PRODUCTION API with a caller-controlled transport is refused before any verification runs — no object is produced at all, so there is nothing the publication boundary could accept. Patching `globalThis.fetch` does not redirect the production verifier (module-load-captured binding). Regression-tested.

## How the 14 persisted provenance fields remain bound to the original verified result

The R1 mechanism is fully preserved: `validateClaimsTrustedProducerEvidence()` compares every persisted field (`producerRepo`, `headRepo`, `branch`, `workflowId`, `workflowPath`, `workflowRef`, `workflowName`, `runId`, `sourceSha`, `artifactId`, `artifactName`, `artifactSha256`, `artifactByteLength`, `artifactZipByteLength`) field-for-field against `claimsTrustedProducerEvidenceFromHandoff(verifiedHandoff)`, rejects extra evidence fields, and the manifest persists the handoff-derived record itself. Round 1 guaranteed the comparison's expected values come from a sealed, authentic object; Round 2 guarantees that object was minted against the REAL GitHub API (not caller-fabricated responses). The six previously un-pinned fields are anchored by the seal + authenticity gate; the pin-covered fields and the exact-digest/length bindings are unchanged.

## How source commit, artifact digest and byte length remain bound to exact publication inputs

- `sourceSha` ↔ `sourceCommit`: unchanged R1 binding (`validateClaimsTrustedProducerEvidence`).
- `artifactSha256` / `artifactByteLength` ↔ published bytes: the frozen handoff digest is compared against the digest computed over the owned-byte snapshot; the same snapshot is uploaded, read back, re-verified, and re-verified again from the versioned release and the activated stable pointer (existing multi-gate design, unchanged).
- Round 2 adds: the bytes themselves originate from the artifact zip served by the REAL GitHub API for the validated run (the production verifier has no route to download from a caller-controlled transport).
- All refer to the same owned byte sequence created at the single trust boundary described above; no second copy path exists.

## Evidence that validation precedes all publication writes

`runClaimsPublicationSequence()` order: authenticity gate → owned-byte snapshot → sourceCommit gate → previous-pointer read (read-only) → `validate-artifact` → `compute-digest` → `validateClaimsTrustedProducerEvidence` (all 14 field bindings + source-commit + digest/length binding) → **first write** (`create-draft-release`). The write-observing tracker in the adversarial batteries (`trackedPublicationStore()` / write-tracking proxy) asserts for every rejection case that **no** write method was ever invoked, no draft/release exists, and the stable ref is untouched.

**Round-2 rejections happen even earlier:** the `fetchImpl`-injection guards in `fetchVerifiedClaimsArtifact()` / `publishVerifiedProducerArtifact()` throw before ANY check, network call, registration, or publish-callback invocation — regression-tested with publish-callback spies, fabricated-transport call counters, and the write tracker.

## Round-2 adversarial regression tests and baseline proof

`test/claimsHandoffTrustedBoundary.test.ts` — 4 tests, all pass on the final commit:

1. **Production publication composition refuses `fetchImpl` injection** (injected through a type escape with a fully fabricated, internally consistent GitHub Actions mock): refused with the boundary error before ANY verification, the publish callback NEVER runs (spy), the fabricated transport is NEVER consulted (call counter = 0), and no publication write is issued.
2. **Production verifier refuses `fetchImpl` injection**: the minting attempt is refused outright — no handoff object is produced at all, so nothing can enter the publication boundary; the fabricated responses are never consulted.
3. **Monkey-patching `globalThis.fetch` cannot redirect the production verifier**: with the global replaced by a fabricating recorder, the production verifier (no options beyond token + expectations) still rejects (the module-bound real fetch performs the actual request; the test tolerates either a GitHub HTTP error or a network error) and the fabrication is never consulted (call counter = 0). A 20 s guard bounds the live read-only GET (nonexistent run; GET-only, no side effects).
4. **The test-harness seam requires the explicit opt-in acknowledgment**: a missing or false `forTestHarnessUseOnly` value is refused even when a transport is supplied — the seam cannot be used accidentally.

**Baseline behavioral proof:** an adversarial probe run against the pre-fix head `f771d43304a32fc9c9772047986cb50f9330b7bc` in a temporary git worktree (removed afterwards; the PR branch never touched) demonstrated the hole exactly as the independent review described: with fabricated GitHub responses supplied through `fetchImpl`, `fetchVerifiedClaimsArtifact()` on the pre-fix code **MINTED a verifier-issued handoff** (`artifactId 9001`, `runId 42`, `workflowRef 'refs/heads/main'` — the fabricated identity) **and the `publishVerifiedProducerArtifact()` publish callback RAN on the fabricated evidence**. On the fixed code the same injection route is refused before any verification. Additionally, the new battery file fails to even load on the pre-fix head (the seam exports do not exist there), as do the migrated suites — the new tests cannot pass on the baseline.

## Full and targeted test counts/results (fix commit `3f95b52e4e59d3afb376a3196b2bc13b26d9ec07`)

- Frozen-lockfile install (`pnpm@9 install --frozen-lockfile`, matching the CI-pinned major): PASS.
- Full offline battery (`pnpm run test:offline`): **809 tests / 112 suites — 809 pass, 0 fail** (pre-Round-2 baseline: 805 tests / 111 suites, all pass; +4 new trusted-boundary tests, +1 new suite file).
- Targeted: `claimsProducerHandoff` + `claimsHandoffImmutability` 71/71, `claimsPublication` + `claimsReview` + `claimsRollbackGitHubAdapter` 74/74, `claimsHandoffTrustedBoundary` 4/4 — all pass.
- Typecheck (`tsc -p tsconfig.typecheck.json --noEmit` after the pinned-protocol SDK build): **PASS** on the fix commit.
- Lint/format: **no lint or format check is configured in this repository** (`package.json` defines no `lint`/`format` script; no ESLint/Prettier config exists). No lint result is claimed.

## CI on the fix commit and the final head

- Fix commit `3f95b52e4e59d3afb376a3196b2bc13b26d9ec07`: CI run **46189777974** (workflow `ci`) — conclusion **success** (both jobs: build + typecheck + offline battery; devnet evidence-path smoke), verified via the GitHub API.
- Final head (the commit carrying this report): CI runs are associated with the exact final head SHA, reproducible via the self-locating expression above, and were inspected via the GitHub API after pushing; the run IDs and conclusions are recorded in the task completion response. The final head differs from the fix commit only by this report file, so it executes the identical workflow definition. Checks were NOT relied on from any prior commit.

## Prohibited actions — explicit confirmation

No protocol PR #125 or salvor-bots PR #9 modification; no indexer PR #9/#10 modification; no new PR created; PR #11 NOT merged; no producer workflow dispatch; no claims artifact published or released anywhere; no stable pointer moved or mutated in any live repository; no Testnet or Mainnet transaction; no credentials, tokens, private keys, or secret-bearing RPC URLs generated, exposed in output, or committed (the repository PAT was used only for API reads, clone, and push and appears nowhere in the diff, tests, or this report); no trust pins or security policy relaxed. All GitHub interactions were GET-only except the two forward-only commits pushed to the existing PR branch. The monkey-patch regression test performs exactly one read-only GET against the real GitHub API for a nonexistent run and expects (and requires) that request to fail; it performs no write, dispatch, or release action.

## Remaining limitations

- **No genuine cross-repository producer-to-indexer integration has been demonstrated.** The producer workflow (`GraveYield/graveyield-protocol` `claims-snapshot.yml`, protocol PR #125) still has zero runs and no `claims-artifact.json` artifact has ever been produced or retrieved from it. All verification here is consumer-side machinery proven against controlled API mocks (plus the one read-only negative probe against the real API). This task did not authorize dispatching the producer workflow, and that limitation remains unless independently verified through an explicitly authorized process.
- **The test-harness seam is an in-process export.** It is named, documented, and structurally separated (explicit `forTestHarnessUseOnly: true` acknowledgment) so that no production publication API can route fabricated evidence into the verifier, and production publication code must not reference it. JavaScript module graphs provide no hard friend-visibility mechanism, so a caller able to import module internals in-process could still invoke the seam directly; that capability is equivalent to arbitrary in-process code execution and is outside the API-level trust boundary this correction closes.
- Branch protection / rulesets on the producer repository remain owner-configured operational controls that code cannot enforce.
- The `Uint8Array` view inside a sealed handoff is not itself frozen (JS cannot freeze typed-array memory); immutability of byte content is enforced by the frozen digest anchor, boundary re-verification, and the owned-byte snapshot — the design intent, verified by the adversarial batteries.

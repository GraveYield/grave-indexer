# Claims-artifact publication — draft-first lifecycle and stable pointer

Status: **implemented** (`src/claimsArtifact.ts`, `src/claimsPublication.ts`).
Companion docs: `SNAPSHOT_PUBLICATION.md` (the ConsoleSnapshotV2
pool-discovery pipeline — a SEPARATE artifact family; this document
covers only the claims artifact).

## Scope and separation

The claims artifact is the exact byte document the Rust
`grave-snapshotter-cli` (D2/D3) seals: format v2, complete governed
provenance (sink ledger + locker evidence), the leaf set, and the
Merkle root. Claims publication is **logically separate** from
ConsoleSnapshotV2 pool-discovery publication:

| | ConsoleSnapshotV2 (existing) | Claims artifact (this doc) |
| --- | --- | --- |
| Stable ref | `console-snapshot-prod` | `claims-artifact-prod` |
| Pointer schema | `graveyield.console-snapshot-stable-pointer.v1` | `graveyield.claims-artifact-stable-pointer.v1` |
| Versioned tags | `console-snapshot-prod-<stamp>-<commit12>` | `claims-artifact-prod-<stamp>-<commit12>` |
| Assets | snapshot + provenance + checksum | artifact + manifest + checksum + revalidation evidence (D5) |
| Accepts | schema-v2 discovery snapshots | D3 claims-grade artifacts ONLY |

No pointer, ref, asset, or tag of the discovery pipeline is read,
written, or interpreted by the claims lifecycle.

## Producer contract (accepted input)

Only a D3-produced claims-grade artifact is accepted. The gate is
`verifyClaimsArtifactBytes` (`claimsArtifact.ts`) — an independent
transcription of snapshotter `artifact.rs::verify_integrity`:

* `format_version` exactly `2` (a genuine v1 document fails: the v2
  fields are required; a v1-labeled v2-shaped document fails the
  explicit version gate);
* identity binding (pool / AMM / LP mint may be pinned by the caller);
* full Merkle re-derivation (root, leaf count, depth, every leaf and
  proof) through the vendored SDK tree;
* the closing reconciliation identity and the exclusion / locked-LP
  ledgers;
* claims-grade provenance REQUIRED: lock evidence (source `rpc`, UNCX
  Raydium AMM V4 locker program, supported commitment,
  anchor_slot = snapshot_slot, records/totals agreement) and — with
  explicit sinks — governed sink-ledger provenance (schema version,
  identity, input digest);
* exact-u64 parsing (bigint; imprecise floats are refused, never
  rounded).

## The draft-first publication sequence

`runClaimsPublicationSequence` (`claimsPublication.ts`) codifies the
workflow's step order over an injectable `ClaimsReleaseStore` (each
interface method documents its exact GitHub REST mirror):

1. **validate-artifact** — full claims-grade verification over the exact bytes.
2. **revalidate-independent** (D5) — INDEPENDENT second-RPC revalidation of the exact bytes (see its own section below); fail-closed, runs BEFORE any publication side effect.
3. **compute-digest** — SHA-256 + byte length over the exact bytes.
4. **create-draft-release** — `POST /releases {draft:true, make_latest:"false"}`; the versioned tag `claims-artifact-prod-<stamp>-<commit12>` must not exist (duplicate ⇒ abort; an immutable identity is never overwritten).
5. **upload-draft-assets** — artifact + manifest + checksum + revalidation evidence uploaded into the DRAFT.
6. **verify-draft-readback** — fetch the assets BACK from the draft; verify digest + byte length + checksum sidecar + FULL claims-grade re-verification + revalidation-evidence byte equality.
7. **publish-immutable-release** — `PATCH /releases/{id} {draft:false, make_latest:"false"}`. From here the versioned identity is immutable by publisher convention: assets are never re-uploaded, never mutated.
8. **verify-versioned-release** (I-05) — the FULL pointer-identity verification (digests, lengths, checksum, claims-grade re-verification, artifact identity) over the PUBLISHED versioned release, BEFORE any stable-ref write. Every content failure is caught while the stable pointer is still untouched, so destructive rollback is needed ONLY for failures of the ref move itself or of the post-move read — the architecture deliberately minimizes the scenarios that require destructive rollback.
9. **activate-stable-reference** — the pointer JSON (digests, byte lengths, schema version, pool, mint, snapshot slot, root, producer identity, previous pointer) is written into a NEW annotated tag object (`POST /git/tags`), and `refs/tags/claims-artifact-prod` moves with ONE ownership-checked ref update. This is the only stable-pointer operation in the whole sequence. Honest note (I-05): the GitHub refs API has no conditional write — the update is verify-then-write with a POST-WRITE READ-BACK, never a true compare-and-swap; the workflow `concurrency` group serializes publication runs, and an external writer that wins the race is reported (TERMINAL UNVERIFIED), never silently accepted.
10. **verify-stable-reference** — re-read the ref, parse the pointer, fetch the assets from the POINTER's versioned release, verify digests/lengths/checksum and the artifact identity (root/pool/mint/slot) against the pointer.

Failure semantics:

* Any failure **before step 9** deletes ONLY this run's un-published
  draft (a failed cleanup is surfaced loudly) — the previous
  last-known-good pointer is untouched and keeps serving. Since step 7
  was added (I-05), every CONTENT failure lands here, not in the
  rollback path.
* Any failure **at or after step 9** is rolled back by
  `rollbackClaimsStableReference`: the previous pointer's tag object is
  re-created and the ref moved back (or the first-publication ref is
  deleted), and the restoration is verified by read-back. An
  unverifiable restoration is reported as `unverified` — never silent.
  Every outcome is OBSERVABLE AND AUDITABLE: the sequence throws a
  `ClaimsRollbackOutcomeError` carrying `rollbackOutcome`
  (`restored` | `first-publication-removed` |
  `foreign-reference-untouched` | `unverified`) and `rollbackAudit` —
  the ordered ref observations (ownership-gate reads, refusals,
  ownership-verified writes, read-backs) that produced the outcome.

## Immutable identity and digest semantics

* Every publication is a unique versioned tag; the tag is the immutable
  identity. A duplicate tag aborts the run; existing identities and
  their assets are never overwritten or mutated (test-proven).
* The pointer carries SHA-256 + byte length for every asset. A consumer
  must fetch the exact bytes from the POINTER's versioned release and
  verify digest + length before trusting anything else.
* The artifact digest is over the exact published bytes — the same bytes
  the D3 producer wrote and the console consumes.

## Environment configuration (operator)

The production workflow (`publish-claims-artifact.yml`) requires:

* `GITHUB_TOKEN` (workflow scope: `contents: read and write`) for the
  publication writes in THIS repository (releases, tags, refs).
* `GY_CLAIMS_PRODUCER_TOKEN` (repository secret) — I-06 cross-repo
  auth: a fine-grained token scoped to **actions:read on
  `GraveYield/graveyield-protocol`, nothing more**. The automatic
  `GITHUB_TOKEN` of grave-indexer CANNOT read another repository's
  Actions runs or artifacts, so the handoff authenticates with this
  dedicated secret (`GY_CLAIMS_PRODUCER_GITHUB_TOKEN` for the CLI). The
  two tokens are never swapped: publication writes use `GITHUB_TOKEN`,
  producer-run reads use `GY_CLAIMS_PRODUCER_TOKEN`.

No artifact metadata, log line, pointer field, or test fixture may ever
carry a credential. The pointer schema is pinned to a fixed key set
(strict parser; unknown fields refuse).

## Local fixture procedure (no production dispatch)

```sh
pnpm install --frozen-lockfile
pnpm run build:sdk
pnpm exec tsc -p tsconfig.typecheck.json --noEmit
pnpm run test:offline        # includes test/claimsPublication.test.ts
```

The tests run the full sequence against `InMemoryClaimsReleaseStore`
(GitHub semantics mirrored: drafts, immutable tag objects, one stable
ref, HTTP-422 duplicate tags, 404 misses). They never touch the network
and never create real releases — production publication is dispatched
only by the owner-triggered workflow.

## Operator response guide

| Situation | Meaning | Action |
| --- | --- | --- |
| `claims-artifact-prod` ref missing | no claims artifact ever published | publish the first artifact (first-publication path) |
| Publication aborted: duplicate tag | this stamp+commit already published | do NOT retry under the same identity; investigate, then publish with a new stamp |
| Publication aborted: claims-grade verification | the staged artifact is not a valid D3 artifact | re-run D3; never publish a hand-edited artifact |
| Draft cleanup failure surfaced | the failed run's draft still exists | delete the draft release manually; the stable pointer is unaffected |
| Post-activation failure reported `unverified` | rollback could not verify restoration | treat the stable pointer as suspect; verify manually against the previous versioned release, then re-run |
| Consumer digest mismatch | pointer and bytes disagree (cache/tamper) | re-fetch from the pointer's versioned tag; if persistent, treat as an integrity incident |

## D3→D4 artifact handoff (I-06)

A dispatch starts a FRESH runner: a bare `artifact_path` string cannot
transfer the Rust-produced artifact to the publication runner, and a
local path is never proof of producer origin. The publication workflow
therefore retrieves the artifact from an explicit, validated PRODUCER
RUN.

### Actual producer (verified, not invented)

* The claims artifact is sealed by the Rust `grave-snapshotter-cli`
  (`snapshotter/src/bin/grave-snapshotter-cli.rs` in
  `GraveYield/graveyield-protocol`), which writes the deterministic
  artifact JSON to an `--out` path. Required inputs: `--url` (RPC),
  `--pool`, `--amm`, `--lp-mint`, `--out`, `--commitment
  <confirmed|finalized>` (required, never defaulted), `--lock-evidence
  rpc` (REQUIRED — real UNCX Raydium AMM V4 locker evidence via
  `getProgramAccounts`; an empty lock list is never substituted), and
  `--sink-ledger <file>` (a governed `gy.sink-ledger.v1` ledger;
  malformed/unsupported/mismatched input aborts the run).
* The manifest and checksum are DERIVED by the publication sequence from
  the artifact bytes — the only producer-side deliverable is the single
  `claims-artifact.json`.
* **Producer workflow (companion change):** the producer side is the
  `claims-snapshot.yml` workflow (workflow `name:`
  `grave-snapshotter-cli`) in `GraveYield/graveyield-protocol`. It is a
  `workflow_dispatch`-only, read-only validation producer: it checks out
  the exact dispatch commit, builds the pinned Rust toolchain (1.91.1,
  per `rust-toolchain.toml`, `--locked`), requires pool/AMM/LP-mint +
  commitment + a governed sink ledger as dispatch inputs, requires the
  `SNAPSHOTTER_RPC_URL` secret (fails closed when unset — the RPC URL is
  credential-bearing and never logged), runs the real
  `grave-snapshotter-cli`, and uploads TWO Actions run artifacts:
  `claims-artifact.json` (the exact sealed artifact — the name the
  indexer handoff retrieves) and `claims-artifact-provenance` (sha256,
  byte length, toolchain, producer commit SHA, run id, sink-ledger input
  digest). It NEVER creates a release, NEVER moves a ref, NEVER signs or
  submits a transaction, and its artifact is NEVER a production claims
  release.
* **Demonstration status (honest):** the producer workflow is
  implemented and validated structurally (parsed + safety-pinned by
  tests), and its fail-closed behavior was demonstrated against a real
  controlled dispatch WITHOUT the RPC secret (the run aborts at the
  secret gate before any RPC call). The POSITIVE path — a real run
  against governed sink-ledger input + RPC-backed locker evidence,
  followed by a genuine cross-repository artifact retrieval by the
  indexer — has NOT been demonstrated yet (it requires the
  `SNAPSHOTTER_RPC_URL` secret and real governed pool inputs, which are
  outside this change's authority). Until that demonstration exists,
  the producer workflow must be treated as prepared, not operational.

### Trusted producer identity (P125-01)

The indexer consumer does NOT accept an artifact merely because it came
from a successful Actions run carrying the expected workflow display
name. Before any artifact is downloaded — before ANY network write — the
handoff verifier (`src/claimsProducerHandoff.ts`) independently
establishes, from GitHub-AUTHORITATIVE API responses only:

* **Trusted repository.** `TRUSTED_CLAIMS_PRODUCER_REPO`
  (`GraveYield/graveyield-protocol`) is pinned in consumer code. A
  caller-supplied repo that disagrees is rejected before any network
  call; the run's `repository.full_name` and `head_repository.full_name`
  (the fork/source context) must BOTH equal the trusted repository.
  Missing identity fields fail closed.
* **Trusted branch.** `TRUSTED_CLAIMS_PRODUCER_BRANCH` (`main`) is pinned
  in consumer code. The run's GitHub-authoritative `head_branch` must
  equal it; a missing `head_branch` is rejected fail-closed. There is no
  caller-supplied branch argument at all.
* **Workflow identity — numeric id + strictly-parsed path, never a
  display name.** The run's immutable numeric `workflow_id` resolves the
  workflow REGISTRY record
  (`GET /repos/{repo}/actions/workflows/{workflow_id}`) — the
  `.github/workflows/...` path is NEVER used as the REST endpoint
  parameter. The registry record must be `active`, its `id` must equal
  the run's `workflow_id`, its `path` must equal the pinned
  `TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH`
  (`.github/workflows/claims-snapshot.yml`), and its GitHub-authoritative
  `name` must equal the pinned producer workflow name. The RUN's own
  `path` field is parsed STRICTLY as the real API form `<file>@<ref>`
  (e.g. `.github/workflows/claims-snapshot.yml@refs/heads/main`): the
  file part must equal the pinned path and the ref part must be exactly
  `refs/heads/main` (or its exact `main` shorthand). A no-suffix
  fixture-shaped path, another workflow file, or any other ref fails
  closed — no substring or prefix matching anywhere. Two workflows can
  share a display name; they cannot share the numeric workflow id or the
  registry path.
* **Provenance binding.** The run must be `completed` with conclusion
  `success`, and its `head_sha` must exactly equal the publication's
  requested source commit.
* **Artifact-to-run binding.** The artifact is retrieved ONLY from the
  requested run's artifact listing (run-scoped API URL), the name must
  match exactly, exactly one match may exist, it must not be expired and
  must be within the configured size limit, AND the record's
  GitHub-authoritative `workflow_run` binding must name the same run and
  the same head commit (its branch and workflow id must also agree where
  the API exposes them). Missing run-binding metadata is rejected
  fail-closed. The artifact's REPOSITORY identity is established
  transitively: the listing is fetched from the run-scoped endpoint of
  the validated run in the validated repository, so the artifact cannot
  come from anywhere else.
* **Bytes.** The downloaded zip must match the API-recorded byte length,
  pass ZIP central-directory + CRC32 integrity, and the extracted
  `claims-artifact.json` must pass the full claims-grade verification
  (schema, provenance digests, Merkle integrity, pool/AMM/mint identity
  expectations). Oversized artifacts are refused BEFORE any download;
  the streamed download retains an independent size cap.
* **Evidence.** On success the handoff returns structured
  `trustedProducer` evidence: the validated producer repository, branch,
  workflow path + ref, immutable workflow id, run id, source SHA —
  plus the artifact id/name, its actual zip byte length, and the
  sha256 digest of the verified bytes.

#### Evidence persistence through publication (P125-01)

The verified evidence does NOT stop at the handoff boundary. The
publication path propagates and persists it end to end:

* `publishVerifiedProducerArtifact()` passes the TYPED handoff result —
  the verified bytes AND the `trustedProducer` evidence — into the
  publication callback. Passing only raw bytes (which silently discarded
  the evidence) is a compile-time error now.
* The publication CLI derives the evidence for the publication input
  EXCLUSIVELY via `claimsTrustedProducerEvidenceFromHandoff(handoff)` —
  never from CLI arguments, environment variables, or any other
  caller-supplied source.
* `runClaimsPublicationSequence()` validates the evidence fail-closed
  BEFORE any publication side effect (the first write is draft
  creation): structure, the consumer's trust pins (repository, branch,
  workflow path + name — a caller/env-declared override cannot
  substitute a different identity), the binding to the request's exact
  `sourceCommit`, and the binding to the exact artifact bytes (digest +
  byte length). Missing, malformed, self-inconsistent, or
  pin-disagreeing evidence prevents publication with ZERO side effects.
* The validated evidence is persisted VERBATIM as the `trustedProducer`
  field of the immutable publication manifest
  (`claims-artifact-manifest.json` asset on the versioned release) and
  echoed in the sequence result and CLI output. The stable pointer
  therefore references a publication whose manifest carries the verified
  producer provenance; the pointer schema itself is unchanged.
* **Provenance trust boundary (P125-01 R1):** the publication input
  carries the ORIGINAL verified handoff result (`verifiedHandoff`)
  alongside the evidence record, and
  `validateClaimsTrustedProducerEvidence()` binds EVERY persisted
  provenance field field-for-field to
  `claimsTrustedProducerEvidenceFromHandoff(verifiedHandoff)` —
  including `workflowRef`, `workflowId`, `runId`, `artifactId`,
  `artifactName`, and `artifactZipByteLength`, which the trust pins and
  the artifact binding do not individually cover. An evidence record
  with an unexpected (extra) field is rejected, never silently dropped.
  The immutable manifest persists the handoff-DERIVED record itself, so
  a syntactically valid, pin-passing caller-supplied replacement can
  never reach the persisted provenance. All of this is validated before
  any publication side effect.

Caller-supplied values (`--producer-repo`, `--producer-workflow`,
`producer_identity`) are DECLARATIONS, not trust inputs: each must equal
the consumer's pinned constants or the handoff refuses before any
network call.

#### Verifier-issued authenticity and the trusted verification boundary (P125-01 R1-02)

The publication path accepts ONLY the exact, SEALED handoff result issued
by the verifier:

* The verifier deep-freezes its result (top-level scalars + the nested
  `trustedProducer` record) and registers the exact object in a
  module-private registry. No registration API, brand value, or copyable
  marker is exported — a hand-constructed, spread-cloned,
  `structuredClone`d, or serialized/deserialized lookalike is a different
  object and is refused, with zero publication side effects, before any
  write.
* `publishVerifiedProducerArtifact()` and `runClaimsPublicationSequence()`
  re-assert authenticity (registry membership + intact freeze + the
  exposed bytes still hashing to the verification-time digest) before the
  publish callback and before every later step; the sequence additionally
  publishes from an OWNED defensive byte snapshot.

The authenticity registry marks verifier-ISSUED objects, so the evidence
a verifier accepts is part of the security property. The production
verifier therefore has a TRUSTED VERIFICATION BOUNDARY (R1-02 closure):

* `fetchVerifiedClaimsArtifact()` and `publishVerifiedProducerArtifact()`
  accept NO transport option. They are hard-wired to the real
  GitHub-backed fetch captured once at module load
  (`REAL_GITHUB_FETCH`), so a verifier-issued handoff can only be minted
  against REAL GitHub API responses. A `fetchImpl` property anywhere in
  the options object — including one injected through a type escape — is
  refused before any check, network call, registration, or
  publish-callback invocation. A later monkey-patch of `globalThis.fetch`
  cannot redirect them.

#### Test verification vs. production authenticity (P125-01 R1-03)

The R1-02 closure kept the offline seam INSIDE the production module, so
its results were registered in the SAME module-private production
authenticity registry the publication gate consults — fabricated but
internally consistent test data could therefore obtain production-grade
authentication. R1-03 closes that channel structurally AND at runtime:

* The production module exports NO test-harness function. The seam exports
  (`…ViaTestHarness`) were removed; the production source tree contains no
  reference to the harness capability at all (regression-tested by
  scanning `src/` with comments stripped).
* The offline harness lives in `test/claimsHandoffTestHarness.ts`, outside
  the production build (the build compiles `src/**/*` with `rootDir: src`,
  so production code cannot import it) and outside every production entry
  point. It drives `verifyClaimsArtifactAgainstControlledTransport()` —
  the verification engine's NON-AUTHENTICATING form.
* Registration into the production authenticity registry is the production
  route's EXCLUSIVE act: it happens only inside the REAL_GITHUB_FETCH-bound
  verifier and composition. A harness-minted handoff is therefore refused
  by `assertVerifierIssuedClaimsHandoff()` and by
  `runClaimsPublicationSequence()` — with ZERO publication side effects —
  no matter how internally consistent its evidence is. This is ENFORCED,
  not conventional: there is no export, flag, or marker that can register
  a handoff outside the production route, and the boundary is adversarially
  regression-tested (test/claimsHandoffTrustedBoundary.test.ts, "R1-03"
  batteries).
* Offline tests that need a PRODUCTION-ISSUED (registry-registered) handoff
  (positive-path publication coverage) install the controlled mock as the
  test process's GitHub transport via `test/installOfflineGithubFetch.ts`
  (imported FIRST, before the production module is evaluated) and mint
  through the REAL production verifier — every production check stays
  enforced; the per-test mock simply plays GitHub in that process. Each
  test file runs in its own process (`node --test`), so files that do not
  install the dispatcher (the adversarial battery) keep the runtime's real
  fetch as the captured trust anchor.

#### Pinned producer identity at the publication boundary (P125-01 R1-04)

`runClaimsPublicationSequence()` persists the caller-supplied
`input.producer` record VERBATIM into the immutable manifest and the
stable pointer. The CLI validated `--producer-identity` against the pin,
but the exported sequence itself did not — a caller could submit a
genuine verifier-issued handoff while naming a DIFFERENT producer in the
publication input, creating contradictory producer provenance in the
published pointer and manifest. R1-04 closes this inside the sequence
itself: immediately after the verifier-issued-handoff authenticity gate —
BEFORE any store interaction (including read-only lookups) and long
before the first publication write — the sequence refuses, with ZERO side
effects:

* a producer record whose `identity` does not exactly equal the pinned
  `PINNED_CLAIMS_PRODUCER_IDENTITY` (`grave-snapshotter-cli`, the SAME
  code constant the handoff verifier and the CLI enforce — no caller
  input, environment variable, or configuration can point the check at a
  different identity);
* a non-object producer record (including `null`, arrays, and scalars);
* a producer record with an empty `version` (malformed metadata is
  refused at the boundary instead of failing later, after a draft was
  created).

The check is ENFORCED, not conventional: it is unconditional code inside
the publication sequence, and adversarially regression-tested
(test/claimsPublication.test.ts, "P125-01 (R1-04)" battery — mismatched,
malformed, and non-object producer records each leave ZERO store
interactions, and the pinned identity still permits the full valid
publication path with the pin persisted in pointer and manifest). The
CLI's pinned-identity validation is retained as defense in depth.

#### Owned, immutable producer metadata — the TOCTOU closure (P125-01 R1-05)

The R1-04 gate validated ONE property read of the caller-supplied
`input.producer` but the manifest and the stable pointer were still
built from the ORIGINAL caller-controlled object — every later read
(including `JSON.stringify` of the manifest and pointer) re-invoked
caller-controlled behavior. An accessor-backed `identity` could pass the
validation read and serialize a different, never-validated identity; an
accessor-backed `version` could mutate `identity` in between — a
time-of-check/time-of-use gap. R1-05 closes it: the sequence now derives
an OWNED, FROZEN record from the validated metadata
(`ownPinnedProducerMetadata()` in `src/claimsPublication.ts`) and uses
that exact record for the manifest, the stable pointer, and every later
serialization — the caller's object is NEVER read again.

The input boundary (validated BEFORE any store interaction, so invalid
metadata still costs ZERO side effects):

1. Plain object only (no arrays, primitives, or null).
2. Prototype exactly `Object.prototype` — class instances,
   `Object.create`-derived records, and other exotic prototypes are
   refused outright (they may carry inherited accessors).
3. EXACT own-key set via `Reflect.ownKeys` — including non-enumerable
   properties and symbols; anything beyond `identity` + `version` is
   refused.
4. ACCESSOR REJECTION WITHOUT INVOCATION — properties are inspected
   through `Object.getOwnPropertyDescriptor`; any getter/setter is
   refused before it can run, and incomplete or non-enumerable
   descriptors are refused too.
5. SINGLE-READ CAPTURE — the captured value is `descriptor.value`: the
   value validated IS the value persisted. For a genuine object that is
   the stored property value; for a hostile Proxy whose `get` trap lies
   about its own descriptor, the descriptor's value is still the ONLY
   value captured, validated, and persisted — validation and use are the
   same read, so there is no second read to race. HONEST LIMIT: a Proxy
   can fabricate its descriptors and ordinary reflection cannot reliably
   identify one — the boundary does NOT claim proxy detection; it
   guarantees that the value validated is the exact value persisted
   (single-read capture semantics), plus the engine's own proxy
   invariants as an additional constraint on what a descriptor trap can
   report.
6. Value validation — identity must equal the pinned
   `PINNED_CLAIMS_PRODUCER_IDENTITY`; version must satisfy the existing
   non-empty-string contract (no new versioning policy).
7. OWNERSHIP — the returned record is newly allocated from primitive
   strings and frozen. Runtime immutability comes from OWNERSHIP (no
   alias to the caller's object is retained) plus `Object.freeze` — never
   from a TypeScript type, a `readonly` annotation, a shallow copy, or a
   caller-provided frozen object.

Adversarially regression-tested (test/claimsPublication.test.ts,
"P125-01 (R1-05)" battery): accessor-backed `identity` and `version`
(including the version-getter-mutates-identity attack) are rejected
without ever invoking the accessor; inherited, class-based, extra-keyed,
symbol-keyed, non-enumerable, and non-string records are refused with
zero store interactions; a lying Proxy `get` trap cannot persist a
never-validated identity; fabricated complete descriptors are validated
as captured values (a foreign value is pinned-rejected) and incomplete
descriptors are refused; mid-sequence and post-validation mutations of
the caller object cannot change the persisted provenance; a
caller-provided frozen object is accepted as input without being relied
upon; and a valid ordinary record still completes the full sequence with
manifest and pointer carrying the SAME owned record.

#### What code enforces vs. what GitHub repository controls must enforce

Code-enforced (this repository): repository, branch, workflow path +
immutable workflow id, run/completion state, head-SHA provenance,
artifact name/uniqueness/expiry/size/run-binding, byte length, ZIP/CRC
integrity, and the claims-grade content verification above.

Owner-configured GitHub controls (NOT enforceable from code — they
require branch protection / rulesets on `GraveYield/graveyield-protocol`):

* `main` branch protection / ruleset requiring pull-request review for
  workflow-file changes (`.github/workflows/claims-snapshot.yml`) —
  this is the control that protects the workflow DEFINITION itself.
* Restriction of `workflow_dispatch` on `main` to authorized actors.
* Actions permissions on the producer repository (no arbitrary forks
  running untrusted workflows with the trusted identity).

**Honest trust-boundary note:** binding a run's `head_sha` does NOT by
itself prove that the workflow file at that commit was unchanged or
trusted — a commit that tampered with the workflow file would still
carry its own SHA. The identity chain establishes (a) the run executed
the workflow definition at path `.github/workflows/claims-snapshot.yml`
(immutable id + strictly-parsed path/ref), (b) on the trusted branch,
(c) in the trusted repository, and (d) for the exact requested commit;
the integrity of the workflow FILE CONTENT at that commit is guaranteed
by the repository's branch-protection and review controls listed above,
not by this code. When GitHub's API response does not expose sufficient
identity evidence (missing branch, missing workflow id/path, missing
artifact run-binding, inactive workflow), the handoff FAILS CLOSED —
trust is never inferred from a display name or from absence.

### Operator procedure

1. Run the producer workflow (`grave-snapshotter-cli`) in
   `GraveYield/graveyield-protocol` from the intended commit with the
   governed inputs: `pool`, `amm`, `lp_mint` (base58 pubkeys),
   `commitment` (`confirmed`/`finalized`), and `sink_ledger` (the full
   `gy.sink-ledger.v1` document — a run with an empty or malformed
   ledger fails closed). Note its numeric run ID from the run URL
   (`.../actions/runs/<id>`) and its head commit (the dispatch ref).
2. Dispatch `publish-claims-artifact` in `grave-indexer` with:
   `producer_run_id` (that run ID), `source_commit` (the 40-hex commit —
   it must equal the producer run's head commit), `producer_identity`
   (must be the pinned `grave-snapshotter-cli`), `producer_version`, and
   `expected_pool` (the pool identity the artifact must carry).
3. The workflow's pre-flight resolves the run and its numeric workflow
   registry record (READ-ONLY, GET-only), and rejects: a nonexistent or
   inactive trusted workflow, a run executed from another repository,
   branch (non-`main`), fork, or workflow definition (immutable workflow
   id + strictly-parsed `<file>@<ref>` path — not the display name),
   nonexistent run ID, unfinished or failed runs, head-commit mismatch,
   missing/expired/ambiguous/oversized artifacts, artifact run-binding
   mismatch, zip byte-length mismatch, CRC32 corruption, invalid
   schema/provenance, and pool/producer identity mismatch — all BEFORE
   any release, tag, asset, or reference is touched. See "Trusted
   producer identity (P125-01)" above.
4. The trusted producer repository, branch, workflow path, and workflow
   name are PINNED IN THE CONSUMER (the `TRUSTED_CLAIMS_PRODUCER_*`
   constants in `src/claimsProducerHandoff.ts`) — the workflow env vars
   (`GY_CLAIMS_PRODUCER_REPO`, `GY_CLAIMS_PRODUCER_WORKFLOW`,
   `GY_CLAIMS_ARTIFACT_NAME`) and CLI flags are declarations that must
   match the pins, never trust inputs. The pinned values are lock-step
   with the companion workflow's `name:` and enforced by
   `test/claimsReview.test.ts` and `test/claimsProducerHandoff.test.ts`.
5. Failures are reported in the step log and the job fails; no partial
   publication state can exist (the handoff performs zero writes).

### Rollback safety against foreign stable-reference updates (I-05)

The stable-reference rollback is OWNERSHIP-CONDITIONAL and
POST-WRITE-VERIFIED:

* An ALREADY-ABSENT ref is verified by re-read and treated as absent —
  no DELETE request is issued (the GitHub refs API answers 404 for an
  absent ref; the real adapter and the in-memory store share exactly
  these semantics).
* A ref may be deleted or restored ONLY while it still names THIS failed
  attempt's activated tag object (or, for first publication, is absent).
* A ref that changed hands (concurrent publisher or external writer) is
  NEVER overwritten or deleted — the run reports TERMINAL UNVERIFIED.
* Uncertain ownership (e.g. the ref vanishes while a previous pointer is
  known) and failed read-backs are reported TERMINAL UNVERIFIED with zero
  destructive calls.
* Ref moves and deletes verify the live sha against the caller's
  expectation before writing, and BOTH are verified AGAIN immediately
  after the write (post-write read-back): a foreign write that lands
  between the write and the read-back is DETECTED and reported, never
  silently accepted. An absent ref is created with `POST /git/refs`,
  which the real API refuses with HTTP 422 when the ref came into
  existence concurrently — a natural insert-if-absent guard.
* Honest residual boundary (recorded, not hidden): the GitHub REST API
  has NO conditional write or conditional DELETE for refs. This is
  verify-then-write, NOT atomic compare-and-swap. A foreign write that
  lands in the probe→write window (between the ownership check and the
  PATCH/DELETE) is overwritten — no REST call can prevent this. The
  detection window (write→read-back) is the adapter's guarantee, not the
  write window. Operational mitigations: the workflow `concurrency`
  group serializes this repo's publication runs, and a GitHub TAG
  PROTECTION RULE on `refs/tags/claims-artifact-prod` is the real
  defense against external writers — configure it before the first
  production publication. These regression bounds are pinned by
  adapter-level tests (`test/claimsRollbackGitHubAdapter.test.ts`) that
  reproduce each interleaving deterministically against a mock of the
  documented REST semantics — including the test that PROVES the
  probe→PATCH clobber cannot be prevented.
* Every rollback outcome carries a structured audit trail
  (`ClaimsRollbackOutcomeError.rollbackOutcome` + `rollbackAudit`) —
  observable, machine-readable, and safe to log (never a secret).

## D5 — independent snapshot revalidation (operational gate)

Status: **implemented** (`src/claimsRevalidation.ts`,
`src/claimsRevalidationCli.ts`, gate wired into
`runClaimsPublicationSequence`, evidence asset
`claims-artifact-revalidation.json`).

The D4 publication pipeline verifies an artifact's STRUCTURE, provenance,
and internal consistency — but every ON-CHAIN quantity (holder enumeration,
supply, locker evidence) was taken on faith from the producer. D5 closes
that gap: before a publication side effect can occur, the exact artifact
bytes are revalidated against a SECOND, INDEPENDENTLY OPERATED RPC
endpoint. `M1_EXECUTION_SPEC.md` Stage 8 makes this a pre-salvage gate;
owner decision P2 (`GY-M1-OWNER-DECISIONS-001.md` §7) defines it.

### What the verifier independently re-derives

* the COMPLETE LP-holder set (`getProgramAccounts` over the classic SPL
  token program, exact size + mint `memcmp` — the producer's wire contract)
  with per-owner aggregation;
* total LP supply twice (initial anchor + post-enumeration re-read, WD-02
  consistent-state protocol: every read after the anchor carries
  `minContextSlot`; served context slots below the anchor, supply drift, or
  a missing context slot fail closed);
* an ANCHOR-FRESHNESS gate: the independent anchor slot must be at least as
  recent as the artifact's `snapshot_slot` (`anchor >= snapshot_slot`) — a
  second RPC that is behind the snapshot state can never produce a PASS,
  no matter how the balances and supply compare (machine-readable failure
  `anchor-behind-snapshot`; both values are recorded in the evidence);
* the Solana JSON-RPC wire contract is enforced on every request: the
  commitment is sent as the STRING config value (`confirmed`/`finalized`,
  explicitly validated before use), and every `getProgramAccounts` request
  carries `withContext: true` — a plain-array response (the standard shape
  when context is not requested) is rejected fail-closed, as is any
  missing, malformed, or non-integer context slot;
* UNCX `TokenLock` evidence (146-byte layout, discriminator, PDA
  re-derivation, `(amm_id, lp_mint)` binding) with custody resolution and
  beneficial-owner attribution reproduced exactly (`builder.rs` steps 4b–8);
* the leaf set (zero-balance exclusions, governed sink exclusions, custody
  removal, attribution merge), compared holder-for-holder and
  balance-for-balance against the artifact entries;
* the governed sink ledger: REQUIRED bytes whenever the artifact contains
  governed sink exclusions (`sink-ledger-required` failure otherwise —
  provenance metadata alone is never sufficient). The EXACT ledger bytes
  the producer ran with are transported across the handoff itself: the
  producer workflow uploads them as a `sink-ledger.json` run artifact of
  the SAME producer run, the handoff retrieves them with the full
  artifact-identity discipline (run binding, expiry, size caps, CRC) and
  authenticates them by SHA-256 digest match against the artifact's
  provenance `input_sha256` (a mismatch fails closed at the handoff), and
  the publication CLI supplies exactly those bytes to the gate — there is
  NO CLI flag and NO environment variable for the ledger, so the
  production publication path cannot omit or substitute it. Full
  schema/identity validation, pool/AMM/mint binding, owner/token-account/
  balance reconciliation, and approval/reviewer-evidence checks are
  re-validated against the independent enumeration;
* the Merkle tree from a DELIBERATELY SEPARATE implementation (leaf =
  `SHA256(pubkey32 ‖ u64le)`, sorted-pair parents, odd-node promotion):
  root, every leaf, and every proof are re-derived and compared; proofs are
  re-folded against the independently derived root. The implementation is
  cross-checked bit-for-bit against the byte-locked SDK tree in tests so it
  cannot drift from the convention it audits.

The evidence record (`graveyield.claims-revalidation.v1`) binds the result
to the exact artifact SHA-256, byte length, pool identity, snapshot slot,
and derived root, records the endpoint KIND (never the URL), the anchor and
served slots, both supply reads, the enumeration totals, the lock totals,
and the check list. It is persisted as the release asset
`claims-artifact-revalidation.json`, uploaded in the same draft, verified
byte-for-byte at read-back, and its `artifact_sha256` equals the stable
pointer's `artifact.sha256` — an independent reviewer can reproduce the
check from the release alone.

### Independence and fail-closed requirements

* The endpoint (`GY_REVALIDATION_RPC_URL`, fail-closed when absent — there
  is no skip path) MUST be genuinely independent of the producer's
  `SNAPSHOTTER_RPC_URL`: a second request to the same endpoint or the same
  underlying provider is NOT independent evidence. Endpoint-independence is
  an operational control of whoever configures the secret; the verifier
  records only the safe endpoint kind and never logs the URL.
* The publication sequence invokes the gate with its OWNED byte snapshot
  and then validates the evidence field-for-field against those bytes
  (`validateRevalidationEvidenceBinding`) — a gate that verified a
  different artifact can never PASS (`evidence-binding` failure). The gate
  runs before the first write: any rejection (incomplete enumeration, RPC
  disagreement, stale state, supply/holder/balance mismatch, unapproved or
  unreconciled exclusions, custody/lock disagreement, Merkle mismatch,
  digest substitution) aborts with ZERO publication side effects.
* Revalidation compares against the chain state the SECOND endpoint serves
  NOW: it must run inside the same evidence window as snapshot production
  (Stage 8), because legitimate chain movement between the two reads fails
  the comparison — that is the intended fail-closed behavior.

### Operational verification ≠ on-chain guarantee (trust boundary preserved)

D5 adds an OFF-CHAIN, operational verification layer and evidence. The
on-chain salvage path pins total LP supply and checks Merkle proofs against
the sealed registry root, but the root itself is supplied at salvage and is
NOT on-chain proven to derive from a complete enumeration
(`M1_EXECUTION_SPEC.md` §5). Nothing in D5 changes that: no entitlement is
modified, no balance reassigned, no settlement arithmetic or eligibility
threshold touched, no new producer introduced, and no published artifact
regenerated. The Salvor LP-holder leaf remains in the distribution,
unclaimed/stranded under the owner-approved P2 treatment. D5 must not be
described as an on-chain cryptographic guarantee.

## Honest limitation (recorded)

The publication sequence is codified and tested as an executable
abstraction over `ClaimsReleaseStore` — the same approach the
console-snapshot pipeline uses (`snapshotPublicationSequence.ts`). The
production GitHub Actions job (modeled line-for-line on
`publish-console-snapshot.yml`, with the claims CLI + stable ref
`claims-artifact-prod`) is the wiring step; no production workflow was
dispatched and no real release was created while developing this
change, per the workstream constraints.

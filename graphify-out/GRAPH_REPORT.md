# Graph Report - grave-indexer  (2026-12-11)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1800 nodes · 3957 edges · 82 communities (75 shown, 7 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 56 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f8d49861`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65
- Community 66
- Community 67
- Community 68
- Community 69
- Community 70
- Community 71
- Community 72
- Community 73
- Community 74
- Community 75
- Community 76
- Community 77
- Community 78
- Community 79
- Community 80
- Community 81

## God Nodes (most connected - your core abstractions)
1. `@solana/web3.js` - 51 edges
2. `@graveyield/sdk` - 39 edges
3. `runClaimsPublicationSequence()` - 37 edges
4. `InMemoryClaimsReleaseStore` - 36 edges
5. `ClaimsPublicationError` - 36 edges
6. `synth()` - 31 edges
7. `ClaimsRevalidationError` - 27 edges
8. `cmdConsoleSnapshot()` - 27 edges
9. `GitHubClaimsReleaseStore` - 26 edges
10. `cmdCollect()` - 26 edges

## Surprising Connections (you probably didn't know these)
- `impl()` --calls--> `ReleaseOpsError`  [EXTRACTED]
  test/releaseOps.test.ts → src/releaseOps.ts
- `trackedPublicationStore()` --calls--> `InMemoryClaimsReleaseStore`  [EXTRACTED]
  test/claimsHandoffImmutability.test.ts → src/claimsPublication.ts
- `TamperedServing` --inherits--> `InMemoryClaimsReleaseStore`  [EXTRACTED]
  test/claimsReview.test.ts → src/claimsPublication.ts
- `indexer()` --calls--> `ActivityIndexerLive`  [EXTRACTED]
  test/activityLive.test.ts → src/activityLive.ts
- `realIndexer()` --calls--> `ActivityIndexerLive`  [EXTRACTED]
  test/consoleSnapshotC1.test.ts → src/activityLive.ts

## Import Cycles
- None detected.

## Communities (82 total, 7 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (53): assertRevalidationEndpointIndependence(), CLAIMS_REVALIDATION_ASSET_NAME, ClaimsRevalidationError, claimsRevalidationGate(), ClaimsRevalidationRpcSource, compareBytes(), decodeBase58(), EnumeratedTokenAccount (+45 more)

### Community 1 - "Community 1"
Cohesion: 0.06
Nodes (34): DEFAULT_GITHUB_API_BASE, DEFAULT_GITHUB_ASSETS_BASE, errText(), GitHubClaimsReleaseStore, GitHubStoreError, GitHubStoreOptions, MAX_API_JSON_BYTES, MAX_ASSET_BYTES (+26 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (47): assertBase58Pubkey(), assertExactU64(), buildConsoleSnapshot(), buildSnapshotPool(), CONSOLE_SNAPSHOT_KEYS, ConsoleSnapshotFailure, deriveCriteria(), fail() (+39 more)

### Community 3 - "Community 3"
Cohesion: 0.08
Nodes (40): cli, here, result, ALLOWED_RPC_METHODS, assertLoopbackMockUrl(), classifyRaydiumV4Swap(), computeExactDeclineBps(), createReadOnlyRpcClient() (+32 more)

### Community 4 - "Community 4"
Cohesion: 0.07
Nodes (32): DEFAULT_DISCOVERY_STALENESS_SLOTS, DEFAULT_EVIDENCE_FRESHNESS_SLOTS, DEVNET_VAULT_PROGRAM_ID, intEnv(), loadPipelineConfig(), NS3_ACTIVITY_ORACLE, NS3_GOVERNANCE_AUTHORITY, NS3_LAUNCH_PRICE_ORACLE (+24 more)

### Community 5 - "Community 5"
Cohesion: 0.05
Nodes (42): concurrency, cancel-in-progress, group, CHECKOUT_SHA, GH_TOKEN, NEW_TAG_OBJECT_SHA, POINTER_JSON, PRIOR_COMMIT (+34 more)

### Community 6 - "Community 6"
Cohesion: 0.08
Nodes (26): ClaimsProducerHandoffResult, CLAIMS_POINTER_KEYS, CLAIMS_POINTER_SCHEMA, CLAIMS_PUBLICATION_STEPS, CLAIMS_VERSIONED_TAG_PATTERN, ClaimsPointerAssetDigest, ClaimsPublicationInput, ClaimsPublicationStep (+18 more)

### Community 7 - "Community 7"
Cohesion: 0.08
Nodes (33): backoffDelayMs(), claimIssuance(), classifyJsonRpcError(), DEFAULT_BASE_DELAY_MS, DEFAULT_DEADLINE_MS, DEFAULT_MAX_ATTEMPTS, DEFAULT_MAX_DELAY_MS, extractJsonRpcMethod() (+25 more)

### Community 8 - "Community 8"
Cohesion: 0.05
Nodes (40): concurrency, cancel-in-progress, group, defaults, if, runs-on, steps, run (+32 more)

### Community 9 - "Community 9"
Cohesion: 0.09
Nodes (25): @solana/web3.js, discoverRaydiumV4PoolsPaginated(), accountFingerprint(), coinWsolPoolBytes(), eligiblePoolBytes(), HealthFile, MEMECOIN, RecordedCall (+17 more)

### Community 10 - "Community 10"
Cohesion: 0.07
Nodes (24): buildClaimsPointer(), ClaimsTrustedProducerEvidence, claimsTrustedProducerEvidenceFromHandoff(), cliCompositionInput(), composeCliStyle(), AMM, ConcurrentMove, FailOnceVerify (+16 more)

### Community 11 - "Community 11"
Cohesion: 0.10
Nodes (36): ConsoleSnapshotV2, assetUrls(), assertStableAdvanceAllowed(), assertStableReferenceServesVerifiedArtifact(), assertVersionedTagAvailable(), assertVersionedTagFormat(), buildStablePointer(), COMPLETENESS_STAGES (+28 more)

### Community 12 - "Community 12"
Cohesion: 0.14
Nodes (35): AssetScope, authedHttp(), buildStablePointerForRelease(), defaultFetchAsset(), defaultHttp(), FetchAssetImpl, fetchAssetOctetStream(), fetchAssetsFromRecord() (+27 more)

### Community 13 - "Community 13"
Cohesion: 0.06
Nodes (36): concurrency, cancel-in-progress, group, env, name, runs-on, steps, DATA_DIR (+28 more)

### Community 14 - "Community 14"
Cohesion: 0.13
Nodes (28): buildEvidenceBundle(), buildEvidenceMessage(), EVIDENCE_SCHEMA_VERSION, EvidenceBundle, EvidencePoolIdentity, MalformedEvidenceError, mustBeBase58Pubkey(), mustBeHex() (+20 more)

### Community 15 - "Community 15"
Cohesion: 0.09
Nodes (27): CLAIMS_REVALIDATION_ASSET_NAME, CLAIMS_REVALIDATION_SCHEMA, JournalEntry, ReplayCheckResult, buildWorld(), addAccount(), fetchMock(), rpcError() (+19 more)

### Community 16 - "Community 16"
Cohesion: 0.12
Nodes (28): parseOracleSeedFromEnv(), parseOracleSeedFromFilePayload(), DeploymentClassification, buildCustomPrecompileIx(), decodeCustomCode(), walk(), deploymentNotReadyReason(), EvidencePathCaseReport (+20 more)

### Community 17 - "Community 17"
Cohesion: 0.11
Nodes (30): ActionsArtifact, ActionsRun, assertVerifierIssuedClaimsHandoff(), CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME, ClaimsProducerHandoffError, crc32(), CRC32_TABLE, fetchJson() (+22 more)

### Community 18 - "Community 18"
Cohesion: 0.09
Nodes (26): CLAIMS_PRODUCER_ARTIFACT_NAME, CLAIMS_MANIFEST_ASSET_NAME, COMMIT, MutatingUploadStore, PUBLICATION_WRITE_METHODS, trackedPublicationStore(), AMM, buildZip() (+18 more)

### Community 19 - "Community 19"
Cohesion: 0.06
Nodes (30): concurrency, cancel-in-progress, group, description, required, type, name, runs-on (+22 more)

### Community 20 - "Community 20"
Cohesion: 0.10
Nodes (13): ClaimsPublicationError, InMemoryClaimsReleaseStore, ownPinnedProducerMetadata(), capture(), refuse(), validateClaimsTrustedProducerEvidence(), bad(), assertZeroPublicationSideEffects() (+5 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (22): MinimalHttpResponse, A, B, binaryResponse(), bundleFor(), CapturedCall, discoveredRecord(), enrichment() (+14 more)

### Community 22 - "Community 22"
Cohesion: 0.07
Nodes (12): CleanupResult, hasTokenEnv(), ReadbackBehavior, readbackBehaviorFor(), ReadbackInfo, RetrievalResult, runCleanup(), runDownstreamRollback() (+4 more)

### Community 23 - "Community 23"
Cohesion: 0.13
Nodes (18): buildGroupedRequests(), DEFAULT_POOLS_PER_BATCH, extractPoolFacts(), fetchGroupedPoolReadOutcomes(), GroupedPoolReads, GroupedReadsRequest, READS_PER_POOL, batchEndpointKind() (+10 more)

### Community 24 - "Community 24"
Cohesion: 0.09
Nodes (16): Candidate, COIN_VAULT, CountingRpc, failedSwap, FakeRpc, FIXTURE_DIR, incompleteRpc(), PC_VAULT (+8 more)

### Community 25 - "Community 25"
Cohesion: 0.12
Nodes (21): fetchVerifiedClaimsArtifact(), TRUSTED_CLAIMS_PRODUCER_BRANCH, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH, COMMIT, mintHarnessHandoff(), PUBLICATION_WRITE_METHODS, canonicalValidArtifactBytes(), crc32() (+13 more)

### Community 26 - "Community 26"
Cohesion: 0.11
Nodes (14): bundleToInput(), runVerifierLevelCases(), unavailableVerifierCases(), verifyMutation(), verifyWithJournal(), ReplayJournal, verifyAttestationSignature(), check() (+6 more)

### Community 27 - "Community 27"
Cohesion: 0.13
Nodes (11): cmdCollect(), cmdDiscover(), writeJson(), errorName(), HealthComponentId, HealthComponentReport, HealthRegistry, HealthRegistryOptions (+3 more)

### Community 28 - "Community 28"
Cohesion: 0.08
Nodes (24): permissions, runs-on, steps, concurrency, cancel-in-progress, group, GH_TOKEN, jobs (+16 more)

### Community 29 - "Community 29"
Cohesion: 0.16
Nodes (23): PoolEnrichment, SNAPSHOT_THRESHOLD_FALLBACK, buildPublicationProvenance(), PROVENANCE_ASSET_NAME, SNAPSHOT_ASSET_NAME, snapshotSha256(), versionedTagName(), discoveredRecord() (+15 more)

### Community 30 - "Community 30"
Cohesion: 0.17
Nodes (24): steps, steps, steps, steps, steps, id, if, name (+16 more)

### Community 31 - "Community 31"
Cohesion: 0.13
Nodes (22): cmdConsoleSnapshot(), indexerGitHead(), governedConnection(), fetchGpaV2Page(), GPA_V2_MAX_PAGE_LIMIT, GPA_V2_METHOD, GpaV2Page, GpaV2RawResult (+14 more)

### Community 32 - "Community 32"
Cohesion: 0.12
Nodes (19): EVIDENCE_FRESHNESS_MAX_AGE_MS, Candidate, deriveIncomplete(), deriveVerified(), failedSwap, failedTxCandidate(), FIXTURE_DIR, gpaFetch() (+11 more)

### Community 33 - "Community 33"
Cohesion: 0.09
Nodes (22): name, runs-on, steps, concurrency, cancel-in-progress, group, jobs, build-and-test (+14 more)

### Community 34 - "Community 34"
Cohesion: 0.11
Nodes (10): DEVNET_SCANNER_PROGRAM_ID, CapturedBody, DiscoveryRpc, gpaFetch(), protocolConfigBytes(), RpcRequestBody, snapshotConfig(), stageRealBundle() (+2 more)

### Community 35 - "Community 35"
Cohesion: 0.10
Nodes (21): concurrency, cancel-in-progress, group, jobs, verify, verify-stable, name, permissions (+13 more)

### Community 36 - "Community 36"
Cohesion: 0.11
Nodes (18): ActivityEvidence, classicDiscovery(), ConsoleSnapshotMeta, DiscoveredPoolRecord, DiscoverOptions, discoverRaydiumV4Pools(), DISCOVERY_SLICE, DiscoveryRun (+10 more)

### Community 37 - "Community 37"
Cohesion: 0.11
Nodes (16): CLAIMS_CHECKSUM_ASSET_NAME, claimsVersionedTag(), AMM, buildFixture(), CorruptingStore, createSha256(), Fixture, FixtureOptions (+8 more)

### Community 38 - "Community 38"
Cohesion: 0.15
Nodes (13): StablePointerResolution, VerifiedVersionedArtifacts, CHECKSUM_ASSET_NAME, PublicationProvenance, PublicationStep, StablePointerV1, verifyStablePointerMatchesArtifacts(), PreviousStablePointer (+5 more)

### Community 39 - "Community 39"
Cohesion: 0.16
Nodes (13): bs58, @graveyield/sdk, buildM1WsolQuoteSideRpcFilter(), MemcmpFilter, mintMatchesM1WsolQuoteSideFilter(), RAYDIUM_V4_LAYOUT_SOURCE_COMMIT, RAYDIUM_V4_LAYOUT_SOURCE_URL, RAYDIUM_V4_PC_MINT_OFFSET (+5 more)

### Community 40 - "Community 40"
Cohesion: 0.19
Nodes (16): CLAIMS_ARTIFACT_FORMAT_VERSION, CLAIMS_COMMITMENTS, CLAIMS_SINK_LEDGER_SCHEMA_VERSION, ClaimsArtifact, ClaimsArtifactError, ClaimsCommitment, compareOwners(), decode58() (+8 more)

### Community 41 - "Community 41"
Cohesion: 0.16
Nodes (3): FaultyReleaseStore, RefRacer, TwoOfThreeStore

### Community 42 - "Community 42"
Cohesion: 0.12
Nodes (15): npm-security, applies-to, patterns, day, interval, time, timezone, updates (+7 more)

### Community 43 - "Community 43"
Cohesion: 0.16
Nodes (16): CHECKOUT_SHA, REPO, STABLE_REF, publish, env, env, if, name (+8 more)

### Community 44 - "Community 44"
Cohesion: 0.15
Nodes (14): ActivityEvidenceStatus, buildEvidence(), ActivityIndexerOptions, AttestationGateOptions, AttestationGateRejection, AttestationGateResult, CacheEntry, DEFAULT_ACTIVITY_TTL_MS (+6 more)

### Community 45 - "Community 45"
Cohesion: 0.13
Nodes (15): scripts, build, build:sdk, bundle:release-ops, claims:publish, claims:revalidate, cli, collect (+7 more)

### Community 46 - "Community 46"
Cohesion: 0.13
Nodes (6): GOVERNED_RPC_METHODS, governorInFlight(), RateGovernorOptions, resetGovernors(), FakeConn, fakeConn()

### Community 47 - "Community 47"
Cohesion: 0.20
Nodes (13): assertAllowedWorkflowEndpoints(), assertExactTriggers(), assertLeastPrivilegePermissions(), blockAt(), childKeysAt(), ciYml, DEVNET_ONLY_ALLOWLIST, devnetYml (+5 more)

### Community 48 - "Community 48"
Cohesion: 0.19
Nodes (13): freshState(), GOVERNANCE, installReadyWorld(), LOADER, MockAccount, MockState, programAccount(), RUN_OPTS_BASE (+5 more)

### Community 49 - "Community 49"
Cohesion: 0.13
Nodes (13): compilerOptions, outDir, rootDir, exclude, extends, include, ./vendor/protocol/tsconfig.base.json, compilerOptions (+5 more)

### Community 50 - "Community 50"
Cohesion: 0.16
Nodes (14): promote, new_tag_object_sha, previous_pointer_json, previous_versioned_tag, ref_mode, versioned_tag, if, name (+6 more)

### Community 51 - "Community 51"
Cohesion: 0.19
Nodes (4): cliSource, yml, GRAPH, yml

### Community 52 - "Community 52"
Cohesion: 0.20
Nodes (12): ClaimsProducerExpectations, DEFAULT_CLAIMS_PRODUCER_REPO, PINNED_CLAIMS_PRODUCER_IDENTITY, TRUSTED_CLAIMS_PRODUCER_REPO, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME, Args, expectationsFromArgs(), main() (+4 more)

### Community 53 - "Community 53"
Cohesion: 0.22
Nodes (11): IngestOutcome, IngestResult, IngestStatus, LedgerEntry, isProvenanceFresh(), Provenance, provenanceAgeSlots(), PUBLIC_RPC_HOSTNAMES (+3 more)

### Community 54 - "Community 54"
Cohesion: 0.17
Nodes (12): GH_TOKEN, NEW_SHA, OLD_SHA, POINTER_JSON, PREV, PREV_POINTER, PREV_POINTER_JSON, PREV_TAG_OBJECT_SHA (+4 more)

### Community 56 - "Community 56"
Cohesion: 0.18
Nodes (11): CLAIMS_EXPECTED_POOL, CLAIMS_PRODUCER_IDENTITY, CLAIMS_PRODUCER_RUN_ID, CLAIMS_PRODUCER_VERSION, CLAIMS_SOURCE_COMMIT, GITHUB_JOB_STATUS, GY_CLAIMS_GITHUB_TOKEN, GY_CLAIMS_PRODUCER_GITHUB_TOKEN (+3 more)

### Community 57 - "Community 57"
Cohesion: 0.18
Nodes (11): description, required, expected_pool, producer_version, source_commit, workflow_dispatch, description, required (+3 more)

### Community 58 - "Community 58"
Cohesion: 0.18
Nodes (11): jobs, publish-claims-artifact, runs-on, steps, if, name, run, uses (+3 more)

### Community 59 - "Community 59"
Cohesion: 0.18
Nodes (11): default, description, required, enrich, max_pools, default, description, required (+3 more)

### Community 60 - "Community 60"
Cohesion: 0.18
Nodes (11): DATA_DIR, DEVNET_RPC_URL, DISCOVERY_RPC_URL, ENRICH, MAX_POOLS, env, if, name (+3 more)

### Community 61 - "Community 61"
Cohesion: 0.33
Nodes (9): cmdHealth(), cmdPublishSnapshot(), cmdVerifyPath(), cmdVerifySnapshot(), invoked, main(), findCompletenessFailures(), verifyPublicationCompleteness() (+1 more)

### Community 62 - "Community 62"
Cohesion: 0.18
Nodes (10): bin, grave-indexer, description, engines, node, license, name, private (+2 more)

### Community 63 - "Community 63"
Cohesion: 0.24
Nodes (8): ObservationWindow, EndpointKind, JsonRpcPermanentError, MethodMetricState, RpcAttemptTelemetry, RpcDeadlineExceededError, RpcMethodMetricsSnapshot, RpcRetryExhaustedError

### Community 64 - "Community 64"
Cohesion: 0.20
Nodes (3): ActivityIndexerLive, indexer(), RunOpts

### Community 65 - "Community 65"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild@^0.28.2, tsx@^4.19.0, @types/node@^24.19.2, typescript@^5.6.0, esbuild, tsx, @types/node (+1 more)

### Community 67 - "Community 67"
Cohesion: 0.25
Nodes (7): concurrency, cancel-in-progress, group, name, on, permissions, contents

### Community 68 - "Community 68"
Cohesion: 0.25
Nodes (8): verify-versioned, build_previous_versioned_tag, pointer_json, if, name, needs, outputs, runs-on

### Community 69 - "Community 69"
Cohesion: 0.25
Nodes (8): dependencies, bs58@^6.0.0, @graveyield/sdk@workspace:*, @solana/spl-token@^0.4.6, @solana/web3.js@^3.1.1, tweetnacl@^1.0.3, @solana/spl-token, tweetnacl

### Community 71 - "Community 71"
Cohesion: 0.33
Nodes (6): rollback, if, name, needs, permissions, runs-on

### Community 72 - "Community 72"
Cohesion: 0.33
Nodes (6): @solana/web3.js, @types/bn.js, @types/node, ws, pnpm, overrides

### Community 74 - "Community 74"
Cohesion: 0.40
Nodes (5): release, if, name, needs, runs-on

### Community 76 - "Community 76"
Cohesion: 0.50
Nodes (4): env, GY_CLAIMS_ARTIFACT_NAME, GY_CLAIMS_PRODUCER_REPO, GY_CLAIMS_PRODUCER_WORKFLOW

### Community 77 - "Community 77"
Cohesion: 0.50
Nodes (4): producer_run_id, description, required, type

### Community 79 - "Community 79"
Cohesion: 0.67
Nodes (3): producer_identity, description, required

### Community 80 - "Community 80"
Cohesion: 0.67
Nodes (3): repository, type, url

## Knowledge Gaps
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@solana/web3.js` connect `Community 9` to `Community 0`, `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 10`, `Community 11`, `Community 14`, `Community 15`, `Community 16`, `Community 18`, `Community 21`, `Community 23`, `Community 24`, `Community 25`, `Community 26`, `Community 29`, `Community 31`, `Community 32`, `Community 34`, `Community 36`, `Community 37`, `Community 39`, `Community 40`, `Community 44`, `Community 46`, `Community 48`, `Community 53`, `Community 61`, `Community 62`, `Community 69`?**
  _High betweenness centrality (0.130) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `runClaimsPublicationSequence()` (e.g. with `.createDraftRelease()` and `.createTagObject()`) actually correct?**
  _`runClaimsPublicationSequence()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05160628844839371 - nodes in this community are weakly interconnected._
- **Why does `@graveyield/sdk` connect `Community 39` to `Community 1`, `Community 2`, `Community 4`, `Community 9`, `Community 10`, `Community 11`, `Community 14`, `Community 15`, `Community 16`, `Community 18`, `Community 21`, `Community 24`, `Community 25`, `Community 26`, `Community 29`, `Community 31`, `Community 32`, `Community 34`, `Community 36`, `Community 37`, `Community 40`, `Community 44`, `Community 48`, `Community 61`, `Community 62`, `Community 69`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.057971014492753624 - nodes in this community are weakly interconnected._
- **Why does `runClaimsPublicationSequence()` connect `Community 6` to `Community 1`, `Community 37`, `Community 40`, `Community 10`, `Community 15`, `Community 17`, `Community 18`, `Community 20`, `Community 52`, `Community 25`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.06954997077732321 - nodes in this community are weakly interconnected._
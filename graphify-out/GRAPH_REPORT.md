# Graph Report - grave-indexer  (2026-12-09)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1764 nodes · 3922 edges · 94 communities (84 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 56 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0c63f886`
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
- Community 82
- Community 83
- Community 84
- Community 85
- Community 86
- Community 87
- Community 88
- Community 89
- Community 90
- Community 91
- Community 92
- Community 93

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
- `newStore()` --calls--> `GitHubClaimsReleaseStore`  [EXTRACTED]
  test/claimsRollbackGitHubAdapter.test.ts → src/claimsGitHubStore.ts
- `pointerFor()` --calls--> `buildStablePointer()`  [EXTRACTED]
  test/releaseOps.test.ts → src/snapshotPublication.ts
- `TamperedServing` --inherits--> `InMemoryClaimsReleaseStore`  [EXTRACTED]
  test/claimsReview.test.ts → src/claimsPublication.ts
- `indexer()` --calls--> `ActivityIndexerLive`  [EXTRACTED]
  test/activityLive.test.ts → src/activityLive.ts

## Import Cycles
- None detected.

## Communities (94 total, 10 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.06
Nodes (36): DEFAULT_DISCOVERY_STALENESS_SLOTS, DEFAULT_EVIDENCE_FRESHNESS_SLOTS, DEVNET_SCANNER_PROGRAM_ID, DEVNET_VAULT_PROGRAM_ID, intEnv(), loadPipelineConfig(), NS3_ACTIVITY_ORACLE, NS3_GOVERNANCE_AUTHORITY (+28 more)

### Community 1 - "Community 1"
Cohesion: 0.08
Nodes (40): ActionsArtifact, ActionsRun, assertVerifierIssuedClaimsHandoff(), ClaimsProducerExpectations, ClaimsProducerHandoffError, crc32(), CRC32_TABLE, DEFAULT_CLAIMS_PRODUCER_REPO (+32 more)

### Community 2 - "Community 2"
Cohesion: 0.05
Nodes (42): concurrency, cancel-in-progress, group, CHECKOUT_SHA, GH_TOKEN, NEW_TAG_OBJECT_SHA, POINTER_JSON, PRIOR_COMMIT (+34 more)

### Community 3 - "Community 3"
Cohesion: 0.10
Nodes (25): cmdCollect(), cmdConsoleSnapshot(), cmdDiscover(), cmdHealth(), cmdPublishSnapshot(), cmdVerifyPath(), cmdVerifySnapshot(), indexerGitHead() (+17 more)

### Community 4 - "Community 4"
Cohesion: 0.07
Nodes (32): CLAIMS_PRODUCER_ARTIFACT_NAME, CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME, ClaimsProducerHandoffResult, CLAIMS_MANIFEST_ASSET_NAME, ClaimsPublicationInput, CLAIMS_REVALIDATION_SCHEMA, ClaimsRevalidationGate, JournalEntry (+24 more)

### Community 5 - "Community 5"
Cohesion: 0.09
Nodes (37): ALLOWED_RPC_METHODS, assertLoopbackMockUrl(), classifyRaydiumV4Swap(), computeExactDeclineBps(), createReadOnlyRpcClient(), call(), D1_CONSTANTS, decodeAmmInfo() (+29 more)

### Community 6 - "Community 6"
Cohesion: 0.08
Nodes (28): DEFAULT_GITHUB_API_BASE, DEFAULT_GITHUB_ASSETS_BASE, GitHubStoreOptions, MAX_API_JSON_BYTES, MAX_ASSET_BYTES, Release, REQUEST_TIMEOUT_MS, CLAIMS_ARTIFACT_ASSET_NAME (+20 more)

### Community 7 - "Community 7"
Cohesion: 0.05
Nodes (40): concurrency, cancel-in-progress, group, defaults, if, runs-on, steps, run (+32 more)

### Community 8 - "Community 8"
Cohesion: 0.13
Nodes (37): AssetScope, authedHttp(), buildStablePointerForRelease(), defaultFetchAsset(), defaultHttp(), FetchAssetImpl, fetchAssetOctetStream(), fetchAssetsFromRecord() (+29 more)

### Community 9 - "Community 9"
Cohesion: 0.07
Nodes (24): buildClaimsPointer(), ClaimsTrustedProducerEvidence, claimsTrustedProducerEvidenceFromHandoff(), cliCompositionInput(), composeCliStyle(), AMM, ConcurrentMove, FailOnceVerify (+16 more)

### Community 10 - "Community 10"
Cohesion: 0.06
Nodes (36): concurrency, cancel-in-progress, group, env, name, runs-on, steps, DATA_DIR (+28 more)

### Community 11 - "Community 11"
Cohesion: 0.08
Nodes (16): ClaimsPublicationError, InMemoryClaimsReleaseStore, ownPinnedProducerMetadata(), capture(), refuse(), validateClaimsTrustedProducerEvidence(), bad(), parseArgs() (+8 more)

### Community 12 - "Community 12"
Cohesion: 0.09
Nodes (27): DeploymentClassification, buildCustomPrecompileIx(), bundleToInput(), decodeCustomCode(), walk(), deploymentNotReadyReason(), EvidencePathCaseReport, EvidencePathExpectation (+19 more)

### Community 13 - "Community 13"
Cohesion: 0.10
Nodes (24): bs58, @solana/web3.js, classicDiscovery(), DiscoverOptions, discoverRaydiumV4Pools(), DISCOVERY_SLICE, DiscoveryRun, DiscoveryRunStats (+16 more)

### Community 14 - "Community 14"
Cohesion: 0.11
Nodes (29): ConsoleSnapshotV2, assetUrls(), CHECKSUM_ASSET_NAME, COMPLETENESS_STAGES, describeStableReferenceUpdate(), PROVENANCE_ASSET_NAME, PUBLICATION_PROVENANCE_KEYS, PUBLICATION_STEPS (+21 more)

### Community 15 - "Community 15"
Cohesion: 0.14
Nodes (21): StablePointerResolution, VerifiedVersionedArtifacts, assertStableAdvanceAllowed(), assertStableReferenceServesVerifiedArtifact(), assertVersionedTagAvailable(), assertVersionedTagFormat(), buildStablePointer(), parseAssetDigest() (+13 more)

### Community 16 - "Community 16"
Cohesion: 0.08
Nodes (29): name, runs-on, steps, concurrency, cancel-in-progress, group, name, needs (+21 more)

### Community 17 - "Community 17"
Cohesion: 0.07
Nodes (12): CleanupResult, hasTokenEnv(), ReadbackBehavior, readbackBehaviorFor(), ReadbackInfo, RetrievalResult, runCleanup(), runDownstreamRollback() (+4 more)

### Community 18 - "Community 18"
Cohesion: 0.10
Nodes (25): CLAIMS_REVALIDATION_ASSET_NAME, parseSplTokenAccountData(), buildWorld(), addAccount(), fetchMock(), rpcError(), byteCompare(), ChainState (+17 more)

### Community 19 - "Community 19"
Cohesion: 0.09
Nodes (16): Candidate, COIN_VAULT, CountingRpc, failedSwap, FakeRpc, FIXTURE_DIR, incompleteRpc(), PC_VAULT (+8 more)

### Community 20 - "Community 20"
Cohesion: 0.09
Nodes (20): MinimalHttpResponse, A, B, binaryResponse(), CapturedCall, discoveredRecord(), enrichment(), FakeState (+12 more)

### Community 21 - "Community 21"
Cohesion: 0.16
Nodes (25): buildConsoleSnapshot(), PoolEnrichment, SNAPSHOT_THRESHOLD_FALLBACK, buildPublicationProvenance(), snapshotSha256(), versionedTagName(), discoveredRecord(), enrichment() (+17 more)

### Community 22 - "Community 22"
Cohesion: 0.14
Nodes (17): buildGroupedRequests(), DEFAULT_POOLS_PER_BATCH, fetchGroupedPoolReadOutcomes(), GroupedPoolReads, GroupedReadsRequest, READS_PER_POOL, batchEndpointKind(), BatchItemOutcome (+9 more)

### Community 23 - "Community 23"
Cohesion: 0.16
Nodes (22): buildEvidenceBundle(), buildEvidenceMessage(), EVIDENCE_SCHEMA_VERSION, EvidencePoolIdentity, MalformedEvidenceError, mustBeBase58Pubkey(), mustBeHex(), parseEvidenceBundle() (+14 more)

### Community 24 - "Community 24"
Cohesion: 0.10
Nodes (20): CLAIMS_STABLE_REF, ClaimsRollbackOutcomeError, AMM, buildFixture(), COMMIT_1, COMMIT_2, corrupt(), corruptArtifactOnNthDownload() (+12 more)

### Community 25 - "Community 25"
Cohesion: 0.09
Nodes (23): assertRevalidationEndpointIndependence(), CLAIMS_REVALIDATION_ASSET_NAME, EnumeratedTokenAccount, EnumerationRead, IndependentEntry, InitialSupplyRead, REVALIDATION_ENDPOINT_NOT_INDEPENDENT, REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE (+15 more)

### Community 26 - "Community 26"
Cohesion: 0.08
Nodes (24): permissions, runs-on, steps, concurrency, cancel-in-progress, group, GH_TOKEN, jobs (+16 more)

### Community 27 - "Community 27"
Cohesion: 0.17
Nodes (24): steps, steps, steps, steps, steps, id, if, name (+16 more)

### Community 28 - "Community 28"
Cohesion: 0.24
Nodes (4): errText(), GitHubClaimsReleaseStore, GitHubStoreError, readCapped()

### Community 29 - "Community 29"
Cohesion: 0.14
Nodes (20): discoverRaydiumV4PoolsPaginated(), fetchGpaV2Page(), GPA_V2_MAX_PAGE_LIMIT, GPA_V2_METHOD, GpaV2Page, GpaV2RawResult, normalizeGpaV2Result(), PageLedgerEntry (+12 more)

### Community 30 - "Community 30"
Cohesion: 0.16
Nodes (19): accountFingerprint(), coinWsolPoolBytes(), eligiblePoolBytes(), buildValidV2(), makeEnrichment(), makeMeta(), makeRecord(), THRESHOLDS (+11 more)

### Community 31 - "Community 31"
Cohesion: 0.11
Nodes (17): backoffDelayMs(), classifyJsonRpcError(), DEFAULT_BASE_DELAY_MS, DEFAULT_DEADLINE_MS, DEFAULT_MAX_ATTEMPTS, DEFAULT_MAX_DELAY_MS, extractJsonRpcMethod(), getOrCreateMetric() (+9 more)

### Community 32 - "Community 32"
Cohesion: 0.13
Nodes (20): GOVERNED_RPC_METHODS, acquireSlot(), claimIssuance(), governed(), GOVERNORS, GovernorState, governorState(), JsonRpcErrorClass (+12 more)

### Community 33 - "Community 33"
Cohesion: 0.10
Nodes (21): concurrency, cancel-in-progress, group, jobs, verify, verify-stable, name, permissions (+13 more)

### Community 34 - "Community 34"
Cohesion: 0.14
Nodes (20): PINNED_CLAIMS_PRODUCER_IDENTITY, TRUSTED_CLAIMS_PRODUCER_BRANCH, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH, mintHarnessHandoff(), canonicalValidArtifactBytes(), crc32(), FIXTURE_ARTIFACT_ID (+12 more)

### Community 35 - "Community 35"
Cohesion: 0.11
Nodes (16): CLAIMS_CHECKSUM_ASSET_NAME, claimsVersionedTag(), AMM, buildFixture(), CorruptingStore, createSha256(), Fixture, FixtureOptions (+8 more)

### Community 36 - "Community 36"
Cohesion: 0.13
Nodes (17): ActivityEvidence, ActivityEvidenceStatus, buildEvidence(), ActivityIndexerOptions, AttestationGateOptions, AttestationGateRejection, AttestationGateResult, CacheEntry (+9 more)

### Community 37 - "Community 37"
Cohesion: 0.18
Nodes (16): CLAIMS_ARTIFACT_FORMAT_VERSION, CLAIMS_COMMITMENTS, CLAIMS_SINK_LEDGER_SCHEMA_VERSION, ClaimsArtifact, ClaimsArtifactError, ClaimsCommitment, compareOwners(), decode58() (+8 more)

### Community 38 - "Community 38"
Cohesion: 0.26
Nodes (11): ClaimsRevalidationError, ClaimsRevalidationRpcSource, decodeBase58(), exactKeys(), isSupportedCommitment(), nonEmptyString(), parseSinkLedger(), parseSplMintSupply() (+3 more)

### Community 39 - "Community 39"
Cohesion: 0.15
Nodes (15): EVIDENCE_FRESHNESS_MAX_AGE_MS, Candidate, deriveIncomplete(), deriveVerified(), failedSwap, failedTxCandidate(), FIXTURE_DIR, nonFinalizedCandidate() (+7 more)

### Community 40 - "Community 40"
Cohesion: 0.16
Nodes (9): ReplayJournal, verifyAttestationSignature(), check(), finish(), ON_CHAIN, resolveSlotHash(), VerificationCheck, verifyEvidenceBundle() (+1 more)

### Community 41 - "Community 41"
Cohesion: 0.15
Nodes (13): assertM1Sourcing(), base58OrNull(), evaluateM1Sourcing(), M1SourcingAccepted, M1SourcingError, M1SourcingOrientation, M1SourcingRejected, M1SourcingRejectionReason (+5 more)

### Community 42 - "Community 42"
Cohesion: 0.26
Nodes (15): bool(), ConsoleSnapshotParseError, criterionState(), exactKeys(), int(), isObj(), noUnknownKeys(), num() (+7 more)

### Community 43 - "Community 43"
Cohesion: 0.16
Nodes (3): FaultyReleaseStore, RefRacer, TwoOfThreeStore

### Community 44 - "Community 44"
Cohesion: 0.12
Nodes (15): npm-security, applies-to, patterns, day, interval, time, timezone, updates (+7 more)

### Community 45 - "Community 45"
Cohesion: 0.16
Nodes (16): CHECKOUT_SHA, REPO, STABLE_REF, publish, env, env, if, name (+8 more)

### Community 46 - "Community 46"
Cohesion: 0.17
Nodes (9): CapturedBody, gpaFetch(), protocolConfigBytes(), rebuildProvenanceOver(), RpcRequestBody, snapshotConfig(), stageRealBundle(), VerificationRpc (+1 more)

### Community 47 - "Community 47"
Cohesion: 0.19
Nodes (13): freshState(), GOVERNANCE, installReadyWorld(), LOADER, MockAccount, MockState, programAccount(), RUN_OPTS_BASE (+5 more)

### Community 48 - "Community 48"
Cohesion: 0.13
Nodes (13): compilerOptions, outDir, rootDir, exclude, extends, include, ./vendor/protocol/tsconfig.base.json, compilerOptions (+5 more)

### Community 49 - "Community 49"
Cohesion: 0.16
Nodes (14): promote, new_tag_object_sha, previous_pointer_json, previous_versioned_tag, ref_mode, versioned_tag, if, name (+6 more)

### Community 50 - "Community 50"
Cohesion: 0.14
Nodes (14): scripts, build, build:sdk, bundle:release-ops, claims:publish, claims:revalidate, cli, collect (+6 more)

### Community 51 - "Community 51"
Cohesion: 0.31
Nodes (10): parseOracleSeedFromEnv(), parseOracleSeedFromFilePayload(), oracleSignerFromSeed(), resolveOracleSigner(), resolvePayerKeypair(), signLaunchPriceMessage(), AMM_INFO_SIZE, AMM_INFO_SLICE (+2 more)

### Community 52 - "Community 52"
Cohesion: 0.23
Nodes (12): assertBase58Pubkey(), assertExactU64(), buildSnapshotPool(), CONSOLE_SNAPSHOT_KEYS, ConsoleSnapshotFailure, deriveCriteria(), fail(), SnapshotCriteria (+4 more)

### Community 53 - "Community 53"
Cohesion: 0.22
Nodes (10): IngestOutcome, IngestResult, IngestStatus, LedgerEntry, isProvenanceFresh(), Provenance, provenanceAgeSlots(), PUBLIC_RPC_HOSTNAMES (+2 more)

### Community 54 - "Community 54"
Cohesion: 0.19
Nodes (4): cliSource, yml, GRAPH, yml

### Community 55 - "Community 55"
Cohesion: 0.22
Nodes (6): claimsRevalidationGate(), EvidenceBuilder, revalidateClaimsArtifact(), Args, main(), parseArgs()

### Community 56 - "Community 56"
Cohesion: 0.17
Nodes (5): gpaFetch(), poolAccountBytes(), runConsoleSnapshot(), snapshotConfig(), SnapshotRpc

### Community 57 - "Community 57"
Cohesion: 0.17
Nodes (12): GH_TOKEN, NEW_SHA, OLD_SHA, POINTER_JSON, PREV, PREV_POINTER, PREV_POINTER_JSON, PREV_TAG_OBJECT_SHA (+4 more)

### Community 58 - "Community 58"
Cohesion: 0.21
Nodes (9): ConsoleSnapshotMeta, ObservationWindow, EndpointKind, JsonRpcPermanentError, MethodMetricState, RpcAttemptTelemetry, RpcDeadlineExceededError, RpcMethodMetricsSnapshot (+1 more)

### Community 59 - "Community 59"
Cohesion: 0.17
Nodes (4): governorInFlight(), resetGovernors(), FakeConn, fakeConn()

### Community 61 - "Community 61"
Cohesion: 0.35
Nodes (3): MockGitHubServer, json(), respond()

### Community 62 - "Community 62"
Cohesion: 0.18
Nodes (11): CLAIMS_EXPECTED_POOL, CLAIMS_PRODUCER_IDENTITY, CLAIMS_PRODUCER_RUN_ID, CLAIMS_PRODUCER_VERSION, CLAIMS_SOURCE_COMMIT, GITHUB_JOB_STATUS, GY_CLAIMS_GITHUB_TOKEN, GY_CLAIMS_PRODUCER_GITHUB_TOKEN (+3 more)

### Community 63 - "Community 63"
Cohesion: 0.18
Nodes (11): description, required, expected_pool, producer_version, source_commit, workflow_dispatch, description, required (+3 more)

### Community 64 - "Community 64"
Cohesion: 0.18
Nodes (11): jobs, publish-claims-artifact, runs-on, steps, if, name, run, uses (+3 more)

### Community 65 - "Community 65"
Cohesion: 0.18
Nodes (11): default, description, required, enrich, max_pools, default, description, required (+3 more)

### Community 66 - "Community 66"
Cohesion: 0.18
Nodes (11): DATA_DIR, DEVNET_RPC_URL, DISCOVERY_RPC_URL, ENRICH, MAX_POOLS, env, if, name (+3 more)

### Community 67 - "Community 67"
Cohesion: 0.18
Nodes (10): bin, grave-indexer, description, engines, node, license, name, private (+2 more)

### Community 68 - "Community 68"
Cohesion: 0.20
Nodes (3): ActivityIndexerLive, indexer(), RunOpts

### Community 69 - "Community 69"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild@^0.28.2, tsx@^4.19.0, @types/node@^24.19.2, typescript@^5.6.0, esbuild, tsx, @types/node (+1 more)

### Community 70 - "Community 70"
Cohesion: 0.42
Nodes (6): @graveyield/sdk, EvidenceBundle, EvidenceIssuanceInput, issueEvidenceBundle(), issueEvidenceBundle(), OracleSigner

### Community 71 - "Community 71"
Cohesion: 0.31
Nodes (7): ALLOWED_WORKFLOW_ENDPOINTS, assertAllowedWorkflowEndpoints(), assertLeastPrivilegePermissions(), blockAt(), extractEndpoints(), parseTopLevelPermissions(), yml

### Community 73 - "Community 73"
Cohesion: 0.25
Nodes (7): concurrency, cancel-in-progress, group, name, on, permissions, contents

### Community 74 - "Community 74"
Cohesion: 0.25
Nodes (8): verify-versioned, build_previous_versioned_tag, pointer_json, if, name, needs, outputs, runs-on

### Community 75 - "Community 75"
Cohesion: 0.25
Nodes (8): dependencies, bs58@^6.0.0, @graveyield/sdk@workspace:*, @solana/spl-token@^0.4.6, @solana/web3.js@^3.1.1, tweetnacl@^1.0.3, @solana/spl-token, tweetnacl

### Community 76 - "Community 76"
Cohesion: 0.36
Nodes (7): compareBytes(), hashPair(), parseUncxTokenLock(), invalid(), sha256(), u64le(), verifyIndependentMerkleProof()

### Community 79 - "Community 79"
Cohesion: 0.33
Nodes (3): cli, here, result

### Community 80 - "Community 80"
Cohesion: 0.33
Nodes (6): rollback, if, name, needs, permissions, runs-on

### Community 81 - "Community 81"
Cohesion: 0.33
Nodes (6): @solana/web3.js, @types/bn.js, @types/node, ws, pnpm, overrides

### Community 83 - "Community 83"
Cohesion: 0.40
Nodes (5): release, if, name, needs, runs-on

### Community 85 - "Community 85"
Cohesion: 0.50
Nodes (4): env, GY_CLAIMS_ARTIFACT_NAME, GY_CLAIMS_PRODUCER_REPO, GY_CLAIMS_PRODUCER_WORKFLOW

### Community 86 - "Community 86"
Cohesion: 0.50
Nodes (4): producer_run_id, description, required, type

### Community 87 - "Community 87"
Cohesion: 0.50
Nodes (4): RevalidateOptions, PaginatedDiscoveryOptions, BatchCallOptions, RpcTransportOptions

### Community 90 - "Community 90"
Cohesion: 0.67
Nodes (3): producer_identity, description, required

### Community 91 - "Community 91"
Cohesion: 0.67
Nodes (3): repository, type, url

## Knowledge Gaps
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@solana/web3.js` connect `Community 13` to `Community 0`, `Community 3`, `Community 4`, `Community 5`, `Community 9`, `Community 12`, `Community 14`, `Community 18`, `Community 19`, `Community 20`, `Community 21`, `Community 22`, `Community 23`, `Community 24`, `Community 25`, `Community 29`, `Community 30`, `Community 32`, `Community 34`, `Community 35`, `Community 36`, `Community 37`, `Community 39`, `Community 40`, `Community 41`, `Community 46`, `Community 47`, `Community 51`, `Community 53`, `Community 67`, `Community 70`, `Community 75`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `runClaimsPublicationSequence()` (e.g. with `.createDraftRelease()` and `.createTagObject()`) actually correct?**
  _`runClaimsPublicationSequence()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.06184012066365008 - nodes in this community are weakly interconnected._
- **Why does `@graveyield/sdk` connect `Community 70` to `Community 0`, `Community 3`, `Community 4`, `Community 9`, `Community 12`, `Community 13`, `Community 14`, `Community 18`, `Community 19`, `Community 20`, `Community 21`, `Community 23`, `Community 24`, `Community 29`, `Community 34`, `Community 35`, `Community 36`, `Community 37`, `Community 39`, `Community 40`, `Community 41`, `Community 42`, `Community 46`, `Community 47`, `Community 51`, `Community 52`, `Community 67`, `Community 75`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.08078231292517007 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `Community 50` to `Community 67`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.046511627906976744 - nodes in this community are weakly interconnected._
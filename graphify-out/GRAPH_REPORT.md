# Graph Report - grave-indexer  (2026-12-15)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1892 nodes · 4113 edges · 101 communities (93 shown, 8 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 58 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `17d780ac`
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
- Community 94
- Community 95
- Community 96
- Community 97
- Community 98
- Community 99
- Community 100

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
10. `rpcJsonRequest()` - 26 edges

## Surprising Connections (you probably didn't know these)
- `impl()` --calls--> `ReleaseOpsError`  [EXTRACTED]
  test/releaseOps.test.ts → src/releaseOps.ts
- `trackedPublicationStore()` --calls--> `InMemoryClaimsReleaseStore`  [EXTRACTED]
  test/claimsHandoffImmutability.test.ts → src/claimsPublication.ts
- `pointerFor()` --calls--> `buildStablePointer()`  [EXTRACTED]
  test/releaseOps.test.ts → src/snapshotPublication.ts
- `fixedOracleSigner()` --calls--> `publicKeyFingerprint()`  [EXTRACTED]
  test/evidencePathSnapshot.test.ts → src/sign.ts
- `indexer()` --calls--> `ActivityIndexerLive`  [EXTRACTED]
  test/activityLive.test.ts → src/activityLive.ts

## Import Cycles
- None detected.

## Communities (101 total, 8 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.08
Nodes (47): assetUrls(), StablePointerResolution, VerifiedVersionedArtifacts, assertStableAdvanceAllowed(), assertStableReferenceServesVerifiedArtifact(), assertVersionedTagAvailable(), assertVersionedTagFormat(), buildStablePointer() (+39 more)

### Community 1 - "Community 1"
Cohesion: 0.12
Nodes (43): cmdHealth(), cmdVerifyPath(), cmdVerifySnapshot(), invoked, main(), writeJson(), AssetScope, authedHttp() (+35 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (31): DEFAULT_DISCOVERY_STALENESS_SLOTS, DEFAULT_EVIDENCE_FRESHNESS_SLOTS, DEVNET_SCANNER_PROGRAM_ID, intEnv(), loadPipelineConfig(), NS3_ACTIVITY_ORACLE, NS3_GOVERNANCE_AUTHORITY, NS3_LAUNCH_PRICE_ORACLE (+23 more)

### Community 3 - "Community 3"
Cohesion: 0.05
Nodes (42): concurrency, cancel-in-progress, group, CHECKOUT_SHA, GH_TOKEN, NEW_TAG_OBJECT_SHA, POINTER_JSON, PRIOR_COMMIT (+34 more)

### Community 4 - "Community 4"
Cohesion: 0.09
Nodes (37): ALLOWED_RPC_METHODS, assertLoopbackMockUrl(), classifyRaydiumV4Swap(), computeExactDeclineBps(), createReadOnlyRpcClient(), call(), D1_CONSTANTS, decodeAmmInfo() (+29 more)

### Community 5 - "Community 5"
Cohesion: 0.05
Nodes (40): concurrency, cancel-in-progress, group, defaults, if, runs-on, steps, run (+32 more)

### Community 6 - "Community 6"
Cohesion: 0.09
Nodes (33): ActionsArtifact, ActionsRun, assertVerifierIssuedClaimsHandoff(), ClaimsProducerExpectations, ClaimsProducerHandoffError, crc32(), CRC32_TABLE, fetchJson() (+25 more)

### Community 7 - "Community 7"
Cohesion: 0.08
Nodes (24): DEVNET_VAULT_PROGRAM_ID, accountFingerprint(), coinWsolPoolBytes(), eligiblePoolBytes(), HealthFile, MEMECOIN, RecordedCall, CapturedBody (+16 more)

### Community 8 - "Community 8"
Cohesion: 0.09
Nodes (27): cmdPublishSnapshot(), indexerGitHead(), buildPublicationProvenance(), CHECKSUM_ASSET_NAME, PROVENANCE_ASSET_NAME, SNAPSHOT_ASSET_NAME, snapshotSha256(), verifyChecksumFile() (+19 more)

### Community 9 - "Community 9"
Cohesion: 0.08
Nodes (32): tweetnacl, ActivityIndexerOptions, ConsoleSnapshotMeta, DeploymentClassification, resolveDeploymentState(), DiscoverOptions, BuildEvidenceBundleInput, buildCustomPrecompileIx() (+24 more)

### Community 10 - "Community 10"
Cohesion: 0.10
Nodes (22): buildClaimsPointer(), CLAIMS_POINTER_KEYS, CLAIMS_PUBLICATION_STEPS, CLAIMS_REVALIDATION_ASSET_NAME, CLAIMS_VERSIONED_TAG_PATTERN, ClaimsPointerAssetDigest, ClaimsPublicationStep, ClaimsReleaseStore (+14 more)

### Community 11 - "Community 11"
Cohesion: 0.13
Nodes (29): @graveyield/sdk, buildEvidenceBundle(), buildEvidenceMessage(), EVIDENCE_SCHEMA_VERSION, EvidenceBundle, EvidencePoolIdentity, MalformedEvidenceError, mustBeBase58Pubkey() (+21 more)

### Community 12 - "Community 12"
Cohesion: 0.08
Nodes (30): CLAIMS_ARTIFACT_FORMAT_VERSION, CLAIMS_COMMITMENTS, CLAIMS_SINK_LEDGER_SCHEMA_VERSION, ClaimsArtifactError, ClaimsCommitment, compareOwners(), decode58(), hex32() (+22 more)

### Community 13 - "Community 13"
Cohesion: 0.09
Nodes (28): backoffDelayMs(), classifyJsonRpcError(), DEFAULT_BASE_DELAY_MS, DEFAULT_DEADLINE_MS, DEFAULT_MAX_ATTEMPTS, DEFAULT_MAX_DELAY_MS, extractJsonRpcMethod(), getOrCreateMetric() (+20 more)

### Community 14 - "Community 14"
Cohesion: 0.11
Nodes (33): ALLOWED_ANCHOR_PROVENANCE_KEYS, ALLOWED_CONFIG_KEYS, ALLOWED_DAS_OPTIONS_KEYS, ALLOWED_DAS_PAGE_REQUEST_KEYS, ALLOWED_EVIDENCE_BINDING_KEYS, ALLOWED_FINAL_SUPPLY_REQUEST_KEYS, ALLOWED_GENESIS_KEYS, ALLOWED_GENESIS_REQUEST_KEYS (+25 more)

### Community 15 - "Community 15"
Cohesion: 0.08
Nodes (15): ClaimsPublicationError, InMemoryClaimsReleaseStore, ownPinnedProducerMetadata(), capture(), refuse(), validateClaimsTrustedProducerEvidence(), bad(), assertZeroPublicationSideEffects() (+7 more)

### Community 16 - "Community 16"
Cohesion: 0.10
Nodes (27): verifyClaimsArtifactBytes(), ClaimsSequenceResult, CLAIMS_REVALIDATION_SCHEMA, ClaimsRevalidationEvidence, buildWorld(), addAccount(), fetchMock(), rpcError() (+19 more)

### Community 17 - "Community 17"
Cohesion: 0.15
Nodes (12): DEFAULT_GITHUB_API_BASE, DEFAULT_GITHUB_ASSETS_BASE, errText(), GitHubClaimsReleaseStore, GitHubStoreError, GitHubStoreOptions, MAX_API_JSON_BYTES, MAX_ASSET_BYTES (+4 more)

### Community 18 - "Community 18"
Cohesion: 0.09
Nodes (20): EVIDENCE_FRESHNESS_MAX_AGE_MS, Candidate, deriveIncomplete(), deriveVerified(), failedSwap, failedTxCandidate(), FIXTURE_DIR, gpaFetch() (+12 more)

### Community 19 - "Community 19"
Cohesion: 0.06
Nodes (30): concurrency, cancel-in-progress, group, description, required, type, name, runs-on (+22 more)

### Community 20 - "Community 20"
Cohesion: 0.12
Nodes (25): assertBase58Pubkey(), assertExactU64(), buildConsoleSnapshot(), buildSnapshotPool(), CONSOLE_SNAPSHOT_KEYS, ConsoleSnapshotFailure, ConsoleSnapshotV2, deriveCriteria() (+17 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (23): MinimalHttpResponse, A, B, binaryResponse(), bundleFor(), CapturedCall, discoveredRecord(), enrichment() (+15 more)

### Community 22 - "Community 22"
Cohesion: 0.10
Nodes (22): bs58, @solana/web3.js, classicDiscovery(), discoverRaydiumV4Pools(), DISCOVERY_SLICE, DiscoveryRun, DiscoveryRunStats, fetchProgramAccountsRaw() (+14 more)

### Community 23 - "Community 23"
Cohesion: 0.07
Nodes (12): CleanupResult, hasTokenEnv(), ReadbackBehavior, readbackBehaviorFor(), ReadbackInfo, RetrievalResult, runCleanup(), runDownstreamRollback() (+4 more)

### Community 24 - "Community 24"
Cohesion: 0.09
Nodes (17): ClaimsTrustedProducerEvidence, claimsTrustedProducerEvidenceFromHandoff(), cliCompositionInput(), composeCliStyle(), AMM, ConcurrentMove, FailOnceVerify, handoffFor() (+9 more)

### Community 25 - "Community 25"
Cohesion: 0.09
Nodes (16): Candidate, COIN_VAULT, CountingRpc, failedSwap, FakeRpc, FIXTURE_DIR, incompleteRpc(), PC_VAULT (+8 more)

### Community 26 - "Community 26"
Cohesion: 0.12
Nodes (24): parseV4AmmInfoSlice(), discoverRaydiumV4PoolsPaginated(), fetchGpaV2Page(), GPA_V2_MAX_PAGE_LIMIT, GPA_V2_METHOD, GpaV2Page, GpaV2RawResult, normalizeGpaV2Result() (+16 more)

### Community 27 - "Community 27"
Cohesion: 0.13
Nodes (17): buildGroupedRequests(), DEFAULT_POOLS_PER_BATCH, extractPoolFacts(), fetchGroupedPoolReadOutcomes(), GroupedPoolReads, GroupedReadsRequest, READS_PER_POOL, BatchItemOutcome (+9 more)

### Community 28 - "Community 28"
Cohesion: 0.08
Nodes (24): permissions, runs-on, steps, concurrency, cancel-in-progress, group, GH_TOKEN, jobs (+16 more)

### Community 29 - "Community 29"
Cohesion: 0.12
Nodes (10): cliSource, yml, SAFE_PASS_LINES, Workflow, GRAPH, assertExactTriggers(), blockAt(), childKeysAt() (+2 more)

### Community 30 - "Community 30"
Cohesion: 0.17
Nodes (24): steps, steps, steps, steps, steps, id, if, name (+16 more)

### Community 31 - "Community 31"
Cohesion: 0.11
Nodes (19): CLAIMS_STABLE_REF, RollbackAuditEvent, AMM, buildFixture(), COMMIT_1, COMMIT_2, corrupt(), corruptArtifactOnNthDownload() (+11 more)

### Community 32 - "Community 32"
Cohesion: 0.09
Nodes (22): name, runs-on, steps, concurrency, cancel-in-progress, group, jobs, build-and-test (+14 more)

### Community 33 - "Community 33"
Cohesion: 0.10
Nodes (21): concurrency, cancel-in-progress, group, jobs, verify, verify-stable, name, permissions (+13 more)

### Community 34 - "Community 34"
Cohesion: 0.14
Nodes (11): JournalEntry, ReplayCheckResult, ReplayJournal, verifyAttestationSignature(), check(), finish(), ON_CHAIN, resolveSlotHash() (+3 more)

### Community 35 - "Community 35"
Cohesion: 0.15
Nodes (16): cli, here, result, decodeBase58(), encodeBase58(), EXT01_CONSTANTS, isValidPubkey(), codepointSort() (+8 more)

### Community 36 - "Community 36"
Cohesion: 0.10
Nodes (19): ClaimsArtifact, CLAIMS_REVALIDATION_ASSET_NAME, EnumeratedTokenAccount, EnumerationRead, IndependentEntry, InitialSupplyRead, RevalidationBindingExpectation, RevalidationCheck (+11 more)

### Community 37 - "Community 37"
Cohesion: 0.16
Nodes (18): TRUSTED_CLAIMS_PRODUCER_BRANCH, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH, mintHarnessHandoff(), canonicalValidArtifactBytes(), crc32(), FIXTURE_ARTIFACT_ID, FIXTURE_RUN_ID, FIXTURE_WORKFLOW_ID (+10 more)

### Community 38 - "Community 38"
Cohesion: 0.12
Nodes (13): ClaimsProducerHandoffResult, CLAIMS_ARTIFACT_ASSET_NAME, CLAIMS_MANIFEST_ASSET_NAME, ClaimsPublicationInput, ClaimsRevalidationGate, COMMIT, MutatingUploadStore, PUBLICATION_WRITE_METHODS (+5 more)

### Community 39 - "Community 39"
Cohesion: 0.16
Nodes (17): CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME, AMM, buildZip(), COMMIT, crc32(), expectations(), handoffArgs(), key() (+9 more)

### Community 40 - "Community 40"
Cohesion: 0.25
Nodes (12): ClaimsRevalidationError, ClaimsRevalidationRpcSource, decodeBase58(), exactKeys(), nonEmptyString(), parseSinkLedger(), parseSplMintSupply(), parseSplTokenAccountData() (+4 more)

### Community 41 - "Community 41"
Cohesion: 0.14
Nodes (12): base58OrNull(), evaluateM1Sourcing(), M1SourcingAccepted, M1SourcingError, M1SourcingOrientation, M1SourcingRejected, M1SourcingRejectionReason, M1SourcingVerdict (+4 more)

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
Cohesion: 0.12
Nodes (15): GY_CLAIMS_PRODUCER_TOKEN, GY_REVALIDATION_RPC_URL, SNAPSHOTTER_RPC_URL, jobs, preflight, name, on, workflow_dispatch (+7 more)

### Community 47 - "Community 47"
Cohesion: 0.15
Nodes (14): ActivityEvidence, ActivityEvidenceStatus, buildEvidence(), AttestationGateOptions, AttestationGateRejection, AttestationGateResult, CacheEntry, DEFAULT_ACTIVITY_TTL_MS (+6 more)

### Community 48 - "Community 48"
Cohesion: 0.20
Nodes (10): cmdCollect(), cmdConsoleSnapshot(), governedConnection(), errorName(), HealthComponentId, HealthComponentReport, HealthRegistry, HealthRegistryOptions (+2 more)

### Community 49 - "Community 49"
Cohesion: 0.17
Nodes (14): fixedOracleSigner(), freshState(), GOVERNANCE, installReadyWorld(), LOADER, MockAccount, MockState, programAccount() (+6 more)

### Community 50 - "Community 50"
Cohesion: 0.13
Nodes (15): scripts, build, build:sdk, bundle:release-ops, claims:publish, claims:revalidate, cli, collect (+7 more)

### Community 51 - "Community 51"
Cohesion: 0.13
Nodes (6): GOVERNED_RPC_METHODS, governorInFlight(), RateGovernorOptions, resetGovernors(), FakeConn, fakeConn()

### Community 52 - "Community 52"
Cohesion: 0.20
Nodes (13): assertAllowedWorkflowEndpoints(), assertExactTriggers(), assertLeastPrivilegePermissions(), blockAt(), childKeysAt(), ciYml, DEVNET_ONLY_ALLOWLIST, devnetYml (+5 more)

### Community 53 - "Community 53"
Cohesion: 0.13
Nodes (13): compilerOptions, outDir, rootDir, exclude, extends, include, ./vendor/protocol/tsconfig.base.json, compilerOptions (+5 more)

### Community 54 - "Community 54"
Cohesion: 0.16
Nodes (14): promote, new_tag_object_sha, previous_pointer_json, previous_versioned_tag, ref_mode, versioned_tag, if, name (+6 more)

### Community 55 - "Community 55"
Cohesion: 0.20
Nodes (12): CLAIMS_PRODUCER_ARTIFACT_NAME, DEFAULT_CLAIMS_PRODUCER_REPO, PINNED_CLAIMS_PRODUCER_IDENTITY, TRUSTED_CLAIMS_PRODUCER_REPO, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME, Args, expectationsFromArgs(), main() (+4 more)

### Community 56 - "Community 56"
Cohesion: 0.22
Nodes (11): IngestOutcome, IngestResult, IngestStatus, LedgerEntry, isProvenanceFresh(), Provenance, provenanceAgeSlots(), PUBLIC_RPC_HOSTNAMES (+3 more)

### Community 57 - "Community 57"
Cohesion: 0.22
Nodes (6): claimsRevalidationGate(), EvidenceBuilder, revalidateClaimsArtifact(), Args, main(), parseArgs()

### Community 58 - "Community 58"
Cohesion: 0.35
Nodes (10): parseOracleSeedFromEnv(), parseOracleSeedFromFilePayload(), generateDisposableOracleSigner(), oracleSignerFromSeed(), publicKeyFingerprint(), resolveOracleSigner(), resolvePayerKeypair(), AMM_INFO_SIZE (+2 more)

### Community 59 - "Community 59"
Cohesion: 0.17
Nodes (12): GH_TOKEN, NEW_SHA, OLD_SHA, POINTER_JSON, PREV, PREV_POINTER, PREV_POINTER_JSON, PREV_TAG_OBJECT_SHA (+4 more)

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
Cohesion: 0.27
Nodes (11): steps, steps, if, name, run, shell, uses, with (+3 more)

### Community 68 - "Community 68"
Cohesion: 0.18
Nodes (10): bin, grave-indexer, description, engines, node, license, name, private (+2 more)

### Community 69 - "Community 69"
Cohesion: 0.24
Nodes (8): ObservationWindow, EndpointKind, JsonRpcPermanentError, MethodMetricState, RpcAttemptTelemetry, RpcDeadlineExceededError, RpcMethodMetricsSnapshot, RpcRetryExhaustedError

### Community 70 - "Community 70"
Cohesion: 0.20
Nodes (3): ActivityIndexerLive, indexer(), RunOpts

### Community 71 - "Community 71"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild@^0.28.2, tsx@^4.19.0, @types/node@^24.19.2, typescript@^5.6.0, esbuild, tsx, @types/node (+1 more)

### Community 73 - "Community 73"
Cohesion: 0.25
Nodes (7): concurrency, cancel-in-progress, group, name, on, permissions, contents

### Community 74 - "Community 74"
Cohesion: 0.25
Nodes (8): verify-versioned, build_previous_versioned_tag, pointer_json, if, name, needs, outputs, runs-on

### Community 75 - "Community 75"
Cohesion: 0.25
Nodes (7): concurrency, cancel-in-progress, group, jobs, name, permissions, contents

### Community 76 - "Community 76"
Cohesion: 0.36
Nodes (7): compareBytes(), hashPair(), parseUncxTokenLock(), invalid(), sha256(), u64le(), verifyIndependentMerkleProof()

### Community 77 - "Community 77"
Cohesion: 0.29
Nodes (8): acquireSlot(), claimIssuance(), governed(), governorState(), releaseSlot(), reserveIssuance(), resolveGovernorOptions(), withScheduleLock()

### Community 78 - "Community 78"
Cohesion: 0.29
Nodes (7): description, required, type, confirm_authorized_smoke, on, workflow_dispatch, inputs

### Community 79 - "Community 79"
Cohesion: 0.29
Nodes (7): dependencies, bs58@^6.0.0, @graveyield/sdk@workspace:*, @solana/spl-token@^0.4.6, @solana/web3.js@^3.1.1, tweetnacl@^1.0.3, @solana/spl-token

### Community 80 - "Community 80"
Cohesion: 0.33
Nodes (5): assertRevalidationEndpointIndependence(), REVALIDATION_ENDPOINT_NOT_INDEPENDENT, REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE, revalidationEndpointIdentityKey(), HANDOFF

### Community 83 - "Community 83"
Cohesion: 0.33
Nodes (6): rollback, if, name, needs, permissions, runs-on

### Community 84 - "Community 84"
Cohesion: 0.33
Nodes (6): env, if, name, runs-on, DEVNET_RPC_URL, devnet-evidence-path

### Community 85 - "Community 85"
Cohesion: 0.33
Nodes (6): MAINNET_RPC_URL, mainnet-discovery, env, if, name, runs-on

### Community 86 - "Community 86"
Cohesion: 0.33
Nodes (6): @solana/web3.js, @types/bn.js, @types/node, ws, pnpm, overrides

### Community 87 - "Community 87"
Cohesion: 0.33
Nodes (5): isSupportedCommitment(), RevalidateOptions, PaginatedDiscoveryOptions, BatchCallOptions, RpcTransportOptions

### Community 89 - "Community 89"
Cohesion: 0.40
Nodes (5): release, if, name, needs, runs-on

### Community 90 - "Community 90"
Cohesion: 0.40
Nodes (5): CONFIRM_INPUT, DATA_DIR, DISCOVERY_RPC_URL, MAX_POOLS_PER_SCAN, env

### Community 91 - "Community 91"
Cohesion: 0.40
Nodes (5): run_devnet_smoke, default, description, required, type

### Community 92 - "Community 92"
Cohesion: 0.40
Nodes (5): run_mainnet_discovery, default, description, required, type

### Community 94 - "Community 94"
Cohesion: 0.50
Nodes (4): env, GY_CLAIMS_ARTIFACT_NAME, GY_CLAIMS_PRODUCER_REPO, GY_CLAIMS_PRODUCER_WORKFLOW

### Community 95 - "Community 95"
Cohesion: 0.50
Nodes (4): producer_run_id, description, required, type

### Community 97 - "Community 97"
Cohesion: 0.67
Nodes (3): producer_identity, description, required

### Community 98 - "Community 98"
Cohesion: 0.67
Nodes (3): repository, type, url

### Community 99 - "Community 99"
Cohesion: 1.00
Nodes (3): mockGithub(), fetchImpl(), json()

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@solana/web3.js` connect `Community 22` to `Community 0`, `Community 1`, `Community 2`, `Community 4`, `Community 7`, `Community 8`, `Community 9`, `Community 11`, `Community 12`, `Community 16`, `Community 18`, `Community 20`, `Community 21`, `Community 24`, `Community 25`, `Community 26`, `Community 27`, `Community 31`, `Community 34`, `Community 36`, `Community 37`, `Community 39`, `Community 41`, `Community 47`, `Community 49`, `Community 51`, `Community 56`, `Community 58`, `Community 68`, `Community 79`?**
  _High betweenness centrality (0.129) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `runClaimsPublicationSequence()` (e.g. with `.createDraftRelease()` and `.createTagObject()`) actually correct?**
  _`runClaimsPublicationSequence()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.07890122735242548 - nodes in this community are weakly interconnected._
- **Why does `@graveyield/sdk` connect `Community 11` to `Community 0`, `Community 1`, `Community 2`, `Community 7`, `Community 8`, `Community 9`, `Community 12`, `Community 16`, `Community 18`, `Community 20`, `Community 21`, `Community 22`, `Community 24`, `Community 25`, `Community 26`, `Community 31`, `Community 34`, `Community 37`, `Community 39`, `Community 41`, `Community 42`, `Community 47`, `Community 49`, `Community 58`, `Community 68`, `Community 79`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.11904761904761904 - nodes in this community are weakly interconnected._
- **Why does `GitHubClaimsReleaseStore` connect `Community 17` to `Community 24`, `Community 10`, `Community 31`, `Community 55`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._
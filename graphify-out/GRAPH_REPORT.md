# Graph Report - grave-indexer  (2026-12-11)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1893 nodes · 4115 edges · 98 communities (89 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 56 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7c0b310a`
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
- `newStore()` --calls--> `GitHubClaimsReleaseStore`  [EXTRACTED]
  test/claimsRollbackGitHubAdapter.test.ts → src/claimsGitHubStore.ts
- `pointerFor()` --calls--> `buildStablePointer()`  [EXTRACTED]
  test/releaseOps.test.ts → src/snapshotPublication.ts
- `fixedOracleSigner()` --calls--> `publicKeyFingerprint()`  [EXTRACTED]
  test/evidencePathSnapshot.test.ts → src/sign.ts
- `TamperedServing` --inherits--> `InMemoryClaimsReleaseStore`  [EXTRACTED]
  test/claimsReview.test.ts → src/claimsPublication.ts

## Import Cycles
- None detected.

## Communities (98 total, 9 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.06
Nodes (54): ActionsArtifact, ActionsRun, assertVerifierIssuedClaimsHandoff(), CLAIMS_PRODUCER_ARTIFACT_NAME, ClaimsProducerExpectations, ClaimsProducerHandoffError, ClaimsProducerHandoffResult, crc32() (+46 more)

### Community 1 - "Community 1"
Cohesion: 0.07
Nodes (47): assertBase58Pubkey(), assertExactU64(), buildConsoleSnapshot(), buildSnapshotPool(), CONSOLE_SNAPSHOT_KEYS, ConsoleSnapshotFailure, deriveCriteria(), fail() (+39 more)

### Community 2 - "Community 2"
Cohesion: 0.08
Nodes (47): ALLOWED_ANCHOR_PROVENANCE_KEYS, ALLOWED_CONFIG_KEYS, ALLOWED_EVIDENCE_BINDING_KEYS, ALLOWED_FINAL_SUPPLY_REQUEST_KEYS, ALLOWED_GENESIS_KEYS, ALLOWED_GENESIS_REQUEST_KEYS, ALLOWED_INITIAL_SUPPLY_REQUEST_KEYS, ALLOWED_PAGE_REQUEST_KEYS (+39 more)

### Community 3 - "Community 3"
Cohesion: 0.07
Nodes (38): ActivityEvidence, ConsoleSnapshotMeta, ObservationWindow, EndpointKind, backoffDelayMs(), classifyJsonRpcError(), DEFAULT_BASE_DELAY_MS, DEFAULT_DEADLINE_MS (+30 more)

### Community 4 - "Community 4"
Cohesion: 0.08
Nodes (40): cli, here, result, ALLOWED_RPC_METHODS, assertLoopbackMockUrl(), classifyRaydiumV4Swap(), computeExactDeclineBps(), createReadOnlyRpcClient() (+32 more)

### Community 5 - "Community 5"
Cohesion: 0.05
Nodes (45): bin, grave-indexer, @solana/spl-token@^0.4.6, description, devDependencies, esbuild@^0.28.2, tsx@^4.19.0, @types/node@^24.19.2 (+37 more)

### Community 6 - "Community 6"
Cohesion: 0.07
Nodes (30): DEFAULT_DISCOVERY_STALENESS_SLOTS, DEFAULT_EVIDENCE_FRESHNESS_SLOTS, DEVNET_SCANNER_PROGRAM_ID, DEVNET_VAULT_PROGRAM_ID, intEnv(), loadPipelineConfig(), NS3_ACTIVITY_ORACLE, NS3_GOVERNANCE_AUTHORITY (+22 more)

### Community 7 - "Community 7"
Cohesion: 0.05
Nodes (42): concurrency, cancel-in-progress, group, CHECKOUT_SHA, GH_TOKEN, NEW_TAG_OBJECT_SHA, POINTER_JSON, PRIOR_COMMIT (+34 more)

### Community 8 - "Community 8"
Cohesion: 0.05
Nodes (40): concurrency, cancel-in-progress, group, defaults, if, runs-on, steps, run (+32 more)

### Community 9 - "Community 9"
Cohesion: 0.08
Nodes (32): CLAIMS_ARTIFACT_FORMAT_VERSION, CLAIMS_COMMITMENTS, CLAIMS_SINK_LEDGER_SCHEMA_VERSION, ClaimsArtifact, ClaimsArtifactError, ClaimsCommitment, compareOwners(), decode58() (+24 more)

### Community 10 - "Community 10"
Cohesion: 0.09
Nodes (24): CLAIMS_CHECKSUM_ASSET_NAME, CLAIMS_POINTER_KEYS, CLAIMS_POINTER_SCHEMA, CLAIMS_PUBLICATION_STEPS, CLAIMS_STABLE_REF, CLAIMS_VERSIONED_TAG_PATTERN, ClaimsPointerAssetDigest, ClaimsPublicationInput (+16 more)

### Community 11 - "Community 11"
Cohesion: 0.08
Nodes (20): ClaimsPublicationError, InMemoryClaimsReleaseStore, ownPinnedProducerMetadata(), capture(), refuse(), validateClaimsTrustedProducerEvidence(), bad(), expectationsFromArgs() (+12 more)

### Community 12 - "Community 12"
Cohesion: 0.15
Nodes (12): DEFAULT_GITHUB_API_BASE, DEFAULT_GITHUB_ASSETS_BASE, errText(), GitHubClaimsReleaseStore, GitHubStoreError, GitHubStoreOptions, MAX_API_JSON_BYTES, MAX_ASSET_BYTES (+4 more)

### Community 13 - "Community 13"
Cohesion: 0.11
Nodes (31): ConsoleSnapshotV2, PoolEnrichment, SNAPSHOT_THRESHOLD_FALLBACK, buildPublicationProvenance(), CHECKSUM_ASSET_NAME, PROVENANCE_ASSET_NAME, PUBLICATION_STEPS, SNAPSHOT_ASSET_NAME (+23 more)

### Community 14 - "Community 14"
Cohesion: 0.06
Nodes (30): concurrency, cancel-in-progress, group, description, required, type, name, runs-on (+22 more)

### Community 15 - "Community 15"
Cohesion: 0.07
Nodes (17): buildClaimsPointer(), ClaimsTrustedProducerEvidence, AMM, ConcurrentMove, FailOnceVerify, key(), MINT, mockGithub() (+9 more)

### Community 16 - "Community 16"
Cohesion: 0.09
Nodes (27): CLAIMS_REVALIDATION_ASSET_NAME, parseSplTokenAccountData(), validateRevalidationEvidenceBinding(), reject(), buildWorld(), addAccount(), fetchMock(), rpcError() (+19 more)

### Community 17 - "Community 17"
Cohesion: 0.13
Nodes (18): buildGroupedRequests(), DEFAULT_POOLS_PER_BATCH, extractPoolFacts(), fetchGroupedPoolReadOutcomes(), GroupedPoolReads, GroupedReadsRequest, READS_PER_POOL, batchEndpointKind() (+10 more)

### Community 18 - "Community 18"
Cohesion: 0.16
Nodes (24): buildEvidenceBundle(), buildEvidenceMessage(), EVIDENCE_SCHEMA_VERSION, EvidencePoolIdentity, MalformedEvidenceError, mustBeBase58Pubkey(), mustBeHex(), parseEvidenceBundle() (+16 more)

### Community 19 - "Community 19"
Cohesion: 0.12
Nodes (27): assetUrls(), VerifiedVersionedArtifacts, COMPLETENESS_STAGES, describeStableReferenceUpdate(), PUBLICATION_PROVENANCE_KEYS, PublicationContext, PublicationProvenance, STABLE_POINTER_ASSET_KEYS (+19 more)

### Community 20 - "Community 20"
Cohesion: 0.11
Nodes (25): ActivityIndexerOptions, configPdaOf(), DeploymentClassification, resolveDeploymentState(), checkProgram(), BuildEvidenceBundleInput, buildCustomPrecompileIx(), decodeCustomCode() (+17 more)

### Community 21 - "Community 21"
Cohesion: 0.13
Nodes (25): defaultFetchAsset(), defaultHttp(), FetchAssetImpl, fetchAssetOctetStream(), fetchAssetsFromRecord(), fetchAssetWithHeaders(), fetchReleaseRecord(), HttpImpl (+17 more)

### Community 22 - "Community 22"
Cohesion: 0.08
Nodes (11): CleanupResult, hasTokenEnv(), ReadbackBehavior, readbackBehaviorFor(), ReadbackInfo, RetrievalResult, runCleanup(), serverState() (+3 more)

### Community 23 - "Community 23"
Cohesion: 0.21
Nodes (24): cmdHealth(), cmdPublishSnapshot(), cmdVerifyPath(), cmdVerifySnapshot(), indexerGitHead(), invoked, main(), AssetScope (+16 more)

### Community 24 - "Community 24"
Cohesion: 0.12
Nodes (23): discoverRaydiumV4Pools(), DISCOVERY_SLICE, DiscoveryRun, DiscoveryRunStats, fetchProgramAccountsRaw(), parseV4AmmInfoSlice(), RawProgramAccount, SLICE_OFF (+15 more)

### Community 25 - "Community 25"
Cohesion: 0.11
Nodes (14): bundleToInput(), runVerifierLevelCases(), unavailableVerifierCases(), verifyMutation(), verifyWithJournal(), ReplayJournal, verifyAttestationSignature(), check() (+6 more)

### Community 26 - "Community 26"
Cohesion: 0.09
Nodes (19): MinimalHttpResponse, A, B, binaryResponse(), CapturedCall, discoveredRecord(), FakeState, fetcherFor() (+11 more)

### Community 27 - "Community 27"
Cohesion: 0.10
Nodes (20): claimsVersionedTag(), RollbackAuditEvent, AMM, buildFixture(), COMMIT_1, COMMIT_2, corrupt(), corruptArtifactOnNthDownload() (+12 more)

### Community 28 - "Community 28"
Cohesion: 0.09
Nodes (23): assertRevalidationEndpointIndependence(), CLAIMS_REVALIDATION_ASSET_NAME, EnumeratedTokenAccount, EnumerationRead, IndependentEntry, InitialSupplyRead, REVALIDATION_ENDPOINT_NOT_INDEPENDENT, REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE (+15 more)

### Community 29 - "Community 29"
Cohesion: 0.08
Nodes (24): permissions, runs-on, steps, concurrency, cancel-in-progress, group, GH_TOKEN, jobs (+16 more)

### Community 30 - "Community 30"
Cohesion: 0.19
Nodes (15): assertStableAdvanceAllowed(), assertStableReferenceServesVerifiedArtifact(), assertVersionedTagAvailable(), assertVersionedTagFormat(), buildStablePointer(), parseAssetDigest(), parseStablePointer(), PublicationStep (+7 more)

### Community 31 - "Community 31"
Cohesion: 0.17
Nodes (24): steps, steps, steps, steps, steps, id, if, name (+16 more)

### Community 32 - "Community 32"
Cohesion: 0.09
Nodes (22): name, runs-on, steps, concurrency, cancel-in-progress, group, jobs, build-and-test (+14 more)

### Community 33 - "Community 33"
Cohesion: 0.15
Nodes (16): GPA_V2_MAX_PAGE_LIMIT, GpaV2Page, resolvePaginationMode(), accountFingerprint(), AMM_INFO_SIZE, AMM_INFO_SLICE, buildAmmIdentity(), buildAmmInfoSlice() (+8 more)

### Community 34 - "Community 34"
Cohesion: 0.10
Nodes (21): concurrency, cancel-in-progress, group, jobs, verify, verify-stable, name, permissions (+13 more)

### Community 35 - "Community 35"
Cohesion: 0.13
Nodes (16): bs58@^6.0.0, bs58, classicDiscovery(), DiscoverOptions, buildM1WsolQuoteSideRpcFilter(), MemcmpFilter, mintMatchesM1WsolQuoteSideFilter(), RAYDIUM_V4_LAYOUT_SOURCE_COMMIT (+8 more)

### Community 36 - "Community 36"
Cohesion: 0.13
Nodes (20): CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME, parseProducerRunId(), parseWorkflowRunPath(), TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH, AMM, buildZip(), COMMIT, crc32() (+12 more)

### Community 37 - "Community 37"
Cohesion: 0.13
Nodes (15): CLAIMS_MANIFEST_ASSET_NAME, claimsTrustedProducerEvidenceFromHandoff(), cliCompositionInput(), COMMIT, MutatingUploadStore, PUBLICATION_WRITE_METHODS, composeCliStyle(), handoffFor() (+7 more)

### Community 38 - "Community 38"
Cohesion: 0.15
Nodes (15): EVIDENCE_FRESHNESS_MAX_AGE_MS, Candidate, deriveIncomplete(), deriveVerified(), failedSwap, failedTxCandidate(), FIXTURE_DIR, nonFinalizedCandidate() (+7 more)

### Community 39 - "Community 39"
Cohesion: 0.13
Nodes (13): Candidate, COIN_VAULT, failedSwap, FIXTURE_DIR, incompleteRpc(), PC_VAULT, POOL, ReducedFixture (+5 more)

### Community 40 - "Community 40"
Cohesion: 0.28
Nodes (11): ClaimsRevalidationError, ClaimsRevalidationRpcSource, decodeBase58(), exactKeys(), isSupportedCommitment(), nonEmptyString(), parseSinkLedger(), parseSplMintSupply() (+3 more)

### Community 41 - "Community 41"
Cohesion: 0.14
Nodes (5): cliSource, yml, SAFE_PASS_LINES, Workflow, GRAPH

### Community 42 - "Community 42"
Cohesion: 0.19
Nodes (11): cmdCollect(), cmdConsoleSnapshot(), writeJson(), governedConnection(), errorName(), HealthComponentId, HealthComponentReport, HealthRegistry (+3 more)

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
Cohesion: 0.26
Nodes (11): parseOracleSeedFromEnv(), parseOracleSeedFromFilePayload(), JournalEntry, ReplayCheckResult, generateDisposableOracleSigner(), oracleSignerFromSeed(), publicKeyFingerprint(), resolveOracleSigner() (+3 more)

### Community 48 - "Community 48"
Cohesion: 0.17
Nodes (8): CapturedBody, gpaFetch(), protocolConfigBytes(), RpcRequestBody, snapshotConfig(), stageRealBundle(), VerificationRpc, withEnv()

### Community 49 - "Community 49"
Cohesion: 0.17
Nodes (14): fixedOracleSigner(), freshState(), GOVERNANCE, installReadyWorld(), LOADER, MockAccount, MockState, programAccount() (+6 more)

### Community 50 - "Community 50"
Cohesion: 0.22
Nodes (12): dependencies, @graveyield/sdk@workspace:*, @solana/web3.js@^3.1.1, tweetnacl@^1.0.3, @graveyield/sdk, @solana/web3.js, tweetnacl, EvidenceBundle (+4 more)

### Community 51 - "Community 51"
Cohesion: 0.16
Nodes (13): ActivityEvidenceStatus, buildEvidence(), AttestationGateOptions, AttestationGateRejection, AttestationGateResult, CacheEntry, DEFAULT_ACTIVITY_TTL_MS, derivationKindFor() (+5 more)

### Community 52 - "Community 52"
Cohesion: 0.24
Nodes (4): cmdDiscover(), DiscoveredPoolRecord, IngestLedger, PaginatedDiscoveryRun

### Community 53 - "Community 53"
Cohesion: 0.13
Nodes (6): GOVERNED_RPC_METHODS, governorInFlight(), RateGovernorOptions, resetGovernors(), FakeConn, fakeConn()

### Community 54 - "Community 54"
Cohesion: 0.20
Nodes (13): assertAllowedWorkflowEndpoints(), assertExactTriggers(), assertLeastPrivilegePermissions(), blockAt(), childKeysAt(), ciYml, DEVNET_ONLY_ALLOWLIST, devnetYml (+5 more)

### Community 55 - "Community 55"
Cohesion: 0.13
Nodes (13): compilerOptions, outDir, rootDir, exclude, extends, include, ./vendor/protocol/tsconfig.base.json, compilerOptions (+5 more)

### Community 56 - "Community 56"
Cohesion: 0.16
Nodes (14): promote, new_tag_object_sha, previous_pointer_json, previous_versioned_tag, ref_mode, versioned_tag, if, name (+6 more)

### Community 57 - "Community 57"
Cohesion: 0.22
Nodes (10): IngestOutcome, IngestResult, IngestStatus, LedgerEntry, isProvenanceFresh(), Provenance, provenanceAgeSlots(), PUBLIC_RPC_HOSTNAMES (+2 more)

### Community 58 - "Community 58"
Cohesion: 0.16
Nodes (7): coinWsolPoolBytes(), eligiblePoolBytes(), HealthFile, MEMECOIN, RecordedCall, buildAmmInfo(), poolAccounts()

### Community 59 - "Community 59"
Cohesion: 0.22
Nodes (6): claimsRevalidationGate(), EvidenceBuilder, revalidateClaimsArtifact(), Args, main(), parseArgs()

### Community 60 - "Community 60"
Cohesion: 0.17
Nodes (5): gpaFetch(), poolAccountBytes(), runConsoleSnapshot(), snapshotConfig(), SnapshotRpc

### Community 61 - "Community 61"
Cohesion: 0.17
Nodes (12): GH_TOKEN, NEW_SHA, OLD_SHA, POINTER_JSON, PREV, PREV_POINTER, PREV_POINTER_JSON, PREV_TAG_OBJECT_SHA (+4 more)

### Community 63 - "Community 63"
Cohesion: 0.35
Nodes (3): MockGitHubServer, json(), respond()

### Community 64 - "Community 64"
Cohesion: 0.18
Nodes (11): CLAIMS_EXPECTED_POOL, CLAIMS_PRODUCER_IDENTITY, CLAIMS_PRODUCER_RUN_ID, CLAIMS_PRODUCER_VERSION, CLAIMS_SOURCE_COMMIT, GITHUB_JOB_STATUS, GY_CLAIMS_GITHUB_TOKEN, GY_CLAIMS_PRODUCER_GITHUB_TOKEN (+3 more)

### Community 65 - "Community 65"
Cohesion: 0.18
Nodes (11): description, required, expected_pool, producer_version, source_commit, workflow_dispatch, description, required (+3 more)

### Community 66 - "Community 66"
Cohesion: 0.18
Nodes (11): jobs, publish-claims-artifact, runs-on, steps, if, name, run, uses (+3 more)

### Community 67 - "Community 67"
Cohesion: 0.18
Nodes (11): default, description, required, enrich, max_pools, default, description, required (+3 more)

### Community 68 - "Community 68"
Cohesion: 0.18
Nodes (11): DATA_DIR, DEVNET_RPC_URL, DISCOVERY_RPC_URL, ENRICH, MAX_POOLS, env, if, name (+3 more)

### Community 69 - "Community 69"
Cohesion: 0.27
Nodes (11): steps, steps, if, name, run, shell, uses, with (+3 more)

### Community 70 - "Community 70"
Cohesion: 0.20
Nodes (3): ActivityIndexerLive, indexer(), RunOpts

### Community 71 - "Community 71"
Cohesion: 0.20
Nodes (3): CountingRpc, FakeRpc, poolAccountBytes()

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

### Community 81 - "Community 81"
Cohesion: 0.43
Nodes (5): assertExactTriggers(), blockAt(), childKeysAt(), stripComments(), yml

### Community 82 - "Community 82"
Cohesion: 0.33
Nodes (6): rollback, if, name, needs, permissions, runs-on

### Community 83 - "Community 83"
Cohesion: 0.33
Nodes (6): env, if, name, runs-on, DEVNET_RPC_URL, devnet-evidence-path

### Community 84 - "Community 84"
Cohesion: 0.33
Nodes (6): MAINNET_RPC_URL, mainnet-discovery, env, if, name, runs-on

### Community 86 - "Community 86"
Cohesion: 0.40
Nodes (5): release, if, name, needs, runs-on

### Community 87 - "Community 87"
Cohesion: 0.40
Nodes (5): CONFIRM_INPUT, DATA_DIR, DISCOVERY_RPC_URL, MAX_POOLS_PER_SCAN, env

### Community 88 - "Community 88"
Cohesion: 0.40
Nodes (5): run_devnet_smoke, default, description, required, type

### Community 89 - "Community 89"
Cohesion: 0.40
Nodes (5): run_mainnet_discovery, default, description, required, type

### Community 91 - "Community 91"
Cohesion: 0.50
Nodes (4): env, GY_CLAIMS_ARTIFACT_NAME, GY_CLAIMS_PRODUCER_REPO, GY_CLAIMS_PRODUCER_WORKFLOW

### Community 92 - "Community 92"
Cohesion: 0.50
Nodes (4): producer_run_id, description, required, type

### Community 93 - "Community 93"
Cohesion: 0.50
Nodes (4): RevalidateOptions, PaginatedDiscoveryOptions, BatchCallOptions, RpcTransportOptions

### Community 95 - "Community 95"
Cohesion: 0.67
Nodes (3): producer_identity, description, required

## Knowledge Gaps
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@solana/web3.js` connect `Community 50` to `Community 0`, `Community 1`, `Community 4`, `Community 5`, `Community 6`, `Community 9`, `Community 13`, `Community 15`, `Community 16`, `Community 17`, `Community 18`, `Community 19`, `Community 20`, `Community 23`, `Community 24`, `Community 25`, `Community 26`, `Community 27`, `Community 28`, `Community 33`, `Community 35`, `Community 36`, `Community 38`, `Community 39`, `Community 47`, `Community 48`, `Community 49`, `Community 51`, `Community 53`, `Community 57`, `Community 58`?**
  _High betweenness centrality (0.111) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `runClaimsPublicationSequence()` (e.g. with `.createDraftRelease()` and `.createTagObject()`) actually correct?**
  _`runClaimsPublicationSequence()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.06490384615384616 - nodes in this community are weakly interconnected._
- **Why does `@graveyield/sdk` connect `Community 50` to `Community 0`, `Community 1`, `Community 5`, `Community 6`, `Community 9`, `Community 13`, `Community 15`, `Community 16`, `Community 18`, `Community 19`, `Community 20`, `Community 23`, `Community 24`, `Community 25`, `Community 26`, `Community 27`, `Community 33`, `Community 35`, `Community 36`, `Community 38`, `Community 39`, `Community 47`, `Community 48`, `Community 49`, `Community 51`, `Community 58`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.0701344243132671 - nodes in this community are weakly interconnected._
- **Why does `ClaimsPublicationError` connect `Community 11` to `Community 0`, `Community 37`, `Community 9`, `Community 10`, `Community 12`, `Community 15`, `Community 16`, `Community 28`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.08 - nodes in this community are weakly interconnected._
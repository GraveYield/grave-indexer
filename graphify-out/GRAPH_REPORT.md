# Graph Report - grave-indexer  (2026-12-11)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1820 nodes · 3980 edges · 97 communities (89 shown, 8 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 56 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ceaea7df`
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
- `pointerFor()` --calls--> `buildStablePointer()`  [EXTRACTED]
  test/releaseOps.test.ts → src/snapshotPublication.ts
- `fixedOracleSigner()` --calls--> `publicKeyFingerprint()`  [EXTRACTED]
  test/evidencePathSnapshot.test.ts → src/sign.ts
- `indexer()` --calls--> `ActivityIndexerLive`  [EXTRACTED]
  test/activityLive.test.ts → src/activityLive.ts
- `realIndexer()` --calls--> `ActivityIndexerLive`  [EXTRACTED]
  test/consoleSnapshotC1.test.ts → src/activityLive.ts

## Import Cycles
- None detected.

## Communities (97 total, 8 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (52): revalidationGateFromEnv(), assertRevalidationEndpointIndependence(), CLAIMS_REVALIDATION_ASSET_NAME, CLAIMS_REVALIDATION_SCHEMA, ClaimsRevalidationError, claimsRevalidationGate(), ClaimsRevalidationRpcSource, compareBytes() (+44 more)

### Community 1 - "Community 1"
Cohesion: 0.07
Nodes (48): ActionsArtifact, ActionsRun, assertVerifierIssuedClaimsHandoff(), CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME, ClaimsProducerExpectations, ClaimsProducerHandoffError, crc32(), CRC32_TABLE (+40 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (40): GOVERNED_RPC_METHODS, acquireSlot(), backoffDelayMs(), claimIssuance(), classifyJsonRpcError(), DEFAULT_BASE_DELAY_MS, DEFAULT_DEADLINE_MS, DEFAULT_MAX_ATTEMPTS (+32 more)

### Community 3 - "Community 3"
Cohesion: 0.11
Nodes (45): cmdHealth(), cmdVerifyPath(), cmdVerifySnapshot(), invoked, main(), intEnv(), loadPipelineConfig(), AssetScope (+37 more)

### Community 4 - "Community 4"
Cohesion: 0.09
Nodes (46): assetUrls(), StablePointerResolution, VerifiedVersionedArtifacts, assertStableAdvanceAllowed(), assertStableReferenceServesVerifiedArtifact(), assertVersionedTagAvailable(), assertVersionedTagFormat(), buildStablePointer() (+38 more)

### Community 5 - "Community 5"
Cohesion: 0.07
Nodes (30): DEFAULT_DISCOVERY_STALENESS_SLOTS, DEFAULT_EVIDENCE_FRESHNESS_SLOTS, DEVNET_SCANNER_PROGRAM_ID, DEVNET_VAULT_PROGRAM_ID, NS3_ACTIVITY_ORACLE, NS3_GOVERNANCE_AUTHORITY, NS3_LAUNCH_PRICE_ORACLE, SLOTHASHES_WINDOW_SLOTS (+22 more)

### Community 6 - "Community 6"
Cohesion: 0.05
Nodes (42): concurrency, cancel-in-progress, group, CHECKOUT_SHA, GH_TOKEN, NEW_TAG_OBJECT_SHA, POINTER_JSON, PRIOR_COMMIT (+34 more)

### Community 7 - "Community 7"
Cohesion: 0.05
Nodes (40): concurrency, cancel-in-progress, group, defaults, if, runs-on, steps, run (+32 more)

### Community 8 - "Community 8"
Cohesion: 0.08
Nodes (31): CLAIMS_ARTIFACT_FORMAT_VERSION, CLAIMS_COMMITMENTS, CLAIMS_SINK_LEDGER_SCHEMA_VERSION, ClaimsArtifact, ClaimsArtifactError, ClaimsCommitment, compareOwners(), decode58() (+23 more)

### Community 9 - "Community 9"
Cohesion: 0.07
Nodes (17): ClaimsPublicationError, InMemoryClaimsReleaseStore, ownPinnedProducerMetadata(), capture(), refuse(), validateClaimsTrustedProducerEvidence(), bad(), assertZeroPublicationSideEffects() (+9 more)

### Community 10 - "Community 10"
Cohesion: 0.10
Nodes (20): CLAIMS_CHECKSUM_ASSET_NAME, CLAIMS_POINTER_KEYS, CLAIMS_POINTER_SCHEMA, CLAIMS_PUBLICATION_STEPS, CLAIMS_VERSIONED_TAG_PATTERN, ClaimsPointerAssetDigest, ClaimsPublicationStep, ClaimsReleaseStore (+12 more)

### Community 11 - "Community 11"
Cohesion: 0.09
Nodes (30): classicDiscovery(), discoverRaydiumV4Pools(), DISCOVERY_SLICE, DiscoveryRun, DiscoveryRunStats, fetchProgramAccountsRaw(), parseV4AmmInfoSlice(), RawProgramAccount (+22 more)

### Community 12 - "Community 12"
Cohesion: 0.09
Nodes (15): InMemoryReleaseStore, readStablePointerAt(), ReleaseStore, runPublicationSequence(), assertStableServesCompleteArtifact(), checksumLineFor(), discoveredRecord(), enrichment() (+7 more)

### Community 13 - "Community 13"
Cohesion: 0.09
Nodes (27): CLAIMS_REVALIDATION_ASSET_NAME, ClaimsSequenceResult, ClaimsRevalidationEvidence, validateRevalidationEvidenceBinding(), buildWorld(), addAccount(), fetchMock(), rpcError() (+19 more)

### Community 14 - "Community 14"
Cohesion: 0.15
Nodes (12): DEFAULT_GITHUB_API_BASE, DEFAULT_GITHUB_ASSETS_BASE, errText(), GitHubClaimsReleaseStore, GitHubStoreError, GitHubStoreOptions, MAX_API_JSON_BYTES, MAX_ASSET_BYTES (+4 more)

### Community 15 - "Community 15"
Cohesion: 0.11
Nodes (21): RevalidateOptions, buildGroupedRequests(), DEFAULT_POOLS_PER_BATCH, extractPoolFacts(), fetchGroupedPoolReadOutcomes(), GroupedPoolReads, GroupedReadsRequest, READS_PER_POOL (+13 more)

### Community 16 - "Community 16"
Cohesion: 0.06
Nodes (30): concurrency, cancel-in-progress, group, description, required, type, name, runs-on (+22 more)

### Community 17 - "Community 17"
Cohesion: 0.09
Nodes (25): tweetnacl, DeploymentClassification, buildCustomPrecompileIx(), bundleToInput(), decodeCustomCode(), walk(), deploymentNotReadyReason(), EvidencePathCaseReport (+17 more)

### Community 18 - "Community 18"
Cohesion: 0.07
Nodes (12): CleanupResult, hasTokenEnv(), ReadbackBehavior, readbackBehaviorFor(), ReadbackInfo, RetrievalResult, runCleanup(), runDownstreamRollback() (+4 more)

### Community 19 - "Community 19"
Cohesion: 0.09
Nodes (16): Candidate, COIN_VAULT, CountingRpc, failedSwap, FakeRpc, FIXTURE_DIR, incompleteRpc(), PC_VAULT (+8 more)

### Community 20 - "Community 20"
Cohesion: 0.10
Nodes (18): TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH, buildClaimsPointer(), claimsTrustedProducerEvidenceFromHandoff(), cliCompositionInput(), composeCliStyle(), AMM, FailOnceVerify, handoffFor() (+10 more)

### Community 21 - "Community 21"
Cohesion: 0.14
Nodes (23): assertBase58Pubkey(), assertExactU64(), buildConsoleSnapshot(), buildSnapshotPool(), CONSOLE_SNAPSHOT_KEYS, ConsoleSnapshotFailure, ConsoleSnapshotV2, deriveCriteria() (+15 more)

### Community 22 - "Community 22"
Cohesion: 0.09
Nodes (19): MinimalHttpResponse, A, B, binaryResponse(), CapturedCall, discoveredRecord(), FakeState, fetcherFor() (+11 more)

### Community 23 - "Community 23"
Cohesion: 0.08
Nodes (24): permissions, runs-on, steps, concurrency, cancel-in-progress, group, GH_TOKEN, jobs (+16 more)

### Community 24 - "Community 24"
Cohesion: 0.14
Nodes (19): fetchVerifiedClaimsArtifact(), COMMIT, mintHarnessHandoff(), PUBLICATION_WRITE_METHODS, canonicalValidArtifactBytes(), crc32(), FIXTURE_ARTIFACT_ID, FIXTURE_RUN_ID (+11 more)

### Community 25 - "Community 25"
Cohesion: 0.16
Nodes (10): cmdCollect(), cmdConsoleSnapshot(), cmdDiscover(), indexerGitHead(), writeJson(), DiscoveredPoolRecord, governedConnection(), HealthRegistry (+2 more)

### Community 26 - "Community 26"
Cohesion: 0.17
Nodes (24): steps, steps, steps, steps, steps, id, if, name (+16 more)

### Community 27 - "Community 27"
Cohesion: 0.11
Nodes (19): CLAIMS_STABLE_REF, RollbackAuditEvent, AMM, buildFixture(), COMMIT_1, COMMIT_2, corrupt(), corruptArtifactOnNthDownload() (+11 more)

### Community 28 - "Community 28"
Cohesion: 0.12
Nodes (19): EVIDENCE_FRESHNESS_MAX_AGE_MS, Candidate, deriveIncomplete(), deriveVerified(), failedSwap, failedTxCandidate(), FIXTURE_DIR, gpaFetch() (+11 more)

### Community 29 - "Community 29"
Cohesion: 0.13
Nodes (13): recomputeBundleMessage(), JournalEntry, ReplayCheckResult, ReplayJournal, verifyAttestationSignature(), check(), finish(), ON_CHAIN (+5 more)

### Community 30 - "Community 30"
Cohesion: 0.09
Nodes (22): name, runs-on, steps, concurrency, cancel-in-progress, group, jobs, build-and-test (+14 more)

### Community 31 - "Community 31"
Cohesion: 0.15
Nodes (22): ALLOWED_RPC_METHODS, assertLoopbackMockUrl(), classifyRaydiumV4Swap(), computeExactDeclineBps(), createReadOnlyRpcClient(), call(), decodeAmmInfo(), FISHIN_WSOL_CANDIDATE (+14 more)

### Community 32 - "Community 32"
Cohesion: 0.10
Nodes (21): concurrency, cancel-in-progress, group, jobs, verify, verify-stable, name, permissions (+13 more)

### Community 33 - "Community 33"
Cohesion: 0.15
Nodes (15): D1_CONSTANTS, findProgramAddressSync(), verifyDetachedManifest(), buildMockAmmInfoBase64(), buildMockTokenAccount(), buildMockTx(), buildMockUncxLock(), createDefaultMockState() (+7 more)

### Community 34 - "Community 34"
Cohesion: 0.15
Nodes (13): bs58, buildM1WsolQuoteSideRpcFilter(), MemcmpFilter, mintMatchesM1WsolQuoteSideFilter(), RAYDIUM_V4_LAYOUT_SOURCE_COMMIT, RAYDIUM_V4_LAYOUT_SOURCE_URL, RAYDIUM_V4_PC_MINT_OFFSET, WSOL_MEMCMP_BYTES (+5 more)

### Community 35 - "Community 35"
Cohesion: 0.22
Nodes (14): @graveyield/sdk, @solana/web3.js, EVIDENCE_SCHEMA_VERSION, EvidenceBundle, EvidencePoolIdentity, MalformedEvidenceError, mustBeBase58Pubkey(), mustBeHex() (+6 more)

### Community 36 - "Community 36"
Cohesion: 0.22
Nodes (15): buildEvidenceBundle(), buildEvidenceMessage(), signAttestationMessage(), AMM, canonicalBundle(), SCANNER, testOracle(), AMM (+7 more)

### Community 37 - "Community 37"
Cohesion: 0.14
Nodes (12): base58OrNull(), evaluateM1Sourcing(), M1SourcingAccepted, M1SourcingError, M1SourcingOrientation, M1SourcingRejected, M1SourcingRejectionReason, M1SourcingVerdict (+4 more)

### Community 38 - "Community 38"
Cohesion: 0.13
Nodes (9): CLAIMS_ARTIFACT_ASSET_NAME, CLAIMS_MANIFEST_ASSET_NAME, COMMIT, MutatingUploadStore, PUBLICATION_WRITE_METHODS, offlineGithubFetch, OfflineGithubFetchState, state (+1 more)

### Community 39 - "Community 39"
Cohesion: 0.15
Nodes (14): CLAIMS_PRODUCER_ARTIFACT_NAME, ClaimsProducerHandoffResult, DEFAULT_CLAIMS_PRODUCER_REPO, PINNED_CLAIMS_PRODUCER_IDENTITY, TRUSTED_CLAIMS_PRODUCER_REPO, TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME, ClaimsPublicationInput, Args (+6 more)

### Community 40 - "Community 40"
Cohesion: 0.26
Nodes (15): bool(), ConsoleSnapshotParseError, criterionState(), exactKeys(), int(), isObj(), noUnknownKeys(), num() (+7 more)

### Community 41 - "Community 41"
Cohesion: 0.16
Nodes (10): CapturedBody, gpaFetch(), protocolConfigBytes(), rebuildProvenanceOver(), RpcRequestBody, snapshotConfig(), stageRealBundle(), VerificationRpc (+2 more)

### Community 42 - "Community 42"
Cohesion: 0.16
Nodes (3): FaultyReleaseStore, RefRacer, TwoOfThreeStore

### Community 43 - "Community 43"
Cohesion: 0.12
Nodes (15): npm-security, applies-to, patterns, day, interval, time, timezone, updates (+7 more)

### Community 44 - "Community 44"
Cohesion: 0.16
Nodes (16): CHECKOUT_SHA, REPO, STABLE_REF, publish, env, env, if, name (+8 more)

### Community 45 - "Community 45"
Cohesion: 0.16
Nodes (8): cliSource, yml, GRAPH, assertExactTriggers(), blockAt(), childKeysAt(), stripComments(), yml

### Community 46 - "Community 46"
Cohesion: 0.15
Nodes (14): ActivityEvidenceStatus, buildEvidence(), ActivityIndexerOptions, AttestationGateOptions, AttestationGateRejection, AttestationGateResult, CacheEntry, DEFAULT_ACTIVITY_TTL_MS (+6 more)

### Community 47 - "Community 47"
Cohesion: 0.16
Nodes (13): ActivityEvidence, ConsoleSnapshotMeta, DiscoverOptions, BuildEvidenceBundleInput, ObservationWindow, Cluster, EndpointKind, JsonRpcPermanentError (+5 more)

### Community 48 - "Community 48"
Cohesion: 0.24
Nodes (15): cmdPublishSnapshot(), buildPublicationProvenance(), findCompletenessFailures(), snapshotSha256(), versionedTagName(), discoveredRecord(), enrichment(), main() (+7 more)

### Community 49 - "Community 49"
Cohesion: 0.17
Nodes (14): fixedOracleSigner(), freshState(), GOVERNANCE, installReadyWorld(), LOADER, MockAccount, MockState, programAccount() (+6 more)

### Community 50 - "Community 50"
Cohesion: 0.13
Nodes (15): scripts, build, build:sdk, bundle:release-ops, claims:publish, claims:revalidate, cli, collect (+7 more)

### Community 51 - "Community 51"
Cohesion: 0.21
Nodes (12): accountFingerprint(), coinWsolPoolBytes(), eligiblePoolBytes(), buildAmmIdentity(), buildAmmInfo(), synth(), WSOL_MINT, makeRecord() (+4 more)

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
Cohesion: 0.32
Nodes (11): parseOracleSeedFromEnv(), parseOracleSeedFromFilePayload(), generateDisposableOracleSigner(), oracleSignerFromSeed(), publicKeyFingerprint(), resolveOracleSigner(), resolvePayerKeypair(), signLaunchPriceMessage() (+3 more)

### Community 56 - "Community 56"
Cohesion: 0.22
Nodes (10): IngestOutcome, IngestResult, IngestStatus, LedgerEntry, isProvenanceFresh(), Provenance, provenanceAgeSlots(), PUBLIC_RPC_HOSTNAMES (+2 more)

### Community 57 - "Community 57"
Cohesion: 0.17
Nodes (12): GH_TOKEN, NEW_SHA, OLD_SHA, POINTER_JSON, PREV, PREV_POINTER, PREV_POINTER_JSON, PREV_TAG_OBJECT_SHA (+4 more)

### Community 58 - "Community 58"
Cohesion: 0.35
Nodes (3): MockGitHubServer, json(), respond()

### Community 59 - "Community 59"
Cohesion: 0.18
Nodes (11): CLAIMS_EXPECTED_POOL, CLAIMS_PRODUCER_IDENTITY, CLAIMS_PRODUCER_RUN_ID, CLAIMS_PRODUCER_VERSION, CLAIMS_SOURCE_COMMIT, GITHUB_JOB_STATUS, GY_CLAIMS_GITHUB_TOKEN, GY_CLAIMS_PRODUCER_GITHUB_TOKEN (+3 more)

### Community 60 - "Community 60"
Cohesion: 0.18
Nodes (11): description, required, expected_pool, producer_version, source_commit, workflow_dispatch, description, required (+3 more)

### Community 61 - "Community 61"
Cohesion: 0.18
Nodes (11): jobs, publish-claims-artifact, runs-on, steps, if, name, run, uses (+3 more)

### Community 62 - "Community 62"
Cohesion: 0.18
Nodes (11): default, description, required, enrich, max_pools, default, description, required (+3 more)

### Community 63 - "Community 63"
Cohesion: 0.18
Nodes (11): DATA_DIR, DEVNET_RPC_URL, DISCOVERY_RPC_URL, ENRICH, MAX_POOLS, env, if, name (+3 more)

### Community 64 - "Community 64"
Cohesion: 0.27
Nodes (11): steps, steps, if, name, run, shell, uses, with (+3 more)

### Community 65 - "Community 65"
Cohesion: 0.18
Nodes (10): bin, grave-indexer, description, engines, node, license, name, private (+2 more)

### Community 66 - "Community 66"
Cohesion: 0.18
Nodes (4): PipelineConfig, HealthFile, MEMECOIN, RecordedCall

### Community 67 - "Community 67"
Cohesion: 0.20
Nodes (3): ActivityIndexerLive, indexer(), RunOpts

### Community 68 - "Community 68"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild@^0.28.2, tsx@^4.19.0, @types/node@^24.19.2, typescript@^5.6.0, esbuild, tsx, @types/node (+1 more)

### Community 70 - "Community 70"
Cohesion: 0.25
Nodes (7): concurrency, cancel-in-progress, group, name, on, permissions, contents

### Community 71 - "Community 71"
Cohesion: 0.25
Nodes (8): verify-versioned, build_previous_versioned_tag, pointer_json, if, name, needs, outputs, runs-on

### Community 72 - "Community 72"
Cohesion: 0.25
Nodes (7): concurrency, cancel-in-progress, group, jobs, name, permissions, contents

### Community 75 - "Community 75"
Cohesion: 0.29
Nodes (7): description, required, type, confirm_authorized_smoke, on, workflow_dispatch, inputs

### Community 76 - "Community 76"
Cohesion: 0.29
Nodes (7): dependencies, bs58@^6.0.0, @graveyield/sdk@workspace:*, @solana/spl-token@^0.4.6, @solana/web3.js@^3.1.1, tweetnacl@^1.0.3, @solana/spl-token

### Community 77 - "Community 77"
Cohesion: 0.29
Nodes (6): errorName(), HealthComponentId, HealthComponentReport, HealthRegistryOptions, HealthSnapshot, HealthStatus

### Community 79 - "Community 79"
Cohesion: 0.33
Nodes (3): cli, here, result

### Community 80 - "Community 80"
Cohesion: 0.33
Nodes (6): rollback, if, name, needs, permissions, runs-on

### Community 81 - "Community 81"
Cohesion: 0.33
Nodes (6): env, if, name, runs-on, DEVNET_RPC_URL, devnet-evidence-path

### Community 82 - "Community 82"
Cohesion: 0.33
Nodes (6): MAINNET_RPC_URL, mainnet-discovery, env, if, name, runs-on

### Community 83 - "Community 83"
Cohesion: 0.33
Nodes (6): @solana/web3.js, @types/bn.js, @types/node, ws, pnpm, overrides

### Community 85 - "Community 85"
Cohesion: 0.40
Nodes (5): release, if, name, needs, runs-on

### Community 86 - "Community 86"
Cohesion: 0.40
Nodes (5): CONFIRM_INPUT, DATA_DIR, DISCOVERY_RPC_URL, MAX_POOLS_PER_SCAN, env

### Community 87 - "Community 87"
Cohesion: 0.40
Nodes (5): run_devnet_smoke, default, description, required, type

### Community 88 - "Community 88"
Cohesion: 0.40
Nodes (5): run_mainnet_discovery, default, description, required, type

### Community 90 - "Community 90"
Cohesion: 0.50
Nodes (4): env, GY_CLAIMS_ARTIFACT_NAME, GY_CLAIMS_PRODUCER_REPO, GY_CLAIMS_PRODUCER_WORKFLOW

### Community 91 - "Community 91"
Cohesion: 0.50
Nodes (4): producer_run_id, description, required, type

### Community 93 - "Community 93"
Cohesion: 0.67
Nodes (3): producer_identity, description, required

### Community 94 - "Community 94"
Cohesion: 0.67
Nodes (3): repository, type, url

### Community 95 - "Community 95"
Cohesion: 1.00
Nodes (3): mockGithub(), fetchImpl(), json()

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@solana/web3.js` connect `Community 35` to `Community 0`, `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 8`, `Community 11`, `Community 12`, `Community 13`, `Community 15`, `Community 17`, `Community 19`, `Community 20`, `Community 21`, `Community 22`, `Community 24`, `Community 27`, `Community 28`, `Community 29`, `Community 31`, `Community 33`, `Community 34`, `Community 36`, `Community 37`, `Community 41`, `Community 46`, `Community 48`, `Community 49`, `Community 51`, `Community 55`, `Community 56`, `Community 65`, `Community 66`, `Community 76`?**
  _High betweenness centrality (0.123) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `runClaimsPublicationSequence()` (e.g. with `.createDraftRelease()` and `.createTagObject()`) actually correct?**
  _`runClaimsPublicationSequence()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05126452494873548 - nodes in this community are weakly interconnected._
- **Why does `@graveyield/sdk` connect `Community 35` to `Community 1`, `Community 3`, `Community 4`, `Community 5`, `Community 8`, `Community 11`, `Community 12`, `Community 13`, `Community 17`, `Community 19`, `Community 20`, `Community 21`, `Community 22`, `Community 24`, `Community 27`, `Community 28`, `Community 29`, `Community 34`, `Community 36`, `Community 37`, `Community 40`, `Community 41`, `Community 46`, `Community 48`, `Community 49`, `Community 55`, `Community 65`, `Community 66`, `Community 76`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.07127882599580712 - nodes in this community are weakly interconnected._
- **Why does `runClaimsPublicationSequence()` connect `Community 10` to `Community 1`, `Community 38`, `Community 39`, `Community 8`, `Community 9`, `Community 13`, `Community 20`, `Community 24`, `Community 27`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.0693815987933635 - nodes in this community are weakly interconnected._
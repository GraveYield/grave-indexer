// SPDX-License-Identifier: Apache-2.0
//
// grave-indexer CLI — the operational entry points:
//
//   discover      — enumerate Raydium V4 pools on the discovery cluster,
//                   ingest into the durable ledger, write a summary +
//                   health snapshot (reproducible: deterministic order,
//                   provenance + fingerprints on every record)
//   verify-path   — run the full evidence-path verification matrix
//                   against the deployed devnet GraveScanner
//   health        — print the latest health snapshot from the data dir

import { mkdirSync, readFileSync, writeFileSync, existsSync, openSync, fsyncSync, closeSync, renameSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";
import { Connection, PublicKey } from "@solana/web3.js";
import { fetchV4Pool, decodeScannerProtocolConfig, RAYDIUM_V4_PROGRAM_ID } from "@graveyield/sdk";

import { loadPipelineConfig, type PipelineConfig } from "./config.js";
import { discoverRaydiumV4Pools, type DiscoveryRun } from "./discovery.js";
import type { DiscoveredPoolRecord } from "./discovery.js";
import { IngestLedger } from "./ingest.js";
import { HealthRegistry } from "./health.js";
import {
  ActivityIndexerLive,
  DEFAULT_ACTIVITY_TTL_MS,
  evaluateAttestationGate,
} from "./activityLive.js";
import { runEvidencePathVerification } from "./evidencePath.js";
import { issueEvidenceBundle } from "./issue.js";
import { verifyEvidenceBundle, summarizeVerifyResult } from "./verify.js";
import { ReplayJournal } from "./journal.js";
import { generateDisposableOracleSigner, resolveOracleSigner, publicKeyFingerprint } from "./sign.js";
import { parseConsoleSnapshot } from "./consoleSnapshotParse.js";
import {
  buildPublicationProvenance,
  verifySnapshotIntegrity,
  verifyPublicationCompleteness,
  findCompletenessFailures,
  versionedTagName,
  snapshotSha256,
  SNAPSHOT_ASSET_NAME,
  PROVENANCE_ASSET_NAME,
  CHECKSUM_ASSET_NAME,
  type PublicationProvenance,
} from "./snapshotPublication.js";
import {
  buildConsoleSnapshot,
  CONSOLE_SNAPSHOT_SCHEMA_VERSION,
  type ConsoleSnapshotFailure,
  type PoolEnrichment,
  type SnapshotThresholds,
} from "./consoleSnapshot.js";
import type { PageLedgerEntry } from "./paginatedDiscovery.js";
import { evaluateM1Sourcing, assertM1Sourcing } from "./m1Sourcing.js";
import { buildM1WsolQuoteSideRpcFilter } from "./m1SourcingFilter.js";
import { endpointKindFor, type Cluster, type DestinationCluster } from "./provenance.js";
import { governed, mapWithConcurrency } from "./rpcTransport.js";
import { governedConnection } from "./governedConnection.js";
import {
  extractPoolFacts,
  fetchGroupedPoolReadOutcomes,
  DEFAULT_POOLS_PER_BATCH,
} from "./enrichBatch.js";
import {
  discoverRaydiumV4PoolsPaginated,
  probePaginationCapability,
  resolvePaginationMode,
  type PaginatedDiscoveryRun,
} from "./paginatedDiscovery.js";
import {
  ReleaseOpsError,
  authedHttp,
  resolveLatestRelease,
  verifyReleaseAssetSet,
  type AssetScope,
} from "./releaseOps.js";
// The GitHub-facing command implementations live in the standalone
// release-ops entry (src/releaseOpsCli.ts) so the privileged publication
// job can run a ZERO-DEPENDENCY bundle of exactly that graph — the full
// indexer CLI graph (web3, RPC transports, signing) must never be pulled
// into the write-token execution boundary. cli.ts re-exports the command
// functions so the behavioral tests keep driving the same entry points.
import {
  cmdReleaseLatest,
  cmdStablePointerBuild,
  cmdStablePointerCurrent,
  cmdVerifyLocalReleaseAssets,
  cmdVerifyReleaseAssets,
  cmdVerifyStable,
} from "./releaseOpsCli.js";

export { cmdReleaseLatest, cmdStablePointerBuild, cmdStablePointerCurrent, cmdVerifyLocalReleaseAssets, cmdVerifyReleaseAssets, cmdVerifyStable };

const LEDGER_FILE = "ingest-ledger.jsonl";
const SUMMARY_FILE = "discovery-summary.json";
const REPORT_FILE = "verify-path-report.json";
const HEALTH_FILE = "health-snapshot.json";

/** Evidence freshness policy shared by BOTH evidence-consuming paths
 *  (IMPL-001 Correction 002 §2, and the C1 unification): a last-swap
 *  derivation older than this is rejected as stale — by the shared
 *  `evaluateAttestationGate` on the collect/attestation path AND by the
 *  same gate on the C1 console-snapshot path. The bound is the
 *  established activity-cache TTL (`DEFAULT_ACTIVITY_TTL_MS`); no
 *  separate TTL is defined for C1.
 *
 *  Deliberately DISTINCT from two neighbouring concepts:
 *    * CACHE RETENTION — how long a definitive result stays in the
 *      indexer's TTL cache. The same constant, but a different concept:
 *      retention governs when a re-derivation happens; freshness governs
 *      whether a record may be used at all.
 *    * ARTIFACT freshness — the console snapshot's `--max-age-hours`
 *      budget (default 24 h) after which the console must label the
 *      rendered artifact stale. That budget applies to the artifact as a
 *      whole and can never admit evidence the evidence-freshness policy
 *      rejects.
 *  Diagnostic evidence (last-known definitive records retained across an
 *  incomplete refresh) carries its ORIGINAL derivation timestamp, so it
 *  ages out under this policy exactly like any other record — it cannot
 *  bypass freshness validation on either path.
 *
 *  Exported so tests can pin the single shared threshold (no new TTL, and
 *  the exact same bound on the collect and C1 paths). */
export const EVIDENCE_FRESHNESS_MAX_AGE_MS = DEFAULT_ACTIVITY_TTL_MS;

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8" });
}

/** `discover` — run one discovery cycle and persist ledger + summary. */
export async function cmdDiscover(config: PipelineConfig): Promise<number> {
  const health = new HealthRegistry();
  const connection = new Connection(config.discoveryRpcUrl, "confirmed");
  mkdirSync(config.dataDir, { recursive: true });

  const t0 = Date.now();
  try {
    const run = await discoverRaydiumV4Pools(connection, {
      cluster: config.discoveryCluster,
      rpcUrl: config.discoveryRpcUrl,
      maxPools: config.maxPoolsPerScan,
    });
    health.recordSuccess("rpc-discovery", Date.now() - t0);
    health.recordSuccess("discovery", run.stats.durationMs);

    const ingestT0 = Date.now();
    const ledger = new IngestLedger();
    const ledgerPath = join(config.dataDir, LEDGER_FILE);
    // Reload any prior ledger for cross-cycle dedupe.
    const prior = new IngestLedger();
    if (existsSync(ledgerPath)) {
      const loaded = IngestLedger.fromJSONL(readFileSync(ledgerPath, "utf8"));
      for (const entry of loaded.list()) prior.adopt(entry);
    }
    const result = prior.ingestBatch(run.records, Date.now());
    health.recordSuccess("ingest", Date.now() - ingestT0);

    const currentSlot = run.stats.slotUpperBound;
    const stale = prior.staleEntries(currentSlot, config.discoveryStalenessSlots);
    const blocked = prior.blockedEntries(currentSlot, config.discoveryStalenessSlots);

    const tmpLedgerPath = `${ledgerPath}.tmp.${process.pid}.${Date.now()}`;
    const fd = openSync(tmpLedgerPath, "w", 0o600);
    try {
      writeFileSync(fd, prior.toJSONL(), { encoding: "utf8" });
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmpLedgerPath, ledgerPath);

    const summary = {
      generatedAtUnixMs: Date.now(),
      discovery: {
        ...run.stats,
        distinctPools: run.records.length,
        unsupportedPairs: run.stats.unsupportedPairs,
      },
      ingest: {
        counts: result.counts,
        ledgerSize: prior.size,
        conflicts: result.conflicts.length,
      },
      staleness: {
        currentSlot,
        policyMaxAgeSlots: config.discoveryStalenessSlots,
        staleEntries: stale.length,
        blockedEntries: blocked.length,
      },
      provenancePolicy: {
        endpointKind: "public-rpc|private-rpc (URLs never recorded)",
        fingerprint: "sha256(pool address bytes ‖ raw 752-byte account payload)",
        ordering: "ascending base58 pool address (reproducible)",
      },
    };
    writeJson(join(config.dataDir, SUMMARY_FILE), summary);
    writeJson(join(config.dataDir, HEALTH_FILE), health.snapshot());

    console.log(`discovery: ${run.stats.parsedPools} pools parsed (${run.stats.malformedSkipped} malformed skipped, ${run.stats.unsupportedPairs} unsupported pairs)`);
    console.log(`ingest: new=${result.counts.new} unchanged=${result.counts["duplicate-unchanged"]} changed=${result.counts.changed} conflicts=${result.counts.conflict} staleIgnored=${result.counts["stale-ignored"]}`);
    console.log(`health: ${health.snapshot().status}`);
    console.log(`artifacts: ${ledgerPath}, ${join(config.dataDir, SUMMARY_FILE)}`);
    return 0;
  } catch (err) {
    health.recordFailure("discovery", err);
    writeJson(join(config.dataDir, HEALTH_FILE), health.snapshot());
    console.error(`discovery failed: ${String((err as Error).message ?? err)}`);
    return 1;
  }
}

/** `verify-path` — run the evidence-path matrix on the configured destination cluster and persist the report. */
export async function cmdVerifyPath(
  config: PipelineConfig,
  opts: { allowFaucet?: boolean } = {},
): Promise<number> {
  const cluster: DestinationCluster = config.destinationCluster ?? "devnet";
  const allowFaucet = opts.allowFaucet === true && cluster !== "mainnet-beta";
  const connection = new Connection(config.verificationRpcUrl, "confirmed");
  mkdirSync(config.dataDir, { recursive: true });

  console.log(`verify-path: cluster=${cluster} scanner=${config.scannerProgramId.toBase58()}`);
  if (allowFaucet) console.log(`verify-path: faucet OPT-IN — an unfunded payer may request a ${cluster} airdrop`);
  else console.log("verify-path: read-only faucet policy — no airdrop will be requested");
  const report = await runEvidencePathVerification({
    connection,
    cluster,
    scannerProgramId: config.scannerProgramId,
    vaultProgramId: config.vaultProgramId,
    allowFaucet,
  });

  const reportPath = join(config.dataDir, REPORT_FILE);
  writeJson(reportPath, report);

  for (const c of report.cases) {
    const status = c.skipped ? "SKIPPED" : c.pass ? "PASS" : "FAIL";
    const expected = c.expectation.errorCode
      ? `expect=${c.expectation.errorCode}(${c.expectation.errorName})`
      : c.expectation.failedCheck
        ? `expect=${c.expectation.failedCheck}`
        : `expect=${c.expectation.result}${c.expectation.errorFamily ? `/${c.expectation.errorFamily}` : ""}`;
    console.log(`[${status}] ${c.caseId} — ${expected}${c.observed.decoded ? ` observed=${c.observed.decoded.name}` : ""}`);
  }
  console.log(`configured activity_oracle:  ${report.configuredActivityOracle ?? "(unavailable)"}`);
  console.log(`configured launch_price_oracle: ${report.configuredLaunchPriceOracle ?? "(unavailable)"}`);
  console.log(`deployment: ${report.deployment.classification}${report.deployment.problems.length > 0 ? ` — ${report.deployment.problems.join("; ")}` : ""}`);
  console.log(`report: ${reportPath}`);
  console.log(
    `all-pass: ${report.allPass}${
      report.deployment.classification !== "ready"
        ? " (program-level batch NOT RUN — deployment state: " + report.deployment.classification + ")"
        : report.payerFunded
          ? ""
          : " (program-level batch skipped — unfunded payer; rerun with --allow-faucet or PAYER_KEY_FILE)"
    }`,
  );
  return report.allPass ? 0 : 1;
}

/** `collect` — issue + verify a real evidence bundle for a live pool.
 *
 *  IMPL-001 Correction 002 §2: every pool's activity record must pass the
 *  explicit evidence gate (`evaluateAttestationGate`) before issuance.
 *  Only `evidenceStatus === "verified" && definitive === true` records
 *  that are well-formed and fresh pass; incomplete, non-definitive,
 *  missing, malformed and stale evidence skips the pool with no bundle
 *  issued and no fallback to any previous timestamp.
 */
export async function cmdCollect(
  config: PipelineConfig,
  opts: {
    pool?: string | undefined;
    useEphemeralOracle?: boolean | undefined;
    maxCandidates?: number | undefined;
    /** Test/diagnostic seam: inject connections instead of dialing the
     *  configured endpoints. Production callers never pass these. */
    discoveryConnection?: Connection | undefined;
    verificationConnection?: Connection | undefined;
  },
): Promise<number> {
  const health = new HealthRegistry();
  // Option 2 (Part 2 item 3): the collect path's signature/transaction
  // retrieval (SDK derivation) and identity fetch run under the SAME
  // process-global rate governor as discovery and enrichment. The injected
  // test seam keeps its RAW connection so faked-RPC suites stay
  // deterministic; production callers get the governed wrapper.
  const rawDiscoveryConn = opts.discoveryConnection ?? new Connection(config.discoveryRpcUrl, "confirmed");
  const discoveryConn =
    opts.discoveryConnection !== undefined
      ? rawDiscoveryConn
      : governedConnection(rawDiscoveryConn, endpointKindFor(config.discoveryRpcUrl));
  const devnetConn =
    opts.verificationConnection ?? new Connection(config.verificationRpcUrl, "confirmed");
  mkdirSync(config.dataDir, { recursive: true });
  mkdirSync(join(config.dataDir, "evidence"), { recursive: true });

  // ---- Oracle signer: explicit key material, or a fresh disposable key.
  let oracle;
  if (opts.useEphemeralOracle) {
    oracle = await generateDisposableOracleSigner();
    console.log(`oracle: EPHEMERAL disposable devnet key ${publicKeyFingerprint(oracle.publicKey)} (memory-only, dies with this process)`);
  } else {
    oracle = await resolveOracleSigner(config);
    console.log(`oracle: loaded from key material ${publicKeyFingerprint(oracle.publicKey)}`);
  }

  const journal = new ReplayJournal(join(config.dataDir, "replay-journal.jsonl"));

  // ---- Candidate pools: explicit --pool, else scan the discovery ledger.
  const ledgerPath = join(config.dataDir, LEDGER_FILE);
  let candidates: string[] = [];
  if (opts.pool) {
    candidates = [opts.pool];
  } else if (existsSync(ledgerPath)) {
    const ledger = IngestLedger.fromJSONL(readFileSync(ledgerPath, "utf8"));
    candidates = ledger
      .list()
      .filter((e) => !e.conflicted && !e.unsupported)
      .map((e) => e.poolAddress);
  }
  const maxCandidates = opts.maxCandidates ?? 3;
  console.log(`collect: ${candidates.length} candidate pool(s) from ledger, will try up to ${maxCandidates}`);

  const activityIndexer = new ActivityIndexerLive({
    cluster: config.discoveryCluster,
    rpcUrl: config.discoveryRpcUrl,
  });

  let issued = 0;
  for (const poolStr of candidates) {
    if (issued >= maxCandidates) break;
    let poolAddress: PublicKey;
    try {
      poolAddress = new PublicKey(poolStr);
    } catch {
      continue;
    }

    // Full pool identity from the DISCOVERY cluster (mainnet).
    let identity;
    try {
      identity = await fetchV4Pool(discoveryConn, poolAddress);
    } catch (err) {
      console.log(`[skip] ${poolStr}: identity fetch failed — ${String((err as Error).message ?? err).slice(0, 80)}`);
      continue;
    }

    // D-01 M1 sourcing gate (GY-M1-ODR-001 §3) — the collect path is an
    // ALTERNATE candidate-ingestion route (explicit --pool arguments and
    // ledger candidates bypass the console-snapshot enrichment filter),
    // so it MUST independently enforce the exact WSOL quote-side
    // predicate on the freshly fetched identity before any evidence work
    // starts. Fail closed: no bundle, no attestation, no fallback — the
    // pool is skipped and the refusal is recorded (machine-checkable via
    // the health registry's m1-sourcing failure counter).
    //
    // HEALTH ACCOUNTING (m1-sourcing): EVERY attempted sourcing
    // validation records exactly one outcome — recordSuccess on an
    // accepted identity, recordFailure on a rejection — so
    // successes + failures equals the number of pools that reached the
    // gate. A run with zero candidates records nothing and the component
    // stays "degraded" (never-reported components are not ok): completing
    // the command without any validation attempt must never mark sourcing
    // healthy — health reflects actual validation outcomes only.
    const tM1 = Date.now();
    try {
      assertM1Sourcing({ coinMint: identity.baseMint, pcMint: identity.quoteMint });
      health.recordSuccess("m1-sourcing", Date.now() - tM1);
    } catch (err) {
      health.recordFailure("m1-sourcing", err);
      console.log(`[skip] ${poolStr}: m1-sourcing rejected — ${String((err as Error).message ?? err).slice(0, 100)}`);
      continue;
    }

    // Last-swap derivation from DISCOVERY-cluster history.
    const t0 = Date.now();
    let activity;
    try {
      activity = await activityIndexer.indexActivity(discoveryConn, poolAddress, {
        scanLimit: config.signatureScanLimit,
        // Vault passthrough (Option 2 — Part 1 item A): the freshly
        // fetched identity IS the authoritative vault source; passing it
        // removes the SDK's redundant per-pool AmmInfo round trip.
        coinVault: identity.coinVault,
        pcVault: identity.pcVault,
      });
      health.recordSuccess("activity", Date.now() - t0);
    } catch (err) {
      health.recordFailure("activity", err);
      console.log(`[skip] ${poolStr}: activity derivation failed — ${String((err as Error).message ?? err).slice(0, 80)}`);
      continue;
    }
    // IMPL-001 Correction 002 §2 — explicit evidence gate (flow
    // control, not logging): only VERIFIED, DEFINITIVE, well-formed,
    // fresh evidence can support an inactivity attestation. Incomplete,
    // non-definitive, missing, malformed and stale records are rejected
    // here; the pool is skipped and NOTHING is issued — the failure path
    // never falls back to a previous timestamp. This is the SAME gate the
    // C1 console-snapshot path applies (single evidence-integrity
    // standard across collection, attestation and snapshots).
    const gate = evaluateAttestationGate(activity, {
      maxAgeMs: EVIDENCE_FRESHNESS_MAX_AGE_MS,
    });
    if (!gate.ok) {
      console.log(`[skip] ${poolStr}: attestation gate rejected the evidence (${gate.reason}) — ${gate.detail}`);
      continue;
    }

    // Issue the bundle on the DESTINATION cluster (devnet): issued_slot +
    // slot hash resolve in DEVNET SlotHashes so the on-chain check binds.
    try {
      const tIssue = Date.now();
      const ammProgramId = new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
      const bundle = await issueEvidenceBundle(devnetConn, oracle, {
        ammProgramId,
        poolAddress,
        poolIdentity: {
          ammProgramId: new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8").toBase58(),
          poolAddress: poolAddress.toBase58(),
          baseMint: identity.baseMint.toBase58(),
          quoteMint: identity.quoteMint.toBase58(),
          lpMint: identity.lpMint.toBase58(),
          coinVault: identity.coinVault.toBase58(),
          pcVault: identity.pcVault.toBase58(),
        },
        lastSwapUnixTs: activity.lastSwapUnixTs,
        lastSwapSlot: activity.lastSwapSlot,
        lastSwapSignature: activity.lastSwapSignature,
        derivationCluster: config.discoveryCluster,
        scannerProgramId: config.scannerProgramId,
        vaultProgramId: config.vaultProgramId,
        destinationCluster: config.destinationCluster ?? "devnet",
      });
      health.recordSuccess("evidence", Date.now() - tIssue);

      // Journal the issuance (operator-side replay guard).
      const { createHash } = await import("node:crypto");
      const msgHash = createHash("sha256")
        .update(Uint8Array.from(Buffer.from(bundle.attestation.msgHex, "hex")))
        .digest("hex");
      journal.append({
        msgSha256: msgHash,
        poolAddress: poolAddress.toBase58(),
        issuedSlot: bundle.issuance.issuedSlot,
        oraclePublicKey: bundle.attestation.oraclePublicKey,
        action: "sign",
      });

      const file = join(config.dataDir, "evidence", `evidence-${poolStr}.json`);
      writeJson(file, bundle);

      // Verify immediately against live destination cluster state.
      const destCluster = config.destinationCluster ?? "devnet";
      const result = await verifyEvidenceBundle(devnetConn, destCluster, bundle, {
        journal: new ReplayJournal(null), // fresh journal: issuance record must not trip the replay guard here
        expectedScannerProgramId: config.scannerProgramId,
      });
      health.recordSuccess("verifier", 0);
      health.recordSuccess("journal", 0);

      console.log(`[issued] ${poolStr}`);
      console.log(`  last_swap: ${new Date(activity.lastSwapUnixTs * 1000).toISOString()} (slot ${activity.lastSwapSlot}, sig ${activity.lastSwapSignature.slice(0, 12)}…)`);
      console.log(`  issued_slot: ${bundle.issuance.issuedSlot} (${destCluster})`);
      console.log(`  verify: ${summarizeVerifyResult(result)}`);
      console.log(`  bundle: ${file}`);
      issued++;
    } catch (err) {
      health.recordFailure("evidence", err);
      console.log(`[fail] ${poolStr}: ${String((err as Error).message ?? err).slice(0, 120)}`);
      continue;
    }
  }

  writeJson(join(config.dataDir, HEALTH_FILE), health.snapshot());
  console.log(`collect: ${issued} bundle(s) issued → ${join(config.dataDir, "evidence")}`);
  return issued > 0 ? 0 : 1;
}

/** `health` — print the latest persisted health snapshot. */
export function cmdHealth(config: PipelineConfig): number {
  const path = join(config.dataDir, HEALTH_FILE);
  if (!existsSync(path)) {
    console.error(`no health snapshot at ${path} — run discover or verify-path first`);
    return 1;
  }
  console.log(readFileSync(path, "utf8"));
  return 0;
}

function indexerGitHead(): string | null {
  try {
    return execSync("git rev-parse HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/**
 * `console-snapshot` — produce the typed, secret-free console artifact
 * (P3-A Task 3.1). Real mainnet Raydium V4 facts + deployed-ProtocolConfig
 * thresholds, fail-closed. Read-only; no keys involved.
 *
 * Evidence integrity (C1 unification): a derivation seeds the C1
 * last-swap anchor ONLY when it passes the SAME shared
 * `evaluateAttestationGate` the collect/attestation path applies — one
 * evidence-integrity standard across collection, attestation and
 * snapshots. Incomplete, non-verified (e.g. a definitive no-swap scan),
 * mislabeled, malformed, missing and stale records never become a C1
 * anchor; the pool renders with no lastSwap (C1 "pending") and the
 * anomalous rejections are recorded in `failures` for observability.
 * Freshness uses the shared `EVIDENCE_FRESHNESS_MAX_AGE_MS` bound — NOT
 * the artifact's `--max-age-hours` budget, which only governs how long
 * the console may render the artifact before labelling it stale.
 */
export async function cmdConsoleSnapshot(
  config: PipelineConfig,
  opts: {
    maxPools: number;
    enrich: number;
    maxAgeHours: number;
    /** Test/diagnostic seams (mirrors `cmdCollect`): inject the discovery
     *  connection, the verification connection, the discovery
     *  getProgramAccounts transport, or the activity indexer instead of
     *  dialing the configured endpoints. Production callers never pass
     *  these. */
    discoveryConnection?: Connection | undefined;
    verificationConnection?: Connection | undefined;
    discoveryFetchImpl?: typeof fetch | undefined;
    activityIndexer?: ActivityIndexerLive | undefined;
  },
): Promise<number> {
  const conn = opts.discoveryConnection ?? new Connection(config.discoveryRpcUrl, "confirmed");
  const health = new HealthRegistry();
  const failures: ConsoleSnapshotFailure[] = [];

  // ---- Thresholds: read from the DEPLOYED ProtocolConfig — never hardcoded.
  // The deployed scanner lives on the VERIFICATION cluster (devnet); the
  // discovery corpus is mainnet. Two connections, one artifact.
  const devnetConn =
    opts.verificationConnection ?? new Connection(config.verificationRpcUrl, "confirmed");
  const [configPda] = await PublicKey.findProgramAddress(
    [Buffer.from("protocol_config")],
    config.scannerProgramId,
  );
  const cfgInfo = await devnetConn.getAccountInfo(configPda);
  if (!cfgInfo) {
    console.error(`console-snapshot: ProtocolConfig ${configPda.toBase58()} not found on the verification cluster — refusing to fall back to defaults`);
    return 1;
  }
  const deployedCfg = decodeScannerProtocolConfig(cfgInfo.data);
  const thresholds: SnapshotThresholds = {
    inactivitySeconds: deployedCfg.inactivitySeconds,
    minTvlLamports: deployedCfg.minTvlLamports,
  };
  console.log(
    `thresholds (deployed ProtocolConfig): inactivity=${thresholds.inactivitySeconds}s minTvl=${thresholds.minTvlLamports} lamports`,
  );

  // ---- Discovery cycle (identity-slice, mainnet-safe).
  // M1 sourcing restriction (GY-M1-INT-001 §6): the enumeration itself is
  // narrowed at the RPC BOUNDARY with the verified pc_mint@432 memcmp
  // filter — only quote-side-WSOL AmmInfo accounts are returned, so the
  // local caps can no longer hide an unfiltered multi-hundred-MB corpus.
  // The filter is an M1-sourcing-only measure (never a settlement-
  // orientation change), and the local D-01 gate below remains
  // authoritative over the parsed records (defense in depth, fail-closed).
  const t0 = Date.now();
  // ---- Discovery mode gate (Option 2 — Part 2 item 2 / Part 3).
  // Default "classic" preserves the exact previous behavior byte-for-byte.
  // The paginated modes require an explicit capability probe against the
  // CONFIGURED endpoint: getProgramAccountsV2 is Helius-documented (limit
  // 1..10,000, base58 paginationKey cursor, withContext context slot) but
  // the provider does NOT document no-gap/no-duplicate/snapshot
  // guarantees — so EVERY paginated run is recorded as a bounded
  // observation window and an INCOMPLETE artifact until a live probe
  // establishes the missing guarantees. There is NEVER a silent fallback:
  //   * paginated-strict — refuses to run when the capability probe fails;
  //   * paginated-bounded-fallback — classic getProgramAccounts remains a
  //     BOUNDED fallback only, and the run is marked discovery-INCOMPLETE.
  const paginationMode = resolvePaginationMode();
  const classicDiscovery = (): Promise<DiscoveryRun> =>
    discoverRaydiumV4Pools(conn, {
      cluster: config.discoveryCluster,
      rpcUrl: config.discoveryRpcUrl,
      maxPools: opts.maxPools,
      mode: "identity-slice",
      rpcFilters: buildM1WsolQuoteSideRpcFilter(),
      ...(opts.discoveryFetchImpl !== undefined ? { fetchImpl: opts.discoveryFetchImpl } : {}),
    });
  let run: DiscoveryRun;
  let paginationGateFailure: string | null = null;
  /** The paginated run when one executed (undefined for classic paths).
   *  Its ledger/window/completeness are preserved VERBATIM in the
   *  internal discovery-provenance sidecar (schema-v2 is UNCHANGED). */
  let paginatedRun: PaginatedDiscoveryRun | null = null;
  if (paginationMode === "classic") {
    run = await classicDiscovery();
  } else {
    const m1Filters = buildM1WsolQuoteSideRpcFilter();
    const capability = await probePaginationCapability(config.discoveryRpcUrl, RAYDIUM_V4_PROGRAM_ID, {
      rpcFilters: m1Filters,
      ...(opts.discoveryFetchImpl !== undefined ? { transport: { fetchImpl: opts.discoveryFetchImpl } } : {}),
    });
    if (!capability.supported) {
      if (paginationMode === "paginated-strict") {
        const reason =
          `paginated-strict refusal: ${capability.detail} — ` +
          `this mode REFUSES to fall back to classic getProgramAccounts (fail closed)`;
        console.error(`console-snapshot: PAGINATION — ${reason}`);
        failures.push({ stage: "pagination-capability", reason });
        return 1;
      }
      // paginated-bounded-fallback: classic gPA is a BOUNDED fallback only.
      paginationGateFailure =
        `pagination capability unavailable (${capability.detail}) — this run used the BOUNDED classic ` +
        `getProgramAccounts fallback, which cannot prove (filtered-)corpus completeness; ` +
        `this artifact must NOT be treated as a complete production snapshot`;
      run = await classicDiscovery();
    } else {
      // The operator's --max-pools work cap propagates into the paginated
      // adapter (Option 2 — Part 2 item 1): the cap bounds PARSED pools
      // (the same semantics as classic); when the cap prevents complete
      // enumeration the run reports `operator-cap-reached` (incomplete).
      // Page-budget exhaustion stays incomplete independently.
      const paginated = await discoverRaydiumV4PoolsPaginated({
        cluster: config.discoveryCluster,
        rpcUrl: config.discoveryRpcUrl,
        maxPools: opts.maxPools,
        rpcFilters: m1Filters,
        ...(opts.discoveryFetchImpl !== undefined ? { transport: { fetchImpl: opts.discoveryFetchImpl } } : {}),
      });
      paginatedRun = paginated;
      run = {
        records: paginated.records,
        stats: {
          rawAccounts: paginated.stats.rawAccounts,
          parsedPools: paginated.stats.parsedPools,
          malformedSkipped: paginated.stats.malformedSkipped,
          unsupportedPairs: paginated.stats.unsupportedPairs,
          duplicatesInBatch: paginated.stats.duplicatesInBatch,
          // Genuine classic-parity slot BRACKETS (getSlot before/after the
          // whole run) — NEVER the observation-window min/max (kept distinct
          // in the sidecar below). 0 = bracket unavailable (established
          // convention).
          slotLowerBound: paginated.stats.slotLowerBound ?? 0,
          slotUpperBound: paginated.stats.slotUpperBound ?? 0,
          durationMs: paginated.stats.durationMs,
          iteratedAccounts: paginated.stats.iteratedAccounts,
          truncated: !paginated.completeness.provablyComplete,
        },
      };
      if (!paginated.completeness.provablyComplete) {
        paginationGateFailure =
          `paginated discovery completeness: ${paginated.completeness.status} — ${paginated.completeness.detail}`;
      }
    }
  }
  health.recordSuccess("rpc-discovery", Date.now() - t0);
  const wsolSupported = run.records
    .filter((r) => r.wsolSide !== null)
    .sort((a, b) => (a.poolAddress.toBase58() < b.poolAddress.toBase58() ? -1 : 1));
  // D-01 M1 sourcing gate (GY-M1-ODR-001 §3): only pools whose parsed
  // AmmInfo identity satisfies the exact WSOL quote-side predicate may
  // enter the enriched candidate list of this operator artifact. The
  // gate is applied HERE (discovery boundary) and re-asserted by the
  // builder (fail-closed), so rejected candidates can never be rendered
  // as M1-acceptable. Rejections are machine-checkable: each appears in
  // `failures` under stage "m1-sourcing" and in
  // `counts.m1SourcingRejected`. Non-M1 discovery behavior is preserved:
  // the discovery ledger keeps recording every 7019-supported pool.
  const supported: DiscoveredPoolRecord[] = [];
  for (const record of wsolSupported) {
    const verdict = evaluateM1Sourcing({ coinMint: record.pool.baseMint, pcMint: record.pool.quoteMint });
    if (verdict.accepted) {
      supported.push(record);
    } else {
      failures.push({
        stage: "m1-sourcing",
        pool: record.poolAddress.toBase58(),
        reason: `${verdict.reason} — ${verdict.detail}`,
      });
    }
  }
  const targets = supported.slice(0, opts.enrich);
  console.log(
    `discovery: ${run.stats.rawAccounts} raw RPC accounts (pc_mint-WSOL memcmp-filtered), ${run.stats.parsedPools} parsed, ${wsolSupported.length} WSOL-supported, ${supported.length} m1-eligible (pc_mint WSOL), enriching ${targets.length}`,
  );

  // ---- COMPLETENESS SAFEGUARDS (GY-M1-INT-001 §7): a truncated or
  // partially enriched run must never pass as a complete production
  // snapshot. Two distinct completeness dimensions are evaluated and
  // reported separately, recorded as schema-valid `failures` entries
  // (free-form stage; the strict v2 consumer contract accepts them), and
  // FORCE the command to exit non-zero so the publication pipeline can
  // never treat the artifact as publication-ready:
  //
  //   * DISCOVERY completeness — every account the (memcmp-filtered) RPC
  //     response returned was iterated; the local `--max-pools` cap did
  //     not cut the candidate universe short.
  //   * ENRICHMENT completeness — every m1-eligible pool was targeted
  //     (the `--enrich` cap did not shrink the candidate list) and every
  //     targeted pool was enriched without a stage failure.
  //
  // The existing sampling semantics are NOT silently changed: the caps
  // keep their defaults and meaning — an operator who wants a complete
  // artifact must raise them until no truncation is reported.
  const discoveryIncomplete = run.stats.truncated || paginationGateFailure !== null;
  if (paginationGateFailure !== null) {
    failures.push({ stage: "discovery-completeness", reason: paginationGateFailure });
    console.error(`console-snapshot: COMPLETENESS — ${paginationGateFailure}`);
  }
  // The generic --max-pools message is pushed ONLY when the local cap
  // actually stopped iteration: on the classic paths (unchanged semantics)
  // or on a paginated run whose completeness status is specifically
  // `operator-cap-reached`. A paginated run stopped by a page budget,
  // transport failure or end-ambiguity gets its SPECIFIC message via
  // `paginationGateFailure` instead — never a misleading cap message.
  const maxPoolsCapMessage =
    paginatedRun !== null
      ? paginatedRun.completeness.status === "operator-cap-reached"
        ? `discovery incomplete: the local --max-pools cap (${opts.maxPools}) stopped paginated enumeration ` +
          `after ${run.stats.parsedPools} parsed pool(s) and ${run.stats.iteratedAccounts} of ${run.stats.rawAccounts} ` +
          `raw RPC accounts — the pc_mint-WSOL corpus is NOT fully enumerated; this artifact must NOT be treated ` +
          `as a complete production snapshot (raise --max-pools until the corpus is fully covered)`
        : null
      : run.stats.truncated
        ? `discovery incomplete: the local --max-pools cap (${opts.maxPools}) stopped ` +
          `iteration after ${run.stats.iteratedAccounts} of ${run.stats.rawAccounts} raw RPC accounts ` +
          `— ${run.stats.rawAccounts - run.stats.iteratedAccounts} pc_mint-WSOL account(s) were never parsed; ` +
          `this artifact must NOT be treated as a complete production snapshot ` +
          `(raise --max-pools until the filtered corpus is fully covered)`
        : null;
  if (maxPoolsCapMessage !== null) {
    failures.push({ stage: "discovery-completeness", reason: maxPoolsCapMessage });
    console.error(`console-snapshot: COMPLETENESS — ${maxPoolsCapMessage}`);
  }
  const enrichmentCapped = supported.length > targets.length;
  if (enrichmentCapped) {
    const reason =
      `enrichment incomplete: the local --enrich cap (${opts.enrich}) targeted only ` +
      `${targets.length} of ${supported.length} m1-eligible pool(s) — ` +
      `${supported.length - targets.length} candidate(s) were never enriched; ` +
      `this artifact must NOT be treated as a complete production snapshot ` +
      `(raise --enrich until every m1-eligible pool is enriched)`;
    failures.push({ stage: "enrichment-completeness", reason });
    console.error(`console-snapshot: COMPLETENESS — ${reason}`);
  }

  // ---- Per-pool enrichment: vault reserves, LP supply, memecoin decimals, last swap.
  const activityIndexer =
    opts.activityIndexer ??
    new ActivityIndexerLive({
      cluster: config.discoveryCluster,
      rpcUrl: config.discoveryRpcUrl,
    });
  const enrichments = new Map<string, PoolEnrichment>();

  // Option 2 (Part 1 items C/D + Part 2 item 4): enrichment runs under
  // BOUNDED CONCURRENCY (`ENRICH_CONCURRENCY`, default 4, config-driven)
  // with a provider-aware rate governor (rpcTransport.governed —
  // env-overridable spacing and in-flight bounds). PRODUCTION reads go
  // through the VALIDATED CROSS-POOL BATCH transport: groups of
  // DEFAULT_POOLS_PER_BATCH pools' four token reads (two
  // getTokenAccountBalance + two getTokenSupply each) share ONE JSON-RPC
  // array request, with exhaustive response validation (per-item errors,
  // missing items, duplicates, ordering — rpcBatching). The read METHODS
  // (and therefore the produced evidence values) are byte-identical to
  // the per-pool path; only the transport grouping changed. An unresolved
  // batch item is that pool's stage FAILURE (fail-closed): it can never
  // become a zero balance or negative evidence, and one pool's failure
  // never zeroed another pool's facts. When a discoveryConnection is
  // INJECTED (the documented test/diagnostic seam above), the legacy
  // per-pool Connection-method path is preserved so faked-RPC tests keep
  // exercising identical enrichment semantics; production callers never
  // inject one.
  const usingInjectedDiscovery = opts.discoveryConnection !== undefined;
  const discoveryEndpointKind = endpointKindFor(config.discoveryRpcUrl);
  // Option 2 (Part 2 item 3): signature retrieval and transaction
  // retrieval inside the SDK activity derivation run under the SAME
  // process-global rate governor as discovery and enrichment (bounded
  // in-flight + minimum spacing per endpoint kind). The injected test
  // seam keeps its RAW connection so faked-RPC suites stay deterministic;
  // production callers get the governed wrapper.
  const activityConnection = usingInjectedDiscovery
    ? conn
    : governedConnection(conn, discoveryEndpointKind);

  // Shared per-pool tail: activity derivation + evidence gate + record.
  // Both the legacy seam path and the grouped-batch production path end
  // here, so enrichment semantics (gate, accounting, health) are defined
  // ONCE.
  const finalizePoolWithFacts = async (
    record: DiscoveredPoolRecord,
    poolFailures: ConsoleSnapshotFailure[],
    fetchedAt: number,
    wsolAmount: string,
    memecoinAmount: string,
    memecoinDecimals: number,
    lpAmount: string,
  ): Promise<void> => {
    const address = record.poolAddress.toBase58();
    const activity = await activityIndexer
      .indexActivity(activityConnection, record.poolAddress, {
        scanLimit: config.signatureScanLimit,
        // Vault passthrough (Option 2 — Part 1 item A): the discovery
        // record's vaults ARE the authoritative parsed identity; passing
        // them removes the SDK's redundant per-pool AmmInfo fetch. SDK
        // identity/ownership validation is unchanged.
        coinVault: record.pool.coinVault,
        pcVault: record.pool.pcVault,
      })
      .catch((err) => {
        poolFailures.push({ stage: "activity", pool: address, reason: String((err as Error).message ?? err).slice(0, 120) });
        return null;
      });
    // Shared evidence gate (IMPL-001): the SAME `evaluateAttestationGate`
    // the collect/attestation path applies decides whether a derivation
    // may seed the C1 last-swap anchor. Only VERIFIED, DEFINITIVE,
    // well-formed, FRESH evidence passes; incomplete, non-verified
    // (e.g. a definitive no-swap scan), mislabeled, malformed, missing
    // and stale records are excluded — the pool stays without a
    // lastSwap anchor and C1 renders "pending" instead of evaluating on
    // weak evidence. In particular, stale verified evidence (older than
    // the shared freshness bound) can no longer enter C1 — the previous
    // manual condition checked status/definitive/timestamp but had NO
    // freshness check at all.
    const gate = evaluateAttestationGate(activity, {
      maxAgeMs: EVIDENCE_FRESHNESS_MAX_AGE_MS,
    });
    const lastSwap = gate.ok
      ? {
          unixTs: gate.activity.lastSwapUnixTs,
          slot: gate.activity.lastSwapSlot,
          signature: gate.activity.lastSwapSignature,
        }
      : null;
    if (activity !== null && !gate.ok && gate.reason !== "not_verified") {
      // Observability (Correction 002 §1.5): record WHY no anchor was
      // established. A definitive no_swap_in_scan is an honest, complete
      // determination that simply carries no swap anchor — not a
      // pipeline failure — so it is excluded without a failure record
      // (reason "not_verified"). Every other rejection is anomalous and
      // recorded: incomplete (C1 not evaluable from this derivation),
      // stale, malformed/mislabeled, non-definitive. Missing evidence
      // (activity === null) was already recorded by the catch above.
      poolFailures.push({
        stage: "activity",
        pool: address,
        reason: `evidence gate rejected the derivation (${gate.reason}) — ${gate.detail}`,
      });
    }
    enrichments.set(address, {
      wsolReserveLamports: wsolAmount,
      memecoinReserveRaw: memecoinAmount,
      memecoinDecimals,
      lpSupplyRaw: lpAmount,
      lastSwap,
      fetchedAtUnixMs: fetchedAt,
    });
    health.recordSuccess("enrich", 0);
  };

  if (usingInjectedDiscovery) {
    // Test/diagnostic seam: legacy per-pool Connection-method path.
    // Each pool's worker returns its own failures so the flat `failures`
    // array stays in DETERMINISTIC input order regardless of completion
    // order (per-pool accounting + stable output, Option 2 item C).
    await mapWithConcurrency(targets, config.enrichConcurrency, async (record) => {
      const address = record.poolAddress.toBase58();
      const poolFailures: ConsoleSnapshotFailure[] = [];
      const fetchedAt = Date.now();
      try {
        const wsolVault = record.wsolSide!.coinIsWsol ? record.pool.coinVault : record.pool.pcVault;
        const memecoinVault = record.wsolSide!.coinIsWsol ? record.pool.pcVault : record.pool.coinVault;
        const memecoinMint = record.wsolSide!.memecoinMint;
        const [wsolBal, memecoinBal, memecoinSupply, lpSupply] = await Promise.all([
          conn.getTokenAccountBalance(wsolVault),
          conn.getTokenAccountBalance(memecoinVault),
          conn.getTokenSupply(memecoinMint),
          conn.getTokenSupply(record.pool.lpMint),
        ]);
        await finalizePoolWithFacts(
          record,
          poolFailures,
          fetchedAt,
          wsolBal.value.amount,
          memecoinBal.value.amount,
          memecoinSupply.value.decimals,
          lpSupply.value.amount,
        );
      } catch (err) {
        poolFailures.push({ stage: "enrich", pool: address, reason: String((err as Error).message ?? err).slice(0, 120) });
        health.recordFailure("enrich", err);
      }
      // Deterministic per-pool accounting: this pool's failures append to
      // the shared ledger IN INPUT ORDER (the concurrency is a transport
      // concern only — observable output is order-stable).
      failures.push(...poolFailures);
    });
  } else {
    // Production: CROSS-POOL GROUPED batch reads (Option 2 — Part 2
    // item 4). Pools are chunked into groups of DEFAULT_POOLS_PER_BATCH
    // (5 pools × 4 reads = 20 items — the conservative DEFAULT_BATCH_MAX_ITEMS
    // bound; provider batch limits must be probed before raising); each
    // group issues ONE validated JSON-RPC array under the rate governor.
    // Per-pool fact extraction happens in the chunk worker's per-pool
    // try/catch, so a single pool's unresolved item fails ONLY that pool
    // (stage failure — never a zero, never negative evidence); an
    // envelope-level failure fails the whole group closed with the typed
    // detail. Chunks preserve the deterministic input order of `targets`.
    const chunks: DiscoveredPoolRecord[][] = [];
    for (let i = 0; i < targets.length; i += DEFAULT_POOLS_PER_BATCH) {
      chunks.push(targets.slice(i, i + DEFAULT_POOLS_PER_BATCH));
    }
    await mapWithConcurrency(chunks, config.enrichConcurrency, async (chunk) => {
      const outcomes = await governed(discoveryEndpointKind, () =>
        fetchGroupedPoolReadOutcomes({
          rpcUrl: config.discoveryRpcUrl,
          pools: chunk.map((record) => ({
            address: record.poolAddress.toBase58(),
            wsolVault: record.wsolSide!.coinIsWsol ? record.pool.coinVault : record.pool.pcVault,
            memecoinVault: record.wsolSide!.coinIsWsol ? record.pool.pcVault : record.pool.coinVault,
            memecoinMint: record.wsolSide!.memecoinMint,
            lpMint: record.pool.lpMint,
          })),
        }),
      );
      for (let i = 0; i < chunk.length; i++) {
        const record = chunk[i]!;
        const address = record.poolAddress.toBase58();
        const poolFailures: ConsoleSnapshotFailure[] = [];
        const fetchedAt = Date.now();
        try {
          const facts = extractPoolFacts(outcomes, i);
          await finalizePoolWithFacts(
            record,
            poolFailures,
            fetchedAt,
            facts.wsolAmount,
            facts.memecoinAmount,
            facts.memecoinDecimals,
            facts.lpAmount,
          );
        } catch (err) {
          poolFailures.push({ stage: "enrich", pool: address, reason: String((err as Error).message ?? err).slice(0, 120) });
          health.recordFailure("enrich", err);
        }
        failures.push(...poolFailures);
      }
    });
  }

  const snapshot = buildConsoleSnapshot(supported.filter((r) => enrichments.has(r.poolAddress.toBase58())), enrichments, {
    generatedAtUnixMs: Date.now(),
    cluster: config.discoveryCluster as Cluster,
    endpointKind: endpointKindFor(config.discoveryRpcUrl),
    indexerGitHead: indexerGitHead(),
    maxAgeMs: opts.maxAgeHours * 3_600_000,
    thresholds,
    counts: {
      rawAccounts: run.stats.rawAccounts,
      parsedPools: run.stats.parsedPools,
      supportedWsolPairs: wsolSupported.length,
      m1SourcingRejected: wsolSupported.length - supported.length,
    },
    failures,
    slotLowerBound: run.stats.slotLowerBound,
    slotUpperBound: run.stats.slotUpperBound,
  });
  const out = join(config.dataDir, "console-snapshot.json");
  mkdirSync(config.dataDir, { recursive: true });
  writeJson(out, snapshot);

  // ---- Internal discovery-provenance sidecar (Option 2 — Part 2 item 2).
  // The schema-v2 artifact deliberately stays UNCHANGED (owner decision
  // D-3): it keeps the classic slot bracket fields only. A paginated run's
  // RICHER provenance — the per-page ledger, the bounded observation
  // window, the completeness verdict, the provider identity and the
  // filter/work-cap configuration — is preserved VERBATIM in this
  // INTERNAL report (never published; the schema-v2 consumer contract and
  // Console behavior are untouched). The legacy bracket fields
  // (artifact `slotLowerBound`/`slotUpperBound`) and the per-page
  // observation-window min/max are DIFFERENT concepts and are recorded as
  // such — neither is mapped onto the other. Secret-free: endpoint KIND
  // only, never the URL (it may carry an api-key).
  if (paginatedRun !== null) {
    const pageLedger: PageLedgerEntry[] = paginatedRun.ledger;
    writeJson(join(config.dataDir, "discovery-provenance.json"), {
      schemaVersion: 1,
      kind: "discovery-provenance-report",
      generatedAtUnixMs: Date.now(),
      mode: paginationMode,
      provider: {
        method: "getProgramAccountsV2",
        endpointKind: endpointKindFor(config.discoveryRpcUrl),
        /** Per-page commitment — `finalized` on EVERY page request. */
        commitment: "finalized",
        withContext: true,
      },
      filters: {
        /** The exact server-side filter configuration of this run. */
        rpcFilters: buildM1WsolQuoteSideRpcFilter(),
        note: "dataSize 752 (canonical AmmInfo) + M1 WSOL quote-side memcmp (pc_mint@432)",
      },
      workCap: {
        maxPools: opts.maxPools,
        semantics: "parsed-pool-records (classic --max-pools parity); a work cap is not evidence of corpus completeness",
      },
      /** Classic-parity slot BRACKETS around the whole run (getSlot
       *  before/after). DISTINCT from the observation window below;
       *  null = bracket unavailable (recorded honestly, never fabricated). */
      slotBrackets: {
        lower: paginatedRun.stats.slotLowerBound,
        upper: paginatedRun.stats.slotUpperBound,
        semantics: "getSlot immediately before the first page and after the last page (classic parity)",
      },
      /** Per-page bounded observation window (NOT an atomic snapshot). */
      observationWindow: paginatedRun.observationWindow,
      /** Fail-closed completeness verdict of this run. */
      completeness: paginatedRun.completeness,
      /** Accounting (page + parse + duplicate + failure counters). */
      accounting: {
        rawAccounts: paginatedRun.stats.rawAccounts,
        parsedPools: paginatedRun.stats.parsedPools,
        malformedSkipped: paginatedRun.stats.malformedSkipped,
        unsupportedPairs: paginatedRun.stats.unsupportedPairs,
        duplicatesInBatch: paginatedRun.stats.duplicatesInBatch,
        duplicatesAcrossPages: paginatedRun.stats.duplicatesAcrossPages,
        pagesReceived: paginatedRun.stats.pagesReceived,
        pageRequests: paginatedRun.stats.pageRequests,
        iteratedAccounts: paginatedRun.stats.iteratedAccounts,
        durationMs: paginatedRun.stats.durationMs,
      },
      /** Per-page receipt LEDGER — proof of what the CLIENT received. */
      pageLedger,
      note:
        "A page ledger proves which pages the client received — it does NOT prove the provider returned " +
        "every matching account. This report is internal diagnostics for a bounded observation window, " +
        "not a completeness attestation.",
    });
  }

  const enrichedCount = snapshot.counts.enriched;
  const enrichFailures = failures.filter((f) => f.stage === "enrich").length;
  const enrichmentFailed = enrichFailures > 0 || enrichments.size < targets.length;
  if (enrichmentFailed && !enrichmentCapped) {
    const reason =
      `enrichment incomplete: ${enrichFailures} enrich-stage failure(s) — ` +
      `${enrichments.size} of ${targets.length} targeted pool(s) produced facts; ` +
      `this artifact must NOT be treated as a complete production snapshot`;
    failures.push({ stage: "enrichment-completeness", reason });
    console.error(`console-snapshot: COMPLETENESS — ${reason}`);
    // Re-persist so the on-disk artifact carries the completeness marker too.
    snapshot.failures = failures;
    writeJson(out, snapshot);
  }
  writeJson(join(config.dataDir, HEALTH_FILE), health.snapshot());
  console.log(
    `console-snapshot: v${CONSOLE_SNAPSHOT_SCHEMA_VERSION}, ${enrichedCount} pool(s) enriched, ${failures.length} failure(s), ` +
      `completeness: discovery=${discoveryIncomplete ? "INCOMPLETE" : "complete"} enrichment=${enrichmentCapped || enrichmentFailed ? "INCOMPLETE" : "complete"} → ${out}`,
  );
  // Fail-closed exit: a complete production snapshot requires the
  // enriched pool list to be non-empty AND both completeness dimensions
  // to be satisfied. An incomplete artifact is still WRITTEN (for
  // diagnostics) but the non-zero exit code refuses to endorse it, so
  // the publication pipeline can never mistake it for publication-ready.
  return enrichedCount > 0 && !discoveryIncomplete && !enrichmentCapped && !enrichmentFailed ? 0 : 1;
}

/** Failure stages that mark an artifact as INCOMPLETE are defined once
 *  in src/snapshotPublication.ts (`COMPLETENESS_STAGES`) — the producer
 *  (publish-snapshot) and the independent verifier (verify-snapshot,
 *  verify-release-assets, verify-stable) share the exact same list. */

/**
 * `publish-snapshot` — the manual publication entry point (GY-M1-INT-001
 * §4, §10): generate the schema-v2 artifact with the M1 quote-side RPC
 * filter, validate it with the strict parser, derive the provenance
 * sidecar + SHA-256 checksum from the EXACT artifact bytes, verify the
 * integrity, and stage all three files in the data dir for the
 * workflow's release job. Read-only chain-side; no release is created
 * here, no tag is touched — publication decisions stay in the workflow.
 *
 * Fail-closed: ANY incompleteness, schema violation or integrity
 * mismatch exits non-zero and stages nothing.
 */
export async function cmdPublishSnapshot(
  config: PipelineConfig,
  opts: {
    maxPools: number;
    enrich: number;
    maxAgeHours: number;
    /** Test/diagnostic seams (mirrors `cmdConsoleSnapshot`): inject the
     *  discovery/verification connections or the discovery gPA transport
     *  instead of dialing the configured endpoints. Production callers
     *  never pass these. */
    discoveryConnection?: Connection | undefined;
    verificationConnection?: Connection | undefined;
    discoveryFetchImpl?: typeof fetch | undefined;
    activityIndexer?: ActivityIndexerLive | undefined;
  },
): Promise<number> {
  const generateCode = await cmdConsoleSnapshot(config, {
    maxPools: opts.maxPools,
    enrich: opts.enrich,
    maxAgeHours: opts.maxAgeHours,
    discoveryConnection: opts.discoveryConnection,
    verificationConnection: opts.verificationConnection,
    discoveryFetchImpl: opts.discoveryFetchImpl,
    activityIndexer: opts.activityIndexer,
  });
  if (generateCode !== 0) {
    console.error("publish-snapshot: generation or completeness validation failed — nothing staged, nothing published");
    return 1;
  }
  const out = join(config.dataDir, SNAPSHOT_ASSET_NAME);
  const bytes = new Uint8Array(readFileSync(out));
  const raw = JSON.parse(Buffer.from(bytes).toString("utf8")) as unknown;
  const snapshot = parseConsoleSnapshot(raw); // strict schema-v2 gate

  // The SAME completeness contract the independent verifier enforces
  // (eighth round): one shared stage list + shared gate semantics — the
  // producer refuses to stage what the verifier would refuse to endorse.
  const completenessFailures = findCompletenessFailures(snapshot);
  if (completenessFailures.length > 0 || snapshot.pools.length === 0) {
    for (const f of completenessFailures) console.error(`publish-snapshot: ${f.stage} — ${f.reason}`);
    console.error("publish-snapshot: artifact is INCOMPLETE — refusing to stage it for publication");
    return 1;
  }

  const sourceCommitSha = indexerGitHead();
  const versionedTag = versionedTagName(snapshot.generatedAtUnixMs, sourceCommitSha);
  const provenance = buildPublicationProvenance(snapshot, bytes, {
    sourceCommitSha,
    workflowRunId: process.env.GITHUB_RUN_ID ?? null,
    workflowAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
    repository: process.env.GITHUB_REPOSITORY ?? null,
    versionedTag,
  });
  verifySnapshotIntegrity(bytes, provenance); // belt-and-braces: gate the staged bytes themselves

  const provPath = join(config.dataDir, PROVENANCE_ASSET_NAME);
  const checksumPath = join(config.dataDir, CHECKSUM_ASSET_NAME);
  writeJson(provPath, provenance);
  // sha256sum-compatible line over the EXACT artifact bytes staged above.
  writeFileSync(checksumPath, `${snapshotSha256(bytes)}  ${SNAPSHOT_ASSET_NAME}\n`, { encoding: "utf8" });

  console.log(`publish-snapshot: artifact verified — schema v${snapshot.schemaVersion}, ${snapshot.pools.length} pool(s), complete`);
  console.log(`publish-snapshot: sha256=${provenance.snapshotSha256} bytes=${provenance.snapshotByteLength}`);
  console.log(`publish-snapshot: versioned tag → ${versionedTag} (stable reference: the dedicated refs/tags/console-snapshot-prod pointer tag, activated only after roundtrip verification)`);
  console.log(`publish-snapshot: staged → ${out}, ${provPath}, ${checksumPath}`);
  return 0;
}

/**
 * `verify-snapshot <artifact> <provenance>` — the independent
 * re-verification gate the workflow runs AFTER downloading the staged
 * artifact (before release publication) and again against the asset
 * downloaded BACK from the versioned release. Strict schema-v2 parse +
 * SHA-256/byte-length integrity + the INDEPENDENT completeness contract
 * (eighth round — Finding 3: the verifier enforces the SAME completeness
 * conditions as the producer — no completeness failure marker, a
 * well-formed provenance enriched count, exact artifact/sidecar count
 * agreement, and a non-empty artifact), in that order.
 */
export function cmdVerifySnapshot(artifactPath: string, provenancePath: string): number {
  let bytes: Uint8Array;
  let rawProvenance: unknown;
  try {
    bytes = new Uint8Array(readFileSync(artifactPath));
    rawProvenance = JSON.parse(readFileSync(provenancePath, "utf8")) as unknown;
  } catch (err) {
    console.error(`verify-snapshot: could not read inputs — ${String((err as Error).message ?? err)}`);
    return 1;
  }
  if (typeof rawProvenance !== "object" || rawProvenance === null) {
    console.error("verify-snapshot: provenance sidecar is not an object");
    return 1;
  }
  const provenance = rawProvenance as PublicationProvenance;

  // Gate 1: the strict schema-v2 parser (same contract the console runs).
  let snapshot: ReturnType<typeof parseConsoleSnapshot>;
  try {
    snapshot = parseConsoleSnapshot(JSON.parse(Buffer.from(bytes).toString("utf8")) as unknown);
  } catch (err) {
    console.error(`verify-snapshot: artifact FAILED the strict schema-v2 parse — refusing (${String((err as Error).message ?? err)})`);
    return 1;
  }
  // Gate 2: integrity of the exact bytes against the sidecar.
  try {
    verifySnapshotIntegrity(bytes, provenance);
  } catch (err) {
    console.error(String((err as Error).message ?? err));
    return 1;
  }
  // Gate 3: the INDEPENDENT completeness contract (eighth round). The
  // verifier no longer merely requires provenance.counts.enriched > 0 —
  // it rejects the producer's completeness failure stages
  // ("discovery-completeness" / "enrichment-completeness") in the
  // artifact itself, fails closed on missing or malformed completeness
  // evidence in the sidecar, and requires the sidecar's enriched count
  // to EXACTLY match the artifact's own enriched count.
  try {
    verifyPublicationCompleteness(snapshot, provenance);
  } catch (err) {
    console.error(`verify-snapshot: ${String((err as Error).message ?? err)}`);
    return 1;
  }
  console.log(`verify-snapshot: OK — schema v2 parse passed, sha256 ${provenance.snapshotSha256} verified over ${provenance.snapshotByteLength} bytes`);
  console.log(`verify-snapshot: completeness verified — ${snapshot.counts.enriched} enriched pool(s), no completeness failure marker, sidecar count agrees`);
  return 0;
}

async function main(): Promise<number> {
  const config = loadPipelineConfig();
  const command = process.argv[2] ?? "help";
  switch (command) {
    case "discover":
      return cmdDiscover(config);
    case "collect": {
      const args = process.argv.slice(3);
      const poolIdx = args.indexOf("--pool");
      return cmdCollect(config, {
        pool: poolIdx >= 0 ? args[poolIdx + 1] : undefined,
        useEphemeralOracle: args.includes("--use-ephemeral-oracle"),
        maxCandidates: 3,
      });
    }
    case "verify-path":
      // Faucet policy (review-enforced): the faucet is STRICT opt-in via
      // `--allow-faucet`. A default `verify-path` run never requests an
      // airdrop — an unfunded payer skips the program-level batch with an
      // actionable note instead of mutating external state.
      return cmdVerifyPath(config, {
        allowFaucet: process.argv.slice(3).includes("--allow-faucet"),
      });
    case "console-snapshot": {
      const args = process.argv.slice(3);
      const num = (flag: string, fallback: number): number => {
        const i = args.indexOf(flag);
        if (i < 0) return fallback;
        const v = Number(args[i + 1]);
        if (!Number.isInteger(v) || v <= 0) throw new Error(`${flag} must be a positive integer`);
        return v;
      };
      return cmdConsoleSnapshot(config, {
        maxPools: num("--max-pools", 120),
        enrich: num("--enrich", 24),
        maxAgeHours: num("--max-age-hours", 24),
      });
    }
    case "publish-snapshot": {
      const args = process.argv.slice(3);
      const num = (flag: string, fallback: number): number => {
        const i = args.indexOf(flag);
        if (i < 0) return fallback;
        const v = Number(args[i + 1]);
        if (!Number.isInteger(v) || v <= 0) throw new Error(`${flag} must be a positive integer`);
        return v;
      };
      return cmdPublishSnapshot(config, {
        maxPools: num("--max-pools", 120),
        enrich: num("--enrich", 24),
        maxAgeHours: num("--max-age-hours", 24),
      });
    }
    case "verify-snapshot": {
      const [artifact, prov] = process.argv.slice(3);
      if (!artifact || !prov) {
        console.error("usage: grave-indexer verify-snapshot <artifact.json> <provenance.json>");
        return 1;
      }
      return cmdVerifySnapshot(artifact, prov);
    }
    case "release-latest": {
      const repo = process.argv.slice(3).find((a) => !a.startsWith("--"));
      if (!repo) {
        console.error("usage: grave-indexer release-latest <owner/repo>");
        return 1;
      }
      return cmdReleaseLatest(repo);
    }
    case "verify-release-assets": {
      const argv = process.argv.slice(3);
      const repo = argv.find((a) => !a.startsWith("--"));
      const scope = argv.includes("--scope") ? argv[argv.indexOf("--scope") + 1] : undefined;
      const tag = argv.includes("--tag") ? argv[argv.indexOf("--tag") + 1] : undefined;
      const expected = argv.includes("--expected-tag") ? argv[argv.indexOf("--expected-tag") + 1] : undefined;
      if (!repo || !scope || !tag || !expected || !(["versioned", "latest"] as const).includes(scope as AssetScope)) {
        console.error("usage: grave-indexer verify-release-assets <owner/repo> --tag <versioned-tag> --scope versioned|latest --expected-tag <versioned-tag>");
        return 1;
      }
      return cmdVerifyReleaseAssets({ repository: repo, tag, scope: scope as AssetScope, expectedTag: expected });
    }
    case "verify-local-release-assets": {
      const argv = process.argv.slice(3);
      const dir = argv.includes("--dir") ? argv[argv.indexOf("--dir") + 1] : undefined;
      const expected = argv.includes("--expected-tag") ? argv[argv.indexOf("--expected-tag") + 1] : undefined;
      if (!dir || !expected) {
        console.error("usage: grave-indexer verify-local-release-assets --dir <dir> --expected-tag <versioned-tag>");
        return 1;
      }
      return cmdVerifyLocalReleaseAssets({ dir, expectedTag: expected });
    }
    case "stable-pointer-current": {
      const repo = process.argv.slice(3).find((a) => !a.startsWith("--"));
      if (!repo) {
        console.error("usage: grave-indexer stable-pointer-current <owner/repo>");
        return 1;
      }
      return cmdStablePointerCurrent(repo);
    }
    case "stable-pointer-build": {
      const argv = process.argv.slice(3);
      const repo = argv.find((a) => !a.startsWith("--"));
      const tag = argv.includes("--tag") ? argv[argv.indexOf("--tag") + 1] : undefined;
      const expected = argv.includes("--expected-tag") ? argv[argv.indexOf("--expected-tag") + 1] : undefined;
      if (!repo || !tag || !expected) {
        console.error("usage: grave-indexer stable-pointer-build <owner/repo> --tag <versioned-tag> --expected-tag <versioned-tag>");
        return 1;
      }
      return cmdStablePointerBuild({ repository: repo, tag, expectedTag: expected });
    }
    case "verify-stable": {
      const argv = process.argv.slice(3);
      const repo = argv.find((a) => !a.startsWith("--"));
      const expected = argv.includes("--expected-tag") ? argv[argv.indexOf("--expected-tag") + 1] : undefined;
      if (!repo || !expected) {
        console.error("usage: grave-indexer verify-stable <owner/repo> --expected-tag <versioned-tag>");
        return 1;
      }
      return cmdVerifyStable({ repository: repo, expectedTag: expected });
    }
    case "health":
      return cmdHealth(config);
    default:
      console.log(`grave-indexer — Phase 2 evidence pipeline

Usage:
  grave-indexer discover       Run one Raydium V4 discovery cycle (DISCOVERY_RPC_URL, default mainnet-beta)
  grave-indexer collect        Issue + verify evidence bundles for live pools (from the discovery ledger)
  grave-indexer verify-path    Run the devnet evidence-path verification matrix
  grave-indexer console-snapshot
                               Produce the typed secret-free console artifact
                               [--max-pools 120] [--enrich 24] [--max-age-hours 24]
  grave-indexer publish-snapshot
                               Generate + validate + stage the console artifact with its
                               provenance sidecar and SHA-256 checksum (manual publication
                               pipeline; [--max-pools] [--enrich] [--max-age-hours])
  grave-indexer verify-snapshot <artifact.json> <provenance.json>
                               Re-verify an artifact: strict schema-v2 parse + SHA-256/
                               byte-length integrity + the independent completeness
                               contract (no completeness failure marker; the sidecar's
                               enriched count must exist, be well-formed and match the
                               artifact; the artifact must be non-empty)
  grave-indexer release-latest <owner/repo>
                               LEGACY (non-production) rollback-pointer discovery against
                               the retired repo-wide latest designation: kind=none ONLY
                               on a genuine HTTP 404; auth/permission/rate-limit/outage/
                               malformed failures exit non-zero (never guessed). The
                               production mechanism is stable-pointer-current over the
                               dedicated refs/tags/console-snapshot-prod reference
  grave-indexer verify-release-assets <owner/repo> --tag <tag> --scope versioned|latest --expected-tag <tag>
                               Same-release verification of snapshot + provenance +
                               checksum. --scope versioned is the PRODUCTION mechanism;
                               --scope latest is LEGACY (non-production): it additionally
                               requires the retired repo-wide latest designation to equal
                               the expected tag
  grave-indexer stable-pointer-current <owner/repo>
                               Read the DEDICATED refs/tags/console-snapshot-prod stable
                               reference (the production rollback-pointer discovery)
  grave-indexer verify-stable <owner/repo> --expected-tag <tag>
                               Verify the FULL production identity chain over the
                               dedicated stable reference: ref → annotated pointer tag
                               object → pointer JSON → versioned release → assets
  grave-indexer health         Print the latest health snapshot

Key env (see docs/ORACLE_PIPELINE.md):
  ORACLE_KEY_FILE              Oracle key file (0600, outside any repo) — never logged
  ACTIVITY_ORACLE_KEY          Base58 32-byte oracle seed (discouraged; file preferred)
  PAYER_KEY_FILE               Fee-payer key file (0600, outside any repo) — fund ≥0.01 SOL devnet for program-level cases
  DISCOVERY_RPC_URL            Discovery endpoint (default https://api.mainnet-beta.solana.com)
  DEVNET_RPC_URL               Verification endpoint (default https://api.devnet.solana.com)
  ORACLE_IS_REGISTERED         true once a dedicated oracle key is registered on chain (9.5)`);
      return command === "help" ? 0 : 1;
  }
}

const invoked = process.argv[1]?.includes("cli");
if (invoked) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}

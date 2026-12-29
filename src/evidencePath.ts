// SPDX-License-Identifier: Apache-2.0
//
// Evidence-path verification — the Phase 2 acceptance harness.
//
// Runs the full verification matrix against the DEPLOYED devnet
// GraveScanner (NS-3, assigned per DR-002:
// EFJpKtWx5gDnc4Hh6GEEgPLUrPh377E4Nfic8jsJAQJL — deployed and accepted
// on-chain 2026-11-12 per graveyield-protocol/docs/DEVNET.md; the NS-2
// deployment CuQZes…Ao54 is a preserved legacy record) and against live
// chain data, producing a structured pass/fail report.
//
// DEPLOYMENT GATING (review-enforced): the harness resolves the actual
// program-account existence FIRST (src/deploymentState.ts). Program-level
// simulations run ONLY when both programs are deployed and initialized;
// a pending deployment yields an explicit skip, a partial deployment or
// a mis-initialized configuration surfaces the exact problems and never
// silently masquerades as "pending". A missing config account alone is
// never treated as proof a program is undeployed.
//
// FAUCET POLICY (review-enforced): `allowFaucet` is strict opt-in. The
// default run is read-only — no airdrop is ever requested and no external
// state is mutated; funding-dependent runs explicitly opt in.
//
// LIVE PROGRAM-LEVEL CASES (via record_launch_price — the attestation
// prologue — precompile presence, precompile offset pinning and oracle
// authorization are SHARED code with evaluate_pool_phase_1/2, so the
// 6024/6025/6026 outcomes transfer verbatim to the C1 path):
//
//   1. missing-precompile      → AttestationMissing (6024)
//   2. tampered-signature      → rejected by the ed25519 PRECOMPILE
//                                itself (no GraveYield custom code)
//   3. non-canonical-offsets   → InvalidAttestationOffsets (6025)
//   4. unauthorized-signer     → AttestationOracleMismatch (6026)
//   5. malformed-msg-length    → Anchor decode failure (no custom code)
//   6. canonical-bundle        → reaches the authorization equality and
//                                reverts 6026 UNLESS the signing key IS
//                                the configured launch-price oracle
//                                (owner-gated, open item 9.5)
//   + phase1-precondition (observational): evaluate_pool_phase_1 on a
//     pool without a LaunchPrice PDA fails at account validation —
//     documenting the hard record_launch_price → phase1 ordering.
//
// LIVE VERIFIER-LEVEL CASES (EvidenceVerifier against real SlotHashes /
// ProtocolConfig data — the checks the oracle equality currently gates
// on chain):
//
//   7. tampered-binding        → ATTESTATION_BINDING (6027 analogue)
//   8. future-timestamp        → ATTESTATION_TIMESTAMP (6028 analogue)
//   9. stale-slot              → ATTESTATION_STALE (6029 analogue)
//   10. slot-hash-mismatch      → ATTESTATION_SLOT_HASH (6030 analogue)
//   11. replayed-evidence       → ATTESTATION_REPLAY (journal)
//   12. canonical-bundle        → verifier "oracle-gated" outcome (all
//                                properties proven; key equality is the
//                                single remaining gate)
//
// All signatures are produced by EPHEMERAL devnet keys generated inside
// the run; no key material is serialized into the report (reports carry
// public keys and signatures only). Simulations never persist state.
// The fee payer is loaded from PAYER_KEY_FILE when provided (owner-funded
// devnet key — custody rules in docs/ORACLE_PIPELINE.md); otherwise it is
// ephemeral and dies with the run. Reports carry only the payer's PUBLIC
// address.
// Real submission stays opt-in (SUBMIT=1) and is NOT exercised by the
// default run — see the "no live salvage until verified" gate.

import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import nacl from "tweetnacl";
import {
  GraveYieldClient,
  buildAttestationMessage,
  buildEd25519VerifyInstruction,
  buildLaunchPriceMessage,
  buildRecordLaunchPriceIx,
  buildLaunchPriceEd25519VerifyInstruction,
  decodeGraveYieldError,
  decodeGraveYieldErrorCode,
  fetchScannerProtocolConfig,
  fetchSlotHashesSnapshot,
  scannerProtocolConfigPda,
  SlotHashesAccountInvalidError,
  ATTESTATION_MSG_LEN,
  LAUNCH_PRICE_MSG_OFFSET,
  type DecodedGraveYieldError,
  type SlotHashEntry,
} from "@graveyield/sdk";
import { verifyEvidenceBundle, type VerificationCheckId, type VerifyResult } from "./verify.js";
import {
  resolveDeploymentState,
  type DeploymentClassification,
  type DeploymentState,
} from "./deploymentState.js";
import { ReplayJournal } from "./journal.js";
import {
  buildEvidenceBundle,
  buildEvidenceMessage,
  type BuildEvidenceBundleInput,
  type EvidenceBundle,
} from "./evidence.js";
import {
  generateDisposableOracleSigner,
  publicKeyFingerprint,
  resolvePayerKeypair,
  signAttestationMessage,
  signLaunchPriceMessage,
  type OracleSigner,
} from "./sign.js";
import type { Cluster, DestinationCluster } from "./provenance.js";

export interface EvidencePathExpectation {
  result: "reject" | "accept";
  /** Expected GraveYield custom error (program-level cases). */
  errorCode?: number;
  errorName?: string;
  /** Expected verifier failed check (verifier-level cases). */
  failedCheck?: VerificationCheckId;
  /** Acceptable set — some failures surface at more than one stage
   *  (e.g. the binding echo fires at parse time OR at the verifier
   *  stage; both are the 6027 analogue). */
  failedCheckAny?: VerificationCheckId[];
  /** "custom" (GraveYield custom error) | "precompile" | "anchor-decode" | "none". */
  errorFamily?: "custom" | "precompile" | "anchor-decode" | "none";
}

export interface EvidencePathCaseReport {
  caseId: string;
  layer: "program-live" | "verifier-live" | "journal";
  description: string;
  expectation: EvidencePathExpectation;
  observed: {
    simErr?: string | null;
    decoded?: { code: number; hex: string; name: string; program: string } | null;
    failedCheck?: string;
    note?: string;
  };
  pass: boolean;
  skipped?: boolean;
}

export interface EvidencePathReport {
  cluster: DestinationCluster;
  scannerProgramId: string;
  configuredActivityOracle: string | null;
  configuredLaunchPriceOracle: string | null;
  generatedAtUnixMs: number;
  /** Public fingerprint of the ephemeral devnet oracle used for signing. */
  ephemeralOracle: string;
  payerFunded: boolean;
  /** Public devnet address of the fee payer (public data, never a secret).
   *  Empty string when the program-level stage never ran (non-ready
   *  deployment state) and no payer was resolved. */
  payerAddress: string;
  /** Explicit deployment-state classification backing the run (see
   *  deploymentState.ts — program-level stages run ONLY when "ready"). */
  deployment: {
    classification: DeploymentClassification;
    problems: string[];
  };
  cases: EvidencePathCaseReport[];
  allPass: boolean;
}

interface SimOutcome {
  err: string | null;
  logs: string[];
  decoded: DecodedGraveYieldError | undefined;
}

/**
 * web3.js 3.x returns simulation errors as STRUCTURED objects with BigInt
 * fields (e.g. `{InstructionError: [0n, {Custom: 6024n}]}`), so the
 * `String(err)` form used under 1.x/1.99 ("custom program error: 0x1788")
 * no longer exists. Serialize structurally (BigInt-safe) for the report,
 * and extract the custom program code directly from the structure.
 */
function simErrToString(err: unknown): string | null {
  if (err === null || err === undefined) return null;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
  } catch {
    return String(err);
  }
}

/** Depth-first search for a `{Custom: N}` / `{custom: N}` node (numbers or BigInts). */
function decodeCustomCode(err: unknown): number | undefined {
  const walk = (v: unknown): number | undefined => {
    if (Array.isArray(v)) {
      for (const x of v) {
        const hit = walk(x);
        if (hit !== undefined) return hit;
      }
      return undefined;
    }
    if (v && typeof v === "object") {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if ((k === "Custom" || k === "custom") && (typeof val === "number" || typeof val === "bigint")) {
          return Number(val);
        }
        const hit = walk(val);
        if (hit !== undefined) return hit;
      }
    }
    return undefined;
  };
  return walk(err);
}

async function simulateTx(
  connection: Connection,
  tx: Transaction,
  signers: Keypair[],
): Promise<SimOutcome> {
  const { blockhash } = await connection.getLatestBlockhash("finalized");
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0]?.publicKey ?? (await Keypair.generate()).publicKey;
  tx.sign(...signers);
  const sim = await connection.simulateTransaction(tx);
  const rawErr: unknown = sim.value.err;
  const err = simErrToString(rawErr);
  const logs = sim.value.logs ?? [];
  // Decode order: (1) structured `{Custom: N}` from the error object,
  // (2) thrown-style message string, (3) program logs ("custom program
  // error: 0x…"). decodeGraveYieldErrorCode only recognizes codes in the
  // GraveYield tables, so unrelated custom codes stay `undefined`.
  const customCode = rawErr ? decodeCustomCode(rawErr) : undefined;
  const decoded =
    (customCode !== undefined ? decodeGraveYieldErrorCode(customCode) : undefined) ??
    (err ? decodeGraveYieldError(err) : undefined) ??
    (logs.length > 0 ? decodeGraveYieldError(logs.join("\n")) : undefined);
  return { err, logs, decoded };
}

function classifySim(outcome: SimOutcome): { family: "custom" | "precompile" | "anchor-decode" | "none" } {
  if (outcome.decoded) return { family: "custom" };
  if (outcome.err === null) return { family: "none" };
  // A GraveYield custom error would have decoded; a precompile signature
  // failure surfaces as a non-custom program error (the precompile aborts
  // the transaction before the scanner runs).
  return { family: "precompile" };
}

function programCase(
  caseId: string,
  description: string,
  expectation: EvidencePathExpectation,
  outcome: SimOutcome,
): EvidencePathCaseReport {
  const observed: EvidencePathCaseReport["observed"] = {
    simErr: outcome.err,
    decoded: outcome.decoded
      ? {
          code: outcome.decoded.code,
          hex: outcome.decoded.hex,
          name: outcome.decoded.name,
          program: outcome.decoded.program,
        }
      : null,
  };
  let pass = false;
  if (expectation.errorCode !== undefined) {
    pass = outcome.decoded?.code === expectation.errorCode;
  } else if (expectation.errorFamily === "precompile") {
    pass = outcome.err !== null && !outcome.decoded;
  } else if (expectation.errorFamily === "anchor-decode") {
    pass = outcome.err !== null && !outcome.decoded;
  } else if (expectation.result === "accept") {
    pass = outcome.err === null;
  }
  return { caseId, layer: "program-live", description, expectation, observed, pass };
}

function synthAddress(seed: number): PublicKey {
  return new PublicKey(new Uint8Array(32).fill(seed));
}

/**
 * Run the evidence-path verification matrix. See the module header for
 * the case catalogue. `oracle` (optional) supplies the devnet oracle
 * signer; when absent, an ephemeral key is generated for the run
 * (recommended — the key never leaves memory).
 *
 * Deployment gating: the matrix resolves the ACTUAL deployment state
 * FIRST (program-account existence — never inferred from a missing
 * config account). Program-level cases run ONLY when BOTH programs are
 * deployed AND initialized ("ready"); for a genuinely pending deployment
 * they are reported as an explicit skip, and a partial or inconsistent
 * deployment surfaces the exact problems in `report.deployment`.
 *
 * Faucet policy: `allowFaucet` is STRICT opt-in. A default run never
 * requests an airdrop and never mutates external state; funding-dependent
 * runs explicitly pass `allowFaucet: true` (or provide a pre-funded
 * `payer`). An unfunded payer skips the program-level batch with an
 * actionable note instead of triggering an airdrop.
 */
export async function runEvidencePathVerification(opts: {
  connection: Connection;
  cluster: DestinationCluster;
  scannerProgramId: PublicKey;
  vaultProgramId: PublicKey;
  oracle?: OracleSigner;
  /** Pre-funded fee payer (e.g. loaded from PAYER_KEY_FILE by the caller).
   *  When absent, the harness resolves PAYER_KEY_FILE from the env and
   *  falls back to an ephemeral payer. */
  payer?: Keypair;
  /** STRICT opt-in: request a devnet airdrop for an unfunded payer.
   *  Default false — read-only runs never mutate external state. */
  allowFaucet?: boolean;
  /** When false, strictly disables payer resolution, balance checks,
   *  airdrops, and all program-level `simulateTransaction` paths so only
   *  read-only RPC calls (`getAccountInfo`, `getSlot`) are reachable. */
  allowSimulation?: boolean;
  /** Injected clock for deterministic verifier tests. */
  nowUnixSeconds?: number;
}): Promise<EvidencePathReport> {
  const connection = opts.connection;
  const scannerProgramId = opts.scannerProgramId;
  const vaultProgramId = opts.vaultProgramId;
  const oracle = opts.oracle ?? (await generateDisposableOracleSigner());

  // ---- Deployment state FIRST: program-account existence decides whether
  // program-level simulations may run at all.
  const deploymentState = await resolveDeploymentState(connection, scannerProgramId, vaultProgramId);

  // ---- Live on-chain configuration context
  let configuredActivityOracle: string | null = null;
  let configuredLaunchPriceOracle: string | null = null;
  try {
    const pda = scannerProtocolConfigPda(scannerProgramId);
    const cfg = await fetchScannerProtocolConfig(connection, pda);
    if (cfg) {
      configuredActivityOracle = cfg.activityOracle.toBase58();
      configuredLaunchPriceOracle = cfg.launchPriceOracle.toBase58();
    }
  } catch {
    // Report continues with nulls; the config-dependent cases note it.
  }

  const cases: EvidencePathCaseReport[] = [];
  const nowUnixSeconds = opts.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  // =====================================================================
  // Verifier-level cases — always runnable (RPC read-only), no funding.
  // =====================================================================
  const verifierCases = await runVerifierLevelCases({
    connection,
    cluster: opts.cluster,
    scannerProgramId,
    vaultProgramId,
    oracle,
    configuredActivityOracle,
    nowUnixSeconds,
  });
  cases.push(...verifierCases);

  // =====================================================================
  // Program-level cases — need BOTH programs deployed AND initialized,
  // plus a funded payer for the `init` stage of record_launch_price
  // (account validation precedes the handler, so even failing cases pay
  // rent from the payer inside simulation). Nothing here runs against a
  // partially-deployed or pending cluster.
  // =====================================================================
  let payerFunded = false;
  let payerAddress = "";
  if (opts.allowSimulation === false) {
    cases.push({
      caseId: "program-level-batch",
      layer: "program-live",
      description:
        "Program-level attestation cases (6024/6025/6026 live) — SKIPPED: strictly read-only mode (allowSimulation: false; payer resolution, faucet, and simulateTransaction are disabled).",
      expectation: { result: "reject", errorFamily: "custom" },
      observed: { note: "skipped — read-only mode (allowSimulation: false)" },
      pass: true,
      skipped: true,
    });
  } else if (deploymentState.classification !== "ready") {
    const reason = deploymentNotReadyReason(deploymentState);
    cases.push({
      caseId: "program-level-batch",
      layer: "program-live",
      description: `Program-level attestation cases (6024/6025/6026 live) — NOT RUN: ${reason} (program-level simulations never execute against programs that are absent or inconsistent).`,
      expectation: { result: "reject", errorFamily: "custom" },
      observed: { note: `skipped — ${reason}` },
      pass: true, // a skip is not a failure; the classification carries the signal
      skipped: true,
    });
  } else {
    const { payer, funded } = await resolveFundedPayer(connection, {
      ...(opts.payer ? { payer: opts.payer } : {}),
      allowFaucet: opts.allowFaucet === true && opts.cluster !== "mainnet-beta",
    });
    payerFunded = funded;
    payerAddress = payer.publicKey.toBase58();

    if (!payerFunded) {
      cases.push({
        caseId: "program-level-batch",
        layer: "program-live",
        description:
          "Program-level attestation cases (6024/6025/6026 live) — SKIPPED: no funded payer for the record_launch_price init stage. No faucet was requested (read-only default). Owner action: fund a payer key file, export PAYER_KEY_FILE, and rerun — or explicitly opt in with allowFaucet: true.",
        expectation: { result: "reject", errorFamily: "custom" },
        observed: { note: "skipped — unfunded payer (no airdrop requested; faucet is strict opt-in)" },
        pass: true, // a skip is not a failure; the report marks it explicitly
        skipped: true,
      });
    } else {
      cases.push(...(await runProgramLevelCases({ connection, cluster: opts.cluster, scannerProgramId, vaultProgramId, oracle, payer })));
    }
  }

  const nonSkipped = cases.filter((c) => !c.skipped);
  return {
    cluster: opts.cluster,
    scannerProgramId: scannerProgramId.toBase58(),
    configuredActivityOracle,
    configuredLaunchPriceOracle,
    generatedAtUnixMs: Date.now(),
    ephemeralOracle: publicKeyFingerprint(oracle.publicKey),
    payerFunded,
    payerAddress,
    deployment: {
      classification: deploymentState.classification,
      problems: deploymentState.problems,
    },
    cases,
    allPass: nonSkipped.every((c) => c.pass),
  };
}

/** Human-exact reason string for a non-ready deployment classification. */
function deploymentNotReadyReason(state: DeploymentState): string {
  switch (state.classification) {
    case "deployment-pending":
      return "NS-3 deployment pending — neither program account exists on this cluster yet (owner executes the deployment per graveyield-protocol docs/DEVNET.md)";
    case "partial-deployment":
      return `partial deployment — ${state.problems.join("; ")}`;
    case "inconsistent":
      return `deployed programs present but configuration inconsistent — ${state.problems.join("; ")}`;
    case "ready":
      return "ready";
  }
}

/**
 * Resolve the fee payer for program-level simulation stages.
 *
 * Funding policy (review-enforced): the faucet is STRICT opt-in. A
 * default run NEVER requests an airdrop — a missing balance skips the
 * funding-dependent work instead of mutating external state. Explicit
 * `allowFaucet: true` (or a pre-funded payer / PAYER_KEY_FILE) is the
 * only way an airdrop is attempted.
 */
export async function resolveFundedPayer(
  connection: Pick<Connection, "getBalance" | "requestAirdrop">,
  opts: { payer?: Keypair; allowFaucet?: boolean },
): Promise<{ payer: Keypair; funded: boolean; airdropAttempted: boolean }> {
  const payer = opts.payer ?? (await resolvePayerKeypair()) ?? (await Keypair.generate());
  let funded = (await connection.getBalance(payer.publicKey)) > 0;
  let airdropAttempted = false;
  if (!funded && opts.allowFaucet === true) {
    airdropAttempted = true;
    try {
      await connection.requestAirdrop(payer.publicKey, 0.5 * 1_000_000_000);
      funded = (await connection.getBalance(payer.publicKey)) > 0;
    } catch {
      funded = false;
    }
  }
  return { payer, funded, airdropAttempted };
}

// ======================================================================
// Verifier-level cases
// ======================================================================

async function runVerifierLevelCases(ctx: {
  connection: Connection;
  cluster: DestinationCluster;
  scannerProgramId: PublicKey;
  vaultProgramId: PublicKey;
  oracle: OracleSigner;
  configuredActivityOracle: string | null;
  nowUnixSeconds: number;
}): Promise<EvidencePathCaseReport[]> {
  const { connection, cluster, scannerProgramId, vaultProgramId, oracle, nowUnixSeconds } = ctx;
  const derivationCluster: Cluster =
    cluster === "local-mainnet-fork" || cluster === "testnet" ? "mainnet-beta" : cluster;
  const reports: EvidencePathCaseReport[] = [];
  const journal = new ReplayJournal(null); // in-memory journal for the run

  // Canonical slot-hash resolution: ONE validated SlotHashes sysvar
  // snapshot fetched EXACTLY ONCE per verifier-level run — the same
  // single-parser SDK reader the issuers use (`fetchSlotHashesSnapshot`).
  // BOTH the recent (slot, hash) issuance pair AND every resolver lookup
  // derive from that single in-memory snapshot, so issuance and
  // verification provably share the same snapshot and no second
  // SlotHashes RPC read can occur (regression-tested in
  // test/evidencePathSnapshot.test.ts). The resolver deliberately does
  // NOT use `getBlock(slot).blockhash`: on agave 3.x that value is not
  // the SlotHashes entry for the slot (lifecycle-rehearsal finding F1),
  // so a getBlock-based mirror would disagree with the on-chain 6030
  // check the verifier mirrors.
  type SnapshotOutcome =
    | { kind: "ok"; entries: SlotHashEntry[] }
    | { kind: "sysvar-missing" }
    | { kind: "sysvar-invalid"; reason: string }
    | { kind: "rpc-failure"; message: string };
  let outcome: SnapshotOutcome;
  try {
    const entries = await fetchSlotHashesSnapshot(connection);
    outcome = entries ? { kind: "ok", entries } : { kind: "sysvar-missing" };
  } catch (err) {
    if (err instanceof SlotHashesAccountInvalidError) {
      // Structurally invalid sysvar — fail closed, carrying the parser's
      // structured detail (never repaired, never substituted).
      outcome = { kind: "sysvar-invalid", reason: err.message };
    } else {
      // Genuine RPC failure on the initial fetch — classified EXPLICITLY
      // as an infrastructure outcome. It is never swallowed, never
      // misreported as a stale-evidence rejection, and never silently
      // converted into "valid evidence available".
      outcome = {
        kind: "rpc-failure",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // In-memory resolver: reads ONLY the single snapshot fetched above.
  // Performs no RPC reads of any kind — every lookup is a find over the
  // already-validated entries. `indeterminate` stays false here by
  // design: a successfully fetched snapshot is deterministic in-memory
  // state, and the not-ok paths are handled explicitly below (they never
  // reach bundle construction).
  const okEntries = outcome.kind === "ok" ? outcome.entries : null;
  const memoResolver = async (
    slot: number,
  ): Promise<{ hash: Uint8Array | null; indeterminate: boolean }> => {
    if (!okEntries) return { hash: null, indeterminate: false }; // fail closed
    const found = okEntries.find((e) => e.slot === slot);
    return { hash: found ? found.hash : null, indeterminate: false };
  };

  const unavailableVerifierCases = (detail: string): EvidencePathCaseReport[] => {
    const skipCase = (id: string, description: string): EvidencePathCaseReport => ({
      caseId: id,
      layer: "verifier-live",
      description: `${description} — SKIPPED: ${detail}.`,
      expectation: { result: "reject" },
      observed: { note: `skipped — ${detail}` },
      pass: true,
      skipped: true,
    });
    return [
      skipCase("canonical-bundle-verifier", "Verifier-level canonical bundle (oracle-gated)"),
      skipCase("tampered-binding", "Verifier rejects a bundle whose binding was tampered"),
      skipCase("future-timestamp", "Verifier rejects a future last-swap timestamp"),
      skipCase("stale-slot", "Verifier rejects a bundle issued far outside the SlotHashes window"),
      skipCase("slot-hash-mismatch", "Verifier rejects a wrong slot hash"),
      skipCase("replayed-evidence", "Journal rejects replayed identical evidence"),
    ];
  };

  if (outcome.kind === "rpc-failure") {
    // Genuine transient RPC failure on the initial snapshot fetch: report
    // the verifier cases as an explicit INDETERMINATE infrastructure
    // failure — NOT a skip-as-pass, NOT stale evidence. `allPass` flips
    // false so the smoke fails loudly until RPC access is restored.
    const rpcMessage = outcome.message;
    const indeterminateCase = (id: string, description: string): EvidencePathCaseReport => ({
      caseId: id,
      layer: "verifier-live",
      description: `${description} — INDETERMINATE: genuine RPC failure while reading the canonical SlotHashes sysvar (infrastructure error — not a stale-evidence rejection and not a pass; rerun the smoke once RPC access is restored).`,
      expectation: { result: "reject" },
      observed: { note: `indeterminate — SlotHashes sysvar RPC failure: ${rpcMessage}` },
      pass: false,
    });
    return [
      indeterminateCase("canonical-bundle-verifier", "Verifier-level canonical bundle (oracle-gated)"),
      indeterminateCase("tampered-binding", "Verifier rejects a bundle whose binding was tampered"),
      indeterminateCase("future-timestamp", "Verifier rejects a future last-swap timestamp"),
      indeterminateCase("stale-slot", "Verifier rejects a bundle issued far outside the SlotHashes window"),
      indeterminateCase("slot-hash-mismatch", "Verifier rejects a wrong slot hash"),
      indeterminateCase("replayed-evidence", "Journal rejects replayed identical evidence"),
    ];
  }
  if (outcome.kind === "sysvar-missing") {
    // Missing canonical data: explicit fail-closed skip for the verifier
    // cases that require a valid evidence pair (never misreported as an
    // infrastructure failure and never silently run with manufactured
    // evidence).
    return unavailableVerifierCases(
      "canonical SlotHashes sysvar account not found on this cluster — fail-closed: no evidence pair can be issued",
    );
  }
  if (outcome.kind === "sysvar-invalid") {
    // Structurally invalid canonical data: explicit fail-closed skip with
    // the structured detail surfaced.
    const reason = outcome.reason;
    return unavailableVerifierCases(
      `canonical SlotHashes sysvar structurally invalid — fail-closed: ${reason}`,
    );
  }

  // Issuance pair: derived DIRECTLY from the same validated snapshot
  // (newest entry — identical selection semantics to the SDK's
  // `fetchRecentSlotHash`, whose SEPARATE sysvar fetch this replaces).
  // Never a slot manufactured by `getSlot()` arithmetic (slots can be
  // skipped) and never a getBlock blockhash. This is the SDK's canonical
  // pairing contract; the "canonical bundle" case below must itself be
  // canonical evidence from the SAME snapshot the resolver serves.
  const recent: SlotHashEntry | null = outcome.entries[0] ?? null;
  if (!recent) {
    // The snapshot read succeeded but contains zero entries — no evidence
    // pair exists yet; fail closed exactly like a missing sysvar.
    return unavailableVerifierCases(
      "canonical SlotHashes sysvar is present but contains no entries — fail-closed: no evidence pair can be issued",
    );
  }
  const issuedSlot = recent.slot;
  const slotHash: Uint8Array = recent.hash;

  // Read nowSlot AFTER the SlotHashes snapshot so normal slot advancement
  // between the two RPC calls cannot leave nowSlot < issuedSlot, and floor
  // at issuedSlot so a load-balanced RPC node lagging 1+ slots behind the
  // node that served the validated SlotHashes sysvar cannot cause
  // ATTESTATION_SLOT to trip before ATTESTATION_SLOT_HASH / ATTESTATION_REPLAY.
  // Because `issuedSlot` was just observed in the canonical SlotHashes sysvar,
  // the chain tip is provably >= issuedSlot; verifyEvidenceBundle itself
  // stays strictly fail-closed on `0 < issued_slot <= now_slot`.
  const nowSlot = Math.max(Number(await connection.getSlot()), issuedSlot);

  const poolAddress = synthAddress(0xa1); // synthetic pool for the report run
  const ammProgramId = new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
  const baseMint = synthAddress(0xb1);
  const quoteMint = new PublicKey("So11111111111111111111111111111111111111112");
  const lastSwapUnixTs = nowUnixSeconds - 90 * 24 * 3600; // 90 days stale → the derelict shape

  const canonical = buildEvidenceBundle({
    destination: {
      cluster,
      scannerProgramId,
      protocolConfigPda: scannerProtocolConfigPda(scannerProgramId),
    },
    poolIdentity: {
      ammProgramId: ammProgramId.toBase58(),
      poolAddress: poolAddress.toBase58(),
      baseMint: baseMint.toBase58(),
      quoteMint: quoteMint.toBase58(),
      lpMint: synthAddress(0xc1).toBase58(),
      coinVault: synthAddress(0xd1).toBase58(),
      pcVault: synthAddress(0xe1).toBase58(),
    },
    activity: { lastSwapUnixTs, lastSwapSlot: issuedSlot, lastSwapSignature: "", derivationCluster },
    issuance: { issuedSlot, slotHash, issuedAtUnixMs: Date.now() },
    signature: signAttestationMessage(
      oracle,
      buildEvidenceMessage({ ammProgramId, poolAddress, lastSwapUnixTs, issuedSlot, slotHash }),
    ),
    oraclePublicKey: oracle.publicKey,
  });

  const verifyWithJournal = async (bundle: unknown, sharedJournal: ReplayJournal): Promise<VerifyResult> =>
    verifyEvidenceBundle(connection, cluster, bundle, {
      journal: sharedJournal,
      nowUnixSeconds,
      nowSlot,
      ...(ctx.configuredActivityOracle !== null
        ? { expectedOracle: new PublicKey(ctx.configuredActivityOracle) }
        : {}),
      expectedScannerProgramId: scannerProgramId,
      slotHashResolver: memoResolver,
    });

  // Mutation cases run with the run's OWN oracle substituted as the
  // configured oracle (expectedOracle) — the on-chain check order gates
  // every case at the oracle equality first, so without this substitution
  // each mutation would merely repeat the authorization gate instead of
  // isolating its own on-chain analogue. The canonical case above runs
  // against the LIVE configured oracle and therefore reports the real
  // deployment gate.
  const verifyMutation = async (bundle: unknown, sharedJournal: ReplayJournal): Promise<VerifyResult> =>
    verifyEvidenceBundle(connection, cluster, bundle, {
      journal: sharedJournal,
      nowUnixSeconds,
      nowSlot,
      expectedOracle: oracle.publicKey,
      slotHashResolver: memoResolver,
    });

  const asReport = (
    caseId: string,
    description: string,
    expectation: EvidencePathExpectation,
    result: VerifyResult,
  ): EvidencePathCaseReport => {
    const firstFailure = result.firstFailure;
    const observed: EvidencePathCaseReport["observed"] = {
      ...(firstFailure !== undefined ? { failedCheck: firstFailure.id } : {}),
      ...(firstFailure?.detail !== undefined ? { note: firstFailure.detail } : {}),
    };
    let pass: boolean;
    if (result.outcome === "indeterminate") {
      pass = false;
    } else if (expectation.failedCheck) {
      pass = firstFailure?.id === expectation.failedCheck;
    } else if (expectation.failedCheckAny) {
      pass = firstFailure !== undefined && expectation.failedCheckAny.includes(firstFailure.id);
    } else if (expectation.result === "accept") {
      pass = result.outcome === "verified";
    } else {
      pass = result.outcome === "rejected";
    }
    return { caseId, layer: "verifier-live", description, expectation, observed, pass };
  };

  // 12. canonical bundle → all properties pass; oracle gate decides the
  //     final outcome ("verified" when the signer IS the configured
  //     oracle — e.g. after 9.5 resolution — otherwise "oracle-gated").
  const canonicalResult = await verifyWithJournal(canonical, journal);
  const oracleIsConfigured =
    ctx.configuredActivityOracle !== null &&
    ctx.configuredActivityOracle === oracle.publicKey.toBase58();
  reports.push(
    asReport(
      "canonical-bundle-verifier",
      "Verifier accepts a canonical bundle: every property (well-formedness, signature, binding, timestamp, slot sanity, SlotHashes hash, freshness, replay) proven against live chain data",
      oracleIsConfigured
        ? { result: "accept" }
        : { result: "reject", failedCheck: "ATTESTATION_ORACLE" },
      canonicalResult,
    ),
  );

  // 7. tampered binding: re-point the bundle at a different pool while
  //    keeping the original (valid) attestation bytes. The echo rule
  //    fires at parse time (BUNDLE_WELLFORMED) — the 6027 analogue.
  const tamperedBinding = structuredClone(canonical);
  tamperedBinding.poolIdentity = { ...tamperedBinding.poolIdentity, poolAddress: synthAddress(0xa2).toBase58() };
  reports.push(
    asReport(
      "tampered-binding",
      "Verifier rejects a bundle whose pool binding disagrees with the signed message (6027 analogue; surfaces at the parse-time echo rule)",
      { result: "reject", failedCheckAny: ["BUNDLE_WELLFORMED", "ATTESTATION_BINDING"] },
      await verifyMutation(tamperedBinding, journal),
    ),
  );

  // 8. future timestamp: signed attestation is valid but the claimed
  //    last-swap time postdates the clock — the on-chain 0 < ts <= now
  //    check must fail. Re-sign so only the timestamp property is wrong.
  const futureTs = nowUnixSeconds + 3600;
  const futureBundle = buildEvidenceBundle({
    ...bundleToInput(canonical),
    activity: { lastSwapUnixTs: futureTs, lastSwapSlot: issuedSlot, lastSwapSignature: "", derivationCluster },
    issuance: { issuedSlot, slotHash, issuedAtUnixMs: Date.now() },
    signature: signAttestationMessage(
      oracle,
      buildEvidenceMessage({ ammProgramId, poolAddress, lastSwapUnixTs: futureTs, issuedSlot, slotHash }),
    ),
    oraclePublicKey: oracle.publicKey,
  });
  reports.push(
    asReport(
      "future-timestamp",
      "Verifier rejects a future last-swap timestamp (6028 analogue)",
      { result: "reject", failedCheck: "ATTESTATION_TIMESTAMP" },
      await verifyMutation(futureBundle, journal),
    ),
  );

  // 9. stale slot: issued far outside the ~512-slot SlotHashes window.
  //    (Manufactured on purpose — this is a NEGATIVE case; the freshness
  //    gate rejects it before any hash resolution, exactly as on chain.)
  const staleSlot = Math.max(1, nowSlot - 10_000);
  const staleBundle = buildEvidenceBundle({
    ...bundleToInput(canonical),
    activity: { lastSwapUnixTs, lastSwapSlot: staleSlot, lastSwapSignature: "", derivationCluster },
    issuance: { issuedSlot: staleSlot, slotHash, issuedAtUnixMs: Date.now() },
    signature: signAttestationMessage(
      oracle,
      buildEvidenceMessage({ ammProgramId, poolAddress, lastSwapUnixTs, issuedSlot: staleSlot, slotHash }),
    ),
    oraclePublicKey: oracle.publicKey,
  });
  reports.push(
    asReport(
      "stale-slot",
      "Verifier rejects a bundle whose issued_slot aged out of the SlotHashes window (6029 analogue)",
      { result: "reject", failedCheck: "ATTESTATION_STALE" },
      await verifyMutation(staleBundle, journal),
    ),
  );

  // 10. slot-hash mismatch: right slot, wrong 32-byte hash.
  const wrongHash = new Uint8Array(32).fill(0x5a);
  const mismatchBundle = buildEvidenceBundle({
    ...bundleToInput(canonical),
    activity: { lastSwapUnixTs, lastSwapSlot: issuedSlot, lastSwapSignature: "", derivationCluster },
    issuance: { issuedSlot, slotHash: wrongHash, issuedAtUnixMs: Date.now() },
    signature: signAttestationMessage(
      oracle,
      buildEvidenceMessage({ ammProgramId, poolAddress, lastSwapUnixTs, issuedSlot, slotHash: wrongHash }),
    ),
    oraclePublicKey: oracle.publicKey,
  });
  reports.push(
    asReport(
      "slot-hash-mismatch",
      "Verifier rejects a bundle whose attested slot hash does not match the chain (6030 analogue)",
      { result: "reject", failedCheck: "ATTESTATION_SLOT_HASH" },
      await verifyMutation(mismatchBundle, journal),
    ),
  );

  // 11. replay: the SAME canonical bundle verified twice against the
  //     same journal — the second pass must fail ATTESTATION_REPLAY.
  await verifyMutation(canonical, journal);
  const replayResult = await verifyMutation(canonical, journal);
  reports.push(
    asReport(
      "replayed-evidence",
      "Journal rejects replayed identical (msg, pool, issuedSlot) evidence on second observation",
      { result: "reject", failedCheck: "ATTESTATION_REPLAY" },
      replayResult,
    ),
  );

  return reports;
}

function bundleToInput(b: EvidenceBundle): BuildEvidenceBundleInput {
  return {
    destination: {
      cluster: b.destination.cluster,
      scannerProgramId: new PublicKey(b.destination.scannerProgramId),
      protocolConfigPda: new PublicKey(b.destination.protocolConfigPda),
    },
    poolIdentity: b.poolIdentity,
    activity: b.activity,
    issuance: {
      issuedSlot: b.issuance.issuedSlot,
      slotHash: Uint8Array.from(Buffer.from(b.issuance.slotHashHex, "hex")),
      issuedAtUnixMs: b.issuance.issuedAtUnixMs,
    },
    signature: Uint8Array.from(Buffer.from(b.attestation.signatureHex, "hex")),
    oraclePublicKey: new PublicKey(b.attestation.oraclePublicKey),
    discoveryFingerprint: b.discoveryFingerprint,
    createdAtUnixMs: b.createdAtUnixMs,
  };
}

// ======================================================================
// Program-level cases (live, simulation-only, funded payer)
// ======================================================================

async function runProgramLevelCases(ctx: {
  connection: Connection;
  cluster: DestinationCluster;
  scannerProgramId: PublicKey;
  vaultProgramId: PublicKey;
  oracle: OracleSigner;
  payer: Keypair;
}): Promise<EvidencePathCaseReport[]> {
  const { connection, cluster, scannerProgramId, vaultProgramId, oracle, payer } = ctx;
  const client = new GraveYieldClient({
    connection,
    cluster: cluster === "testnet" ? "devnet" : cluster,
    graveScannerProgramId: scannerProgramId,
    graveVaultProgramId: vaultProgramId,
  });

  const ammProgramId = new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
  const poolAddress = synthAddress(0xf1);
  const baseMint = synthAddress(0xf2);
  const quoteMint = new PublicKey("So11111111111111111111111111111111111111112");
  const firstSwapSlot = 1;
  const firstSwapUnixTs = Math.floor(Date.now() / 1000) - 90 * 24 * 3600;
  const launchPriceQ64x64 = (1n << 64n) / 1000n; // 0.001 quote-per-base
  const { blockhash } = await connection.getLatestBlockhash("finalized");
  const issuedSlotHint = Number(await connection.getSlot()) - 8;

  // Canonical C2 attestation, signed by the EPHEMERAL devnet oracle.
  const c2Msg = buildLaunchPriceMessage({
    ammProgramId,
    poolAddress,
    baseMint,
    quoteMint,
    firstSwapSlot,
    firstSwapUnixTs,
    launchPriceQ64x64,
    issuedSlot: issuedSlotHint,
  });
  const c2Sig = signLaunchPriceMessage(oracle, c2Msg);

  const recordIx = buildRecordLaunchPriceIx({
    scannerProgramId,
    ammProgramId,
    poolAddress,
    baseMint,
    quoteMint,
    launchPriceQ64x64,
    msg: c2Msg,
    payer: payer.publicKey,
  });

  const canonicalPrecompile = buildLaunchPriceEd25519VerifyInstruction({
    signature: c2Sig,
    oraclePublicKey: oracle.publicKey,
    recordInstructionIndex: 1,
  });

  const reports: EvidencePathCaseReport[] = [];

  const runCase = async (
    caseId: string,
    description: string,
    expectation: EvidencePathExpectation,
    ixs: TransactionInstruction[],
  ): Promise<void> => {
    const tx = new Transaction();
    for (const ix of ixs) tx.add(ix);
    const outcome = await simulateTx(connection, tx, [payer]);
    reports.push(programCase(caseId, description, expectation, outcome));
  };

  // 1. missing-precompile → 6024
  await runCase(
    "missing-precompile",
    "record_launch_price without a preceding ed25519 verify instruction reverts AttestationMissing (6024) — the shared attestation prologue",
    { result: "reject", errorCode: 6024, errorName: "AttestationMissing" },
    [recordIx],
  );

  // 2. tampered-signature → precompile-level rejection (no custom code)
  const tamperedSig = Uint8Array.from(c2Sig);
  const flipIndex = 10;
  if (tamperedSig.length <= flipIndex) throw new Error("signature shorter than expected");
  tamperedSig.set([tamperedSig[flipIndex]! ^ 0x01], flipIndex);
  await runCase(
    "tampered-signature",
    "A corrupted 64-byte signature is rejected by the ed25519 precompile BEFORE the scanner program runs (runtime guarantees signature validity)",
    { result: "reject", errorFamily: "precompile" },
    [
      buildLaunchPriceEd25519VerifyInstruction({
        signature: tamperedSig,
        oraclePublicKey: oracle.publicKey,
        recordInstructionIndex: 1,
      }),
      recordIx,
    ],
  );

  // 3. non-canonical-offsets → 6025. The signature is GENUINE and the
  //    message span canonical, but the signature itself sits at a shifted
  //    offset inside the precompile instruction data (56 instead of the
  //    pinned 48) — runtime-valid (the precompile verifies whatever sits
  //    at the declared offset), and the program's sig-placement pin fires
  //    InvalidAttestationOffsets BEFORE the oracle-equality check
  //    (attestation.rs verify_ed25519_offsets_at: sig/pk pins at lines
  //    288–307 precede the oracle check at 310). This makes the offset pin
  //    observable on devnet TODAY, independent of open item 9.5. Note the
  //    as-implemented order: a shifted MESSAGE span (data[151..324)) is
  //    instead gated behind the oracle equality — it reverts 6026 while
  //    the signing key is unregistered, and 6025 only post-9.5.
  const shiftedSigOffset = 56; // canonical is 48; zones stay disjoint (pk@16..48, sig@56..120)
  const shiftedPrecompile = buildCustomPrecompileIx({
    signature: c2Sig, // GENUINE signature over the canonical message span
    oraclePublicKey: oracle.publicKey.toBytes(),
    messageDataOffset: LAUNCH_PRICE_MSG_OFFSET,
    messageDataSize: 168,
    messageInstructionIndex: 1,
    signatureOffset: shiftedSigOffset,
  });
  await runCase(
    "non-canonical-offsets",
    "A runtime-valid precompile instruction whose SIGNATURE sits at a non-pinned offset (56 ≠ 48, genuine signature, canonical message span) reverts InvalidAttestationOffsets (6025) — the fail-closed sig-offset pin precedes oracle authorization",
    { result: "reject", errorCode: 6025, errorName: "InvalidAttestationOffsets" },
    [shiftedPrecompile, recordIx],
  );

  // 4. unauthorized-signer → 6026 (the signer-authorization check itself)
  await runCase(
    "unauthorized-signer",
    "A fully valid attestation signed by a key that is NOT the configured oracle reverts AttestationOracleMismatch (6026) — signer authorization",
    { result: "reject", errorCode: 6026, errorName: "AttestationOracleMismatch" },
    [canonicalPrecompile, recordIx],
  );

  // 5. malformed-msg-length → Anchor decode failure (no custom code)
  const truncatedData = recordIx.data.subarray(0, recordIx.data.length - 1);
  const truncatedIx = new TransactionInstruction({ ...recordIx, data: truncatedData });
  await runCase(
    "malformed-msg-length",
    "Instruction data one byte short of the canonical params layout fails Anchor deserialization (malformed-input rejection; no GraveYield custom code)",
    { result: "reject", errorFamily: "anchor-decode" },
    [
      buildLaunchPriceEd25519VerifyInstruction({
        signature: c2Sig,
        oraclePublicKey: oracle.publicKey,
        recordInstructionIndex: 1,
      }),
      truncatedIx,
    ],
  );

  // 6. canonical-bundle → the full valid attestation reaches the
  //    authorization equality and reverts 6026 (the ONLY remaining gate,
  //    owner-gated by open item 9.5). When the configured oracle matches
  //    the signer, this case instead SUCCEEDS (init writes the PDA in
  //    simulation) — the full positive path.
  const configuredLaunch = await (async () => {
    try {
      const cfg = await fetchScannerProtocolConfig(
        connection,
        scannerProtocolConfigPda(scannerProgramId),
      );
      return cfg?.launchPriceOracle.toBase58() ?? null;
    } catch {
      return null;
    }
  })();
  const signerIsConfigured = configuredLaunch === oracle.publicKey.toBase58();
  await runCase(
    "canonical-bundle-program",
    "The canonical, correctly-signed C2 attestation traverses the entire on-chain path and is gated ONLY by the oracle-key equality (6026 while the key is unregistered; acceptance once registered — open item 9.5)",
    signerIsConfigured
      ? { result: "accept" }
      : { result: "reject", errorCode: 6026, errorName: "AttestationOracleMismatch" },
    [canonicalPrecompile, recordIx],
  );

  // + phase1 precondition (observational): phase1 on a pool with no
  //   LaunchPrice PDA fails at account validation, before attestation.
  const c1Msg = buildAttestationMessage({
    ammProgramId,
    poolAddress,
    lastSwapUnixTs: firstSwapUnixTs,
    issuedSlot: issuedSlotHint,
    slotHash: new Uint8Array(32).fill(1),
  });
  const phase1Pair = client.buildPhase1Ix({
    ammProgramId,
    poolAddress,
    derivation: {
      lastSwapUnixTs: firstSwapUnixTs,
      slot: issuedSlotHint,
      signature: "",
    },
    slotHash: new Uint8Array(32).fill(1),
    signature: nacl.sign.detached(c1Msg, oracle.keypair.secretKey),
    oraclePublicKey: oracle.publicKey,
    writer: payer.publicKey,
  });
  await runCase(
    "phase1-precondition",
    "evaluate_pool_phase_1 requires a recorded LaunchPrice PDA (record_launch_price runs first); without one the transaction fails at account validation — documenting the hard evidence ordering",
    { result: "reject", errorFamily: "anchor-decode" },
    [phase1Pair.precompileIx, phase1Pair.phase1Ix],
  );

  return reports;
}

/**
 * Build a raw ed25519 precompile verify instruction with EXPLICIT offsets
 * (used by the non-canonical case). Layout: 1B count + 1B pad + 7×u16 LE
 * offsets at byte 2 + pubkey@16 + signature@48 — byte-identical to the
 * runtime's own builder (mirrored by attestation.rs / lastSwapAttestation.ts).
 * `signatureOffset` relocates the signature (default 48) so the case can
 * present a runtime-valid but program-non-canonical placement; the data
 * buffer grows to cover it and the sig/pk zones stay disjoint.
 */
function buildCustomPrecompileIx(opts: {
  signature: Uint8Array;
  oraclePublicKey: Uint8Array;
  messageDataOffset: number;
  messageDataSize: number;
  messageInstructionIndex: number;
  signatureOffset?: number;
}): TransactionInstruction {
  if (opts.signature.length !== 64) throw new Error("signature must be 64 bytes");
  if (opts.oraclePublicKey.length !== 32) throw new Error("oracle pubkey must be 32 bytes");
  const signatureOffset = opts.signatureOffset ?? 48;
  if (signatureOffset < 16 + 32 || signatureOffset + 64 > 0xffff) {
    throw new Error("signatureOffset must sit past the pubkey zone and fit u16");
  }
  if (signatureOffset < 48 && signatureOffset + 64 > 16 + 32) {
    throw new Error("sig zone would overlap the pubkey zone");
  }
  const dataLen = Math.max(16 + 32 + 64, signatureOffset + 64);
  const data = Buffer.alloc(dataLen);
  data[0] = 1;
  data[1] = 0;
  const w = (off: number, v: number) => data.writeUInt16LE(v, off);
  w(2, signatureOffset); // signature_offset (case-controlled; canonical 48)
  w(4, 0xffff); // signature_instruction_index = this instruction
  w(6, 16); // public_key_offset (canonical placement)
  w(8, 0xffff); // public_key_instruction_index = this instruction
  w(10, opts.messageDataOffset);
  w(12, opts.messageDataSize);
  w(14, opts.messageInstructionIndex);
  Buffer.from(opts.oraclePublicKey).copy(data, 16);
  Buffer.from(opts.signature).copy(data, signatureOffset);
  return new TransactionInstruction({
    programId: new PublicKey("Ed25519SigVerify111111111111111111111111111"),
    keys: [],
    data,
  });
}

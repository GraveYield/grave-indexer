// SPDX-License-Identifier: Apache-2.0
//
// Claims-artifact publication CLI (D4 review finding: production wiring;
// I-06: real D3→D4 producer-run handoff).
//
// The artifact is NEVER taken from a local filesystem path — a dispatch
// starts a fresh runner and a path is not proof of producer origin.
// Instead the CLI resolves the EXPLICIT producer run (validated run ID),
// checks it against the EXPECTED producer workflow identity, retrieves
// the named artifact from that exact run via the authenticated Actions
// artifacts API, and verifies its byte length, CRC32, claims-grade
// integrity, and identity expectations BEFORE any publication side
// effect. See src/claimsProducerHandoff.ts.
//
// Usage:
//   tsx src/claimsPublishCli.ts --repo owner/repo \
//     --producer-run-id <decimal run id> \
//     --producer-repo <owner/name> \
//     --producer-workflow <expected workflow name> \
//     --artifact-name <name> \
//     --source-commit <40-hex> --producer-identity <id> --producer-version <v> \
//     [--expected-pool <pool>] [--expected-lp-mint <mint>] [--expected-amm-program-id <id>] \
//     [--handoff-only]
//
// `--handoff-only` runs the verification pipeline and exits WITHOUT any
// publication side effect (used by the workflow's pre-flight step).
//
// P125-01: --producer-repo and --producer-workflow are DECLARATIONS, not
// trust inputs. The consumer enforces the trusted producer identity
// itself (repository, trusted branch `main`, workflow path/id — see the
// TRUSTED_CLAIMS_PRODUCER_* pins in src/claimsProducerHandoff.ts) and
// rejects any declaration that disagrees with it before any network call.
//
// The GitHub token is read from GY_CLAIMS_GITHUB_TOKEN (or GITHUB_TOKEN)
// and is NEVER printed, echoed, or included in error output.
//
// I-06 CROSS-REPO AUTH (explicit, documented): the producer run lives in
// GraveYield/graveyield-protocol, and the automatic GITHUB_TOKEN of the
// grave-indexer workflow CANNOT read another repository's Actions runs or
// artifacts. The handoff therefore uses GY_CLAIMS_PRODUCER_GITHUB_TOKEN
// (a fine-grained token scoped to actions:read on the producer repo),
// falling back to the publication token only when the two coincide (e.g.
// a same-repo rehearsal). The two concerns are never swapped silently:

import { pathToFileURL } from "node:url";

import { GitHubClaimsReleaseStore } from "./claimsGitHubStore.js";
import {
  runClaimsPublicationSequence,
  ClaimsPublicationError,
  claimsTrustedProducerEvidenceFromHandoff,
} from "./claimsPublication.js";
import {
  assertRevalidationEndpointIndependence,
  claimsRevalidationGate,
  type ClaimsRevalidationGate,
} from "./claimsRevalidation.js";
import {
  CLAIMS_PRODUCER_ARTIFACT_NAME,
  DEFAULT_CLAIMS_PRODUCER_REPO,
  PINNED_CLAIMS_PRODUCER_IDENTITY,
  TRUSTED_CLAIMS_PRODUCER_REPO,
  TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME,
  fetchVerifiedClaimsArtifact,
  publishVerifiedProducerArtifact,
  type ClaimsProducerExpectations,
  type ClaimsProducerHandoffResult,
} from "./claimsProducerHandoff.js";

interface Args {
  repo: string;
  producerRunId: number;
  producerRepo: string;
  producerWorkflowName: string;
  artifactName: string;
  sourceCommit: string;
  producerIdentity: string;
  producerVersion: string;
  expectedPool?: string | undefined;
  expectedLpMint?: string | undefined;
  expectedAmmProgramId?: string | undefined;
  handoffOnly: boolean;
}

function parseArgs(argv: string[]): Args {
  const argOf = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const missing = (name: string): never => {
    throw new ClaimsPublicationError(`required argument ${name} is missing`);
  };
  const runIdRaw = argOf("--producer-run-id") ?? missing("--producer-run-id");
  if (!/^[0-9]+$/.test(runIdRaw)) {
    throw new ClaimsPublicationError("--producer-run-id must be a decimal run number");
  }
  const producerRunId = Number(runIdRaw);
  if (!Number.isSafeInteger(producerRunId) || producerRunId < 1) {
    throw new ClaimsPublicationError("--producer-run-id is not a representable run number (safe-integer subset enforced)");
  }
  const producerIdentity = argOf("--producer-identity") ?? missing("--producer-identity");
  if (producerIdentity !== PINNED_CLAIMS_PRODUCER_IDENTITY) {
    throw new ClaimsPublicationError(
      `--producer-identity ${JSON.stringify(producerIdentity)} does not match the pinned producer identity ${JSON.stringify(PINNED_CLAIMS_PRODUCER_IDENTITY)}`,
    );
  }
  const producerRepo = argOf("--producer-repo") ?? DEFAULT_CLAIMS_PRODUCER_REPO;
  // P125-01: declaration only — the consumer enforces the trusted repo.
  if (producerRepo !== TRUSTED_CLAIMS_PRODUCER_REPO) {
    throw new ClaimsPublicationError(
      `--producer-repo ${JSON.stringify(producerRepo)} is not the trusted producer repository ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_REPO)}`,
    );
  }
  const producerWorkflowName = argOf("--producer-workflow") ?? missing("--producer-workflow");
  // P125-01: declaration only — the consumer enforces the pinned identity.
  if (producerWorkflowName !== TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME) {
    throw new ClaimsPublicationError(
      `--producer-workflow ${JSON.stringify(producerWorkflowName)} is not the pinned producer workflow ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME)}`,
    );
  }
  return {
    repo: argOf("--repo") ?? missing("--repo"),
    producerRunId,
    producerRepo,
    producerWorkflowName,
    artifactName: argOf("--artifact-name") ?? CLAIMS_PRODUCER_ARTIFACT_NAME,
    sourceCommit: argOf("--source-commit") ?? missing("--source-commit"),
    producerIdentity,
    producerVersion: argOf("--producer-version") ?? missing("--producer-version"),
    expectedPool: argOf("--expected-pool"),
    expectedLpMint: argOf("--expected-lp-mint"),
    expectedAmmProgramId: argOf("--expected-amm-program-id"),
    handoffOnly: argv.includes("--handoff-only"),
  };
}

function expectationsFromArgs(args: Args): ClaimsProducerExpectations {
  return {
    producerRepo: args.producerRepo,
    producerRunId: args.producerRunId,
    producerWorkflowName: args.producerWorkflowName,
    artifactName: args.artifactName,
    sourceCommit: args.sourceCommit,
    producerIdentity: args.producerIdentity,
    expectedPool: args.expectedPool,
    expectedLpMint: args.expectedLpMint,
    expectedAmmProgramId: args.expectedAmmProgramId,
  };
}

/**
 * D5 — the INDEPENDENT second-RPC revalidation gate. REQUIRED for any
 * publication: `GY_REVALIDATION_RPC_URL` must name an independently
 * operated RPC endpoint (a different provider than the producer's
 * `SNAPSHOTTER_RPC_URL` — two requests to the same endpoint or the same
 * underlying provider are NOT independent evidence). The URL is NEVER
 * printed, echoed, or included in errors; only its safe endpoint kind is
 * recorded in the evidence. A missing or unusable value fails closed
 * BEFORE any publication side effect — revalidation cannot be skipped.
 *
 * R4: the gate is built WITH the governed sink-ledger bytes retrieved by
 * the verified handoff from the SAME producer run (`handoff.sinkLedgerBytes`,
 * digest-bound to the artifact's provenance). There is NO CLI flag and NO
 * environment variable for the ledger — the production publication path
 * cannot omit or substitute it, and the gate itself fails closed if a
 * sink-bearing artifact is ever verified without the exact ledger bytes.
 */
/**
 * D5 Track B — the production publication path REQUIRES the producer's
 * endpoint: without `SNAPSHOTTER_RPC_URL` the endpoint-independence guard
 * has nothing to compare against and would be SILENTLY INERT in the very
 * execution that performs the revalidation. Missing configuration must
 * never disable the guard, so absence fails closed here (the URL is never
 * printed). The workflow forwards the value from the `SNAPSHOTTER_RPC_URL`
 * secret — as an environment variable only, never an input or argument.
 */
function requireProductionProducerRpcUrl(): string {
  const producer = (process.env["SNAPSHOTTER_RPC_URL"] ?? "").trim();
  if (producer.length === 0) {
    throw new ClaimsPublicationError(
      "SNAPSHOTTER_RPC_URL is required in the production publication path: without the producer endpoint the D5 endpoint-independence guard cannot run, and missing configuration must never silently disable it (the URL is never printed)",
    );
  }
  return producer;
}

export function revalidationGateFromEnv(handoff: ClaimsProducerHandoffResult): ClaimsRevalidationGate {
  const rpcUrl = process.env["GY_REVALIDATION_RPC_URL"] ?? "";
  if (rpcUrl.trim().length === 0) {
    throw new ClaimsPublicationError(
      "GY_REVALIDATION_RPC_URL is required: claims publication runs independent second-RPC revalidation (D5) and has no skip path",
    );
  }
  // D5 Track B: the producer endpoint is REQUIRED here — the guard must be
  // active in the same production execution that performs the revalidation.
  // A revalidation endpoint that IS the producer endpoint (same identity)
  // fails closed BEFORE the gate is built and before any RPC call; a
  // set-but-unparseable producer endpoint fails closed too (URLs are never
  // printed).
  assertRevalidationEndpointIndependence({
    revalidationRpcUrl: rpcUrl,
    producerRpcUrl: requireProductionProducerRpcUrl(),
  });
  const gateOpts: { rpcUrl: string; sinkLedgerBytes?: Uint8Array } = { rpcUrl };
  if (handoff.sinkLedgerBytes !== null) {
    gateOpts.sinkLedgerBytes = handoff.sinkLedgerBytes;
  }
  return claimsRevalidationGate(gateOpts);
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const token = process.env["GY_CLAIMS_GITHUB_TOKEN"] ?? process.env["GITHUB_TOKEN"] ?? "";
  // The PRODUCER-side token (Actions runs/artifacts of the producer repo).
  // Falls back to the publication token only when no dedicated one is set
  // (same-repo rehearsal); cross-repo retrieval REQUIRES the dedicated one.
  const producerToken = process.env["GY_CLAIMS_PRODUCER_GITHUB_TOKEN"] ?? token;
  const expectations = expectationsFromArgs(args);

  if (args.handoffOnly) {
    // Pre-flight: READ-ONLY (GET requests only) — verifies the producer
    // run identity, provenance, and artifact bytes WITHOUT any
    // publication side effect. Result JSON carries no secret material.
    const handoff = await fetchVerifiedClaimsArtifact({ token: producerToken, expectations });
    process.stdout.write(
      `${JSON.stringify({
        ok: true,
        handoffOnly: true,
        producerRepo: expectations.producerRepo,
        producerRunId: expectations.producerRunId,
        artifactId: handoff.artifactId,
        artifactName: handoff.artifactName,
        artifactSha256: handoff.artifactSha256Hex,
        artifactZipByteLength: handoff.artifactZipByteLength,
        runHeadSha: handoff.runHeadSha,
        trustedProducer: handoff.trustedProducer,
      })}\n`,
    );
    return 0;
  }

  const store = new GitHubClaimsReleaseStore({ repo: args.repo, token });
  // D5: the independent revalidation endpoint is REQUIRED — fail closed on
  // absence BEFORE the handoff and before any publication side effect.
  // (The gate object itself is built inside the publish callback, where the
  // verified handoff carries the governed sink-ledger bytes — R4.)
  if ((process.env["GY_REVALIDATION_RPC_URL"] ?? "").trim().length === 0) {
    throw new ClaimsPublicationError(
      "GY_REVALIDATION_RPC_URL is required: claims publication runs independent second-RPC revalidation (D5) and has no skip path",
    );
  }
  // Same-endpoint guard runs here too, with the producer endpoint REQUIRED
  // (see requireProductionProducerRpcUrl), so a missing, malformed, or
  // same-endpoint pair fails closed BEFORE the handoff and before any
  // publication side effect.
  assertRevalidationEndpointIndependence({
    revalidationRpcUrl: process.env["GY_REVALIDATION_RPC_URL"] ?? "",
    producerRpcUrl: requireProductionProducerRpcUrl(),
  });
  // P125-01 evidence propagation (R1): the publish callback receives the
  // TYPED handoff result. The trusted-producer evidence persisted in the
  // immutable manifest is derived EXCLUSIVELY from that validated result
  // via `claimsTrustedProducerEvidenceFromHandoff()` — never from the CLI
  // arguments, environment variables, or any other caller-supplied source.
  // The same handoff result is passed as `verifiedHandoff`, the sole source
  // of truth the publication binds every persisted provenance field to.
  const result = await publishVerifiedProducerArtifact({
    token: producerToken,
    expectations,
    publish: (handoff) =>
      runClaimsPublicationSequence({
        store,
        input: {
          artifactBytes: handoff.bytes,
          sourceCommit: args.sourceCommit,
          tagTargetCommit: process.env["GITHUB_SHA"]?.trim() || undefined,
          producer: { identity: args.producerIdentity, version: args.producerVersion },
          publishedAtUnixMs: Date.now(),
          trustedProducer: claimsTrustedProducerEvidenceFromHandoff(handoff),
          verifiedHandoff: handoff,
          revalidation: revalidationGateFromEnv(handoff),
        },
      }),
  });
  // Result JSON carries NO secret material (digests, tags, pointers only).
  process.stdout.write(
    `${JSON.stringify({ ok: true, activatedTag: result.activatedTag, artifactSha256: result.artifactSha256, artifactByteLength: result.artifactByteLength, trustedProducer: result.trustedProducer, revalidation: { endpointKind: result.revalidation.endpoint_kind, anchorSlot: result.revalidation.anchor_slot }, executed: result.executed })}\n`,
  );
  return 0;
}

// Run ONLY when executed directly (not when imported by tests): tests
// exercise the exported `revalidationGateFromEnv` production wiring without
// triggering a dispatch.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (err: unknown) => {
      process.stderr.write(`claims publication FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    },
  );
}

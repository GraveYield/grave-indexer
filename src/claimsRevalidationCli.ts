// SPDX-License-Identifier: Apache-2.0
//
// D5 — independent claims-snapshot revalidation CLI (READ-ONLY).
//
// Standalone driver for the D5 verifier, for M1-fork Stage 8/Stage 10
// evidence runs and operator rehearsal: it revalidates an EXACT artifact
// file against a second, independently operated RPC endpoint and writes
// the durable evidence record — WITHOUT any publication side effect
// (no release, no ref, no asset write). The publication gate itself lives
// in `runClaimsPublicationSequence` (fail-closed, no skip path).
//
// Usage:
//   GY_REVALIDATION_RPC_URL=… tsx src/claimsRevalidationCli.ts \
//     --artifact claims-artifact.json [--sink-ledger sink-ledger.json] \
//     [--out claims-revalidation-evidence.json]
//
// The RPC URL is read from GY_REVALIDATION_RPC_URL, is NEVER printed or
// echoed, and never enters the evidence (only its safe endpoint kind).
// Exit code 0 = verification PASSED; 1 = FAILED (the evidence record is
// still written when --out is given, with decision "fail" and reasons).

import { readFileSync, writeFileSync } from "node:fs";

import { ClaimsRevalidationError, assertRevalidationEndpointIndependence, revalidateClaimsArtifact, claimsRevalidationGate } from "./claimsRevalidation.js";
import { ClaimsArtifactError } from "./claimsArtifact.js";

interface Args {
  artifactPath: string;
  sinkLedgerPath?: string;
  outPath?: string;
}

function parseArgs(argv: string[]): Args {
  const argOf = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const artifactPath = argOf("--artifact");
  if (!artifactPath) {
    throw new Error("usage: claimsRevalidationCli --artifact <path> [--sink-ledger <path>] [--out <path>]");
  }
  const sinkLedgerPath = argOf("--sink-ledger");
  const outPath = argOf("--out");
  const args: Args = {
    artifactPath: artifactPath,
  };
  if (sinkLedgerPath !== undefined) args.sinkLedgerPath = sinkLedgerPath;
  if (outPath !== undefined) args.outPath = outPath;
  return args;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const rpcUrl = process.env["GY_REVALIDATION_RPC_URL"] ?? "";
  if (rpcUrl.trim().length === 0) {
    throw new Error(
      "GY_REVALIDATION_RPC_URL is required: independent second-RPC revalidation has no skip path (the URL is never printed)",
    );
  }
  // D5 Track B defense in depth: when the environment ALSO carries the
  // producer's endpoint, refuse to "revalidate" against the same endpoint
  // (fail closed BEFORE any RPC call; URLs are never printed).
  assertRevalidationEndpointIndependence({
    revalidationRpcUrl: rpcUrl,
    producerRpcUrl: process.env["SNAPSHOTTER_RPC_URL"],
  });
  const artifactBytes = new Uint8Array(readFileSync(args.artifactPath));
  const gateOpts: { rpcUrl: string; sinkLedgerBytes?: Uint8Array } = { rpcUrl };
  const sinkLedgerBytes = args.sinkLedgerPath ? new Uint8Array(readFileSync(args.sinkLedgerPath)) : undefined;
  if (sinkLedgerBytes !== undefined) gateOpts.sinkLedgerBytes = sinkLedgerBytes;
  try {
    const gate = claimsRevalidationGate(gateOpts);
    const evidence = await gate.verify(artifactBytes);
    if (args.outPath) writeFileSync(args.outPath, JSON.stringify(evidence, null, 2) + "\n");
    process.stdout.write(
      `${JSON.stringify({
        ok: true,
        decision: evidence.decision,
        artifactSha256: evidence.artifact_sha256,
        endpointKind: evidence.endpoint_kind,
        anchorSlot: evidence.anchor_slot,
        checks: evidence.checks.map((c) => c.id),
      })}\n`,
    );
    return 0;
  } catch (err) {
    if (err instanceof ClaimsRevalidationError && err.evidence) {
      if (args.outPath) writeFileSync(args.outPath, JSON.stringify(err.evidence, null, 2) + "\n");
      process.stdout.write(
        `${JSON.stringify({
          ok: false,
          code: err.code,
          failures: err.evidence.failures ?? [],
        })}\n`,
      );
      return 1;
    }
    throw err;
  }
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    const detail = err instanceof ClaimsArtifactError || err instanceof ClaimsRevalidationError ? err.message : String(err);
    process.stderr.write(`claims revalidation FAILED: ${detail}\n`);
    process.exit(1);
  },
);

// SPDX-License-Identifier: Apache-2.0
//
// Test-only D5 revalidation gate: a PASS-through gate that derives a fully
// bound evidence record from WHATEVER artifact bytes it is given (real
// digest, byte length, pool, slot, root, leaf count). Publication tests
// that do not exercise the RPC path use it to satisfy the required
// `revalidation` input; the D5 tests use the REAL verifier against a mock
// second RPC. This helper is deliberately NOT exported from src/.

import { createHash } from "node:crypto";

import { verifyClaimsArtifactBytes } from "../src/claimsArtifact.js";
import {
  CLAIMS_REVALIDATION_SCHEMA,
  type ClaimsRevalidationEvidence,
  type ClaimsRevalidationGate,
} from "../src/claimsRevalidation.js";

export function passingRevalidationGate(): ClaimsRevalidationGate {
  return {
    async verify(artifactBytes: Uint8Array): Promise<ClaimsRevalidationEvidence> {
      const bytes = Uint8Array.from(artifactBytes);
      const v = verifyClaimsArtifactBytes(bytes);
      return {
        schema: CLAIMS_REVALIDATION_SCHEMA,
        decision: "pass",
        verified_at_unix_ms: 1_800_000_000_000,
        artifact_sha256: createHash("sha256").update(bytes).digest("hex"),
        artifact_byte_length: bytes.byteLength,
        pool_address: v.artifact.pool_address,
        amm_program_id: v.artifact.amm_program_id,
        lp_mint: v.artifact.lp_mint,
        artifact_snapshot_slot: v.artifact.snapshot_slot.toString(),
        commitment: v.artifact.provenance.lock_evidence.commitment,
        endpoint_kind: "public-rpc",
        anchor_slot: String(v.artifact.snapshot_slot + 1n),
        initial_supply: { slot: String(v.artifact.snapshot_slot + 1n), amount: v.artifact.lp_total_supply_at_snapshot.toString() },
        final_supply: { slot: String(v.artifact.snapshot_slot + 1n), amount: v.artifact.lp_total_supply_at_snapshot.toString() },
        enumeration: {
          account_count: v.artifact.entries.length,
          owner_count: v.artifact.entries.length,
          balance_total: v.artifact.lp_total_supply_at_snapshot.toString(),
          served_slot: String(v.artifact.snapshot_slot + 1n),
        },
        token_locks: {
          records_seen: Number(v.artifact.locked.lock_records_seen),
          total_locked: v.artifact.locked.total_locked.toString(),
          served_slot: String(v.artifact.snapshot_slot + 1n),
        },
        merkle: { leaf_count: v.leafCount, tree_depth: Number(v.artifact.tree_depth), root: v.rootHex },
        sink_ledger: null,
        checks: [{ id: "test-pass-through" }],
      };
    },
  };
}

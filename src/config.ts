// SPDX-License-Identifier: Apache-2.0
//
// Configuration — env-driven with safe defaults (org convention inherited
// from @graveyield/indexer). Two-cluster support is the point of Phase 2:
//
//   * DISCOVERY cluster (default mainnet-beta) — where Raydium V4 pools
//     actually live; all discovery/derivation RPC is read-only there.
//   * VERIFICATION cluster (default devnet) — where the deployed
//     GraveScanner consumes attestations; evidence issuance (issued_slot +
//     slot_hash) MUST happen against this cluster, because the on-chain
//     freshness check resolves issued_slot in THIS cluster's SlotHashes.
//
// Secret handling:
//
//   * The activity oracle key is loaded from a FILE (`ORACLE_KEY_FILE`,
//     recommended: solana-keygen JSON, mode 0600) or the `ACTIVITY_ORACLE_KEY`
//     env var (base58 32-byte seed). Key material is parsed into memory and
//     NEVER logged, echoed, serialized, or committed. See docs/ORACLE_PIPELINE.md
//     for the custody/rotation runbook.

import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import type { DestinationCluster } from "./provenance.js";

/** NS-3 GraveScanner program ID (assigned, DR-002; deployed and accepted 2026-11-12 — see graveyield-protocol docs/DEVNET.md). */
export const DEVNET_SCANNER_PROGRAM_ID = new PublicKey(
  "EFJpKtWx5gDnc4Hh6GEEgPLUrPh377E4Nfic8jsJAQJL",
);

/** NS-3 GraveVault program ID (assigned, DR-002; deployed and accepted 2026-11-12 — see graveyield-protocol docs/DEVNET.md). */
export const DEVNET_VAULT_PROGRAM_ID = new PublicKey(
  "7VxUGJNgi1bZ8x4rTtLBNdgLs9sCLmUTpVE3on1nshya",
);

/**
 * NS-3 ProtocolConfig authority — the dedicated GOVERNANCE authority,
 * initial and permanent config authority for BOTH programs (DR-002
 * arrangement). The deployer `cfJKAz…4831` pays fees and holds the
 * upgrade authority but is NOT the config authority. Public key only.
 */
export const NS3_GOVERNANCE_AUTHORITY = "BMnrpx9mSZDzCmM8aJipnzgfLzfxa5tfFgWi3ZvBUwf5";

/** NS-3 dedicated GraveScanner activity (C1) oracle signer — public key only. */
export const NS3_ACTIVITY_ORACLE = "2ZygwHNXUBm3ESuvzxqL8ywdqKo8pkkcS6XfXQoZqf8o";

/** NS-3 dedicated GraveScanner launch-price (C2) oracle signer — public key only. */
export const NS3_LAUNCH_PRICE_ORACLE = "97JVKVd6E8Tmax8AciUNA4U92hwEQxN9MpeAessQBcee";

/** Solana Testnet Scope A GraveScanner program ID (DR-018 / P4.5.3; docs/TESTNET.md). */
export const TESTNET_SCANNER_PROGRAM_ID = new PublicKey(
  "HdQCYsmsBunyhDjEadwREY9enkp8iLGETYpPgkT1DdcG",
);

/** Solana Testnet Scope A GraveVault program ID (DR-018 / P4.5.3; docs/TESTNET.md). */
export const TESTNET_VAULT_PROGRAM_ID = new PublicKey(
  "5hsG8qUiRv1hhYo9L9eLPXB1nH4MXpiHUjjASftqMH5o",
);

/** Solana Testnet Scope A governance authority (DR-018 TN-D-4; public key only). */
export const TESTNET_GOVERNANCE_AUTHORITY = "8zFoYgqbjaPhg73H51dM9WJjromkSkrDdQsHMPZkRJzW";

/** Canonical Solana Testnet public RPC endpoint (DR-018 TN-D-5). */
export const TESTNET_RPC_URL = "https://api.testnet.solana.com";

/**
 * SlotHashes holds ~512 entries; the on-chain freshness check fails once
 * issued_slot ages out. Evidence issuance must complete within this
 * window. Pipeline policy keeps a safety margin under the window.
 */
export const SLOTHASHES_WINDOW_SLOTS = 512;

/** Discovery snapshots older than this (slots) are stale and must be
 *  re-fetched before any evidence is issued from them. Default 400 ≈
 *  ~17 min at 2.5 s/slot — comfortably inside the SlotHashes window. */
export const DEFAULT_DISCOVERY_STALENESS_SLOTS = 400;

/** Verifier refuses to rate a bundle whose issued_slot is further back
 *  than this (it could never be accepted on chain). Default 450 < 512. */
export const DEFAULT_EVIDENCE_FRESHNESS_SLOTS = 450;

/** Pipeline configuration, loaded from env with safe defaults. */
export interface PipelineConfig {
  /** Discovery RPC endpoint (read-only usage enforced by convention). */
  discoveryRpcUrl: string;
  discoveryCluster: "devnet" | "mainnet-beta";
  /** Verification / evidence-issuance RPC endpoint (default devnet). */
  verificationRpcUrl: string;
  /** Destination cluster for evidence issuance (M1 §7.8). */
  destinationCluster?: DestinationCluster;
  /** GraveScanner program id on the verification cluster. */
  scannerProgramId: PublicKey;
  /** GraveVault program id on the verification cluster. */
  vaultProgramId: PublicKey;
  /** Max pools enumerated per discovery scan (RPC politeness). */
  maxPoolsPerScan: number;
  /** Signature-scan limit for last-swap derivations. */
  signatureScanLimit: number;
  /** Enrichment worker concurrency (bounded, Option 2 Part 1 item C).
   *  Default 4; env ENRICH_CONCURRENCY. Production values must be chosen
   *  from measured behavior, never from this default alone. */
  enrichConcurrency: number;
  /** Discovery staleness policy (slots). */
  discoveryStalenessSlots: number;
  /** Evidence freshness policy (slots). */
  evidenceFreshnessSlots: number;
  /** Directory for ledgers, journals and evidence bundles. */
  dataDir: string;
  /** Path to the oracle key file (never serialized anywhere). */
  oracleKeyFile: string | null;
  /** Base58 32-byte oracle seed from env (discouraged; file preferred). */
  oracleKeyEnv: string | null;
  /** When true, verify-path expects the canonical case to fail with
   *  AttestationOracleMismatch (signer ≠ configured oracle). Set
   *  ORACLE_IS_REGISTERED=true once a dedicated oracle key has been
   *  registered on chain via update_protocol_config. */
  oracleIsRegistered: boolean;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Load the pipeline configuration from the environment. */
export function loadPipelineConfig(): PipelineConfig {
  const discoveryRpcUrl = process.env.DISCOVERY_RPC_URL ?? "https://api.mainnet-beta.solana.com";
  const discoveryCluster =
    (process.env.DISCOVERY_CLUSTER ?? "mainnet-beta") === "devnet" ? "devnet" : "mainnet-beta";
  const destEnv = (process.env.DESTINATION_CLUSTER ?? "devnet").trim();
  let destinationCluster: DestinationCluster;
  if (
    destEnv === "devnet" ||
    destEnv === "testnet" ||
    destEnv === "mainnet-beta" ||
    destEnv === "local-mainnet-fork"
  ) {
    destinationCluster = destEnv;
  } else {
    throw new Error(
      `Unsupported DESTINATION_CLUSTER "${destEnv}" — expected devnet, testnet, mainnet-beta, or local-mainnet-fork`,
    );
  }
  let verificationRpcUrl: string;
  if (process.env.VERIFICATION_RPC_URL) {
    verificationRpcUrl = process.env.VERIFICATION_RPC_URL;
  } else if (destinationCluster === "mainnet-beta") {
    throw new Error(
      "DESTINATION_CLUSTER=mainnet-beta requires explicit VERIFICATION_RPC_URL (refusing devnet fallback)",
    );
  } else {
    verificationRpcUrl =
      process.env.DEVNET_RPC_URL ??
      (destinationCluster === "local-mainnet-fork"
        ? "http://127.0.0.1:8899"
        : destinationCluster === "testnet"
          ? TESTNET_RPC_URL
          : "https://api.devnet.solana.com");
  }
  if (destinationCluster === "local-mainnet-fork") {
    let parsed: URL;
    try {
      parsed = new URL(verificationRpcUrl);
    } catch {
      throw new Error(
        "local-mainnet-fork requires a valid loopback verification RPC URL (http://127.0.0.1:<port>)",
      );
    }
    const host = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      (host !== "localhost" && host !== "127.0.0.1" && host !== "::1" && host !== "[::1]")
    ) {
      throw new Error(
        "local-mainnet-fork refuses non-loopback verification RPC URL — use http://127.0.0.1:<port>",
      );
    }
  }
  if (destinationCluster === "mainnet-beta" && (!process.env.SCANNER_PROGRAM_ID || !process.env.VAULT_PROGRAM_ID)) {
    throw new Error(
      "DESTINATION_CLUSTER=mainnet-beta requires explicit SCANNER_PROGRAM_ID and VAULT_PROGRAM_ID (refusing devnet fallback)",
    );
  }
  const scannerProgramId = process.env.SCANNER_PROGRAM_ID
    ? new PublicKey(process.env.SCANNER_PROGRAM_ID)
    : destinationCluster === "testnet"
      ? TESTNET_SCANNER_PROGRAM_ID
      : DEVNET_SCANNER_PROGRAM_ID;
  const vaultProgramId = process.env.VAULT_PROGRAM_ID
    ? new PublicKey(process.env.VAULT_PROGRAM_ID)
    : destinationCluster === "testnet"
      ? TESTNET_VAULT_PROGRAM_ID
      : DEVNET_VAULT_PROGRAM_ID;

  const oracleKeyFile = process.env.ORACLE_KEY_FILE ?? null;
  const oracleKeyEnv = process.env.ACTIVITY_ORACLE_KEY ?? null;

  return {
    discoveryRpcUrl,
    discoveryCluster,
    verificationRpcUrl,
    destinationCluster,
    scannerProgramId,
    vaultProgramId,
    maxPoolsPerScan: intEnv("MAX_POOLS_PER_SCAN", 500),
    signatureScanLimit: intEnv("SIGNATURE_SCAN_LIMIT", 1000),
    enrichConcurrency: intEnv("ENRICH_CONCURRENCY", 4),
    discoveryStalenessSlots: intEnv("DISCOVERY_STALENESS_SLOTS", DEFAULT_DISCOVERY_STALENESS_SLOTS),
    evidenceFreshnessSlots: intEnv("EVIDENCE_FRESHNESS_SLOTS", DEFAULT_EVIDENCE_FRESHNESS_SLOTS),
    dataDir: process.env.DATA_DIR ?? "./data",
    oracleKeyFile,
    oracleKeyEnv,
    oracleIsRegistered: (process.env.ORACLE_IS_REGISTERED ?? "false") === "true",
  };
}

/**
 * Parse an Ed25519 seed (32 bytes) from a key-file payload. Accepts:
 *   - solana-keygen JSON arrays of 64 bytes (`[se crate…, pubkey]`)
 *   - solana-keygen JSON arrays of 32 bytes (seed-only files)
 *   - JSON objects `{ "seed_base58": "…" }`
 * Returns ONLY the 32-byte seed. Never log the input.
 */
export function parseOracleSeedFromFilePayload(payload: string): Uint8Array {
  const trimmed = payload.trim();
  if (trimmed.startsWith("[")) {
    let arr: unknown;
    try {
      arr = JSON.parse(trimmed) as unknown;
    } catch {
      throw new Error("oracle key file payload is not valid JSON");
    }
    if (!Array.isArray(arr) || (arr.length !== 32 && arr.length !== 64)) {
      throw new Error(
        `oracle key file must be a JSON array of 32 (seed) or 64 (secret) bytes, got ${Array.isArray(arr) ? arr.length : "non-array"}`,
      );
    }
    for (const v of arr) {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 255) {
        throw new Error("oracle key file JSON array must contain byte integers 0..255");
      }
    }
    const bytes = Uint8Array.from(arr as number[]);
    return bytes.length === 64 ? bytes.slice(0, 32) : bytes;
  }
  let obj: { seed_base58?: unknown };
  try {
    obj = JSON.parse(trimmed) as { seed_base58?: unknown };
  } catch {
    throw new Error("oracle key file payload is not valid JSON");
  }
  if (typeof obj?.seed_base58 === "string") {
    let decoded: Uint8Array;
    try {
      decoded = bs58.decode(obj.seed_base58);
    } catch {
      throw new Error("seed_base58 is not valid base58");
    }
    if (decoded.length !== 32) {
      throw new Error(`seed_base58 must decode to 32 bytes, got ${decoded.length}`);
    }
    return new Uint8Array(decoded);
  }
  throw new Error("oracle key file payload not recognized (expected JSON array or {seed_base58})");
}

/** Parse a base58 32-byte seed from the env-var form. Never log the input. */
export function parseOracleSeedFromEnv(value: string): Uint8Array {
  let decoded: Uint8Array;
  try {
    decoded = bs58.decode(value.trim());
  } catch {
    throw new Error("ACTIVITY_ORACLE_KEY is not valid base58");
  }
  if (decoded.length !== 32) {
    throw new Error(`ACTIVITY_ORACLE_KEY must decode to 32 bytes (Ed25519 seed), got ${decoded.length}`);
  }
  return new Uint8Array(decoded);
}

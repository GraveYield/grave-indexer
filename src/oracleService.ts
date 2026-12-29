// SPDX-License-Identifier: Apache-2.0
//
// Hosted Oracle Service (ORACLE-003 / P3.2) — unified, fail-closed
// attestation issuance & operational health monitor for all three
// GraveYield Ed25519 signing domains:
//
//   - C1 (`activity_oracle`):      112-byte last-swap attestation (~512-slot SlotHashes window)
//   - C2 (`launch_price_oracle`):  168-byte first-swap baseline attestation (init-once; no SlotHashes window)
//   - GY_SNAP1 (`snapshot_oracle`): 192-byte LP-holder Merkle snapshot attestation (~512-slot SlotHashes window)
//
// Downtime policy (ORACLE-003): fail-closed. If RPC, SlotHashes, or the
// Solana Keychain signer is unavailable, issuance throws a typed
// OracleServiceError (HTTP 503 on the service shell) and evaluations
// stall with zero integrity loss. No stale/cached signatures or local
// fallback keys are ever emitted.

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { PublicKey } from "@solana/web3.js";
import {
  buildAttestationMessage,
  buildLaunchPriceMessage,
  buildSnapshotAttestationMessage,
} from "@graveyield/sdk";
import { HealthRegistry, type HealthSnapshot } from "./health.js";
import {
  OracleSignerBackendError,
  type OracleCustodyMode,
  type OracleDomain,
  type OracleSignerPublicSummary,
  type OracleSignerRegistry,
} from "./oracleSignerBackend.js";

/** Solana SlotHashes sysvar capacity (~512 slots). */
export const C1_SLOTHASHES_WINDOW_SLOTS = 512;

/** Default warning alert threshold in slots before SlotHashes expiry. */
export const DEFAULT_FRESHNESS_WARN_SLOTS = 384;

/** Default critical alert threshold in slots before SlotHashes expiry. */
export const DEFAULT_FRESHNESS_CRITICAL_SLOTS = 460;

export type FreshnessLevel = "fresh" | "warn" | "critical" | "expired" | "immortal-historical";

export interface FreshnessThresholds {
  /** Max valid slot age (default 512). */
  windowSlots?: number;
  /** Warn threshold in slots (default 384). */
  warnSlots?: number;
  /** Critical threshold in slots (default 460). */
  criticalSlots?: number;
}

export interface SlotFreshnessAssessment {
  issuedSlot: number;
  currentSlot: number;
  slotAge: number;
  remainingSlots: number;
  level: FreshnessLevel;
}

/** Evaluate remaining SlotHashes freshness for C1 or GY_SNAP1 attestations. */
export function assessSlotFreshness(
  issuedSlot: number,
  currentSlot: number,
  thresholds: FreshnessThresholds = {},
): SlotFreshnessAssessment {
  const windowSlots = thresholds.windowSlots ?? C1_SLOTHASHES_WINDOW_SLOTS;
  const warnSlots = thresholds.warnSlots ?? DEFAULT_FRESHNESS_WARN_SLOTS;
  const criticalSlots = thresholds.criticalSlots ?? DEFAULT_FRESHNESS_CRITICAL_SLOTS;

  if (
    !Number.isSafeInteger(issuedSlot) ||
    issuedSlot <= 0 ||
    !Number.isSafeInteger(currentSlot) ||
    currentSlot < issuedSlot
  ) {
    return {
      issuedSlot,
      currentSlot,
      slotAge: -1,
      remainingSlots: 0,
      level: "expired",
    };
  }
  const slotAge = currentSlot - issuedSlot;
  const remainingSlots = Math.max(0, windowSlots - slotAge);
  let level: FreshnessLevel;
  if (slotAge >= windowSlots) {
    level = "expired";
  } else if (slotAge >= criticalSlots) {
    level = "critical";
  } else if (slotAge >= warnSlots) {
    level = "warn";
  } else {
    level = "fresh";
  }
  return { issuedSlot, currentSlot, slotAge, remainingSlots, level };
}

export type OracleServiceErrorCode =
  | "INVALID_INPUT"
  | "RPC_UNAVAILABLE"
  | "SLOTHASH_UNAVAILABLE"
  | "SIGNER_UNAVAILABLE";

export class OracleServiceError extends Error {
  readonly code: OracleServiceErrorCode;
  readonly httpStatus: number;
  constructor(code: OracleServiceErrorCode, message: string) {
    super(message);
    this.name = "OracleServiceError";
    this.code = code;
    this.httpStatus = code === "INVALID_INPUT" ? 400 : 503;
  }
}

/** Minimal destination-cluster RPC interface required by the hosted oracle service. */
export interface OracleSlotHashSource {
  getRecentSlotHash(): Promise<{ slot: number; hash: Uint8Array } | null>;
  getSlotHash?(slot: number): Promise<Uint8Array | null>;
  getCurrentSlot(): Promise<number>;
}

export interface IssueC1Request {
  ammProgramId: string;
  poolAddress: string;
  lastSwapUnixTs: number;
  lastSwapSignature: string;
  issuedSlot?: number;
}

export interface IssueC2Request {
  ammProgramId: string;
  poolAddress: string;
  baseMint: string;
  quoteMint: string;
  firstSwapSlot: number;
  firstSwapUnixTs: number;
  launchPriceQ64x64: bigint | string;
  issuedSlot?: number;
}

export interface IssueSnapshotRequest {
  ammProgramId: string;
  poolAddress: string;
  lpMint: string;
  lpSnapshotMerkleRootHex: string;
  lpTotalSupplyAtSnapshot: bigint | string;
  minLpBurnAmount: bigint | string;
  issuedSlot?: number;
}

export interface SignedAttestationResponse {
  domain: OracleDomain;
  messageHex: string;
  signatureHex: string;
  oraclePublicKey: string;
  oracleFingerprint: string;
  issuedSlot: number;
  slotHashHex: string | null;
  issuedAtUnixMs: number;
  freshness: FreshnessLevel;
}

export interface OracleHealthReport {
  status: "ok" | "degraded" | "failing";
  mode: OracleCustodyMode;
  downtimePolicy: "fail-closed-stall-evaluations";
  generatedAtUnixMs: number;
  signers: Record<OracleDomain, OracleSignerPublicSummary>;
  freshness: {
    c1WindowSlots: number;
    lastC1IssuedSlot: number | null;
    lastC1Assessment: SlotFreshnessAssessment | null;
    lastSnapshotIssuedSlot: number | null;
    lastSnapshotAssessment: SlotFreshnessAssessment | null;
  };
  health: HealthSnapshot;
}

function parsePubkey(value: string, field: string): PublicKey {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new OracleServiceError("INVALID_INPUT", `${field} is required`);
  }
  let pk: PublicKey;
  try {
    pk = new PublicKey(value.trim());
  } catch {
    throw new OracleServiceError("INVALID_INPUT", `${field} is not a valid Solana public key`);
  }
  if (pk.equals(PublicKey.default)) {
    throw new OracleServiceError("INVALID_INPUT", `${field} must not be the default (all-zero) public key`);
  }
  return pk;
}

const U64_MAX = (1n << 64n) - 1n;
const U128_MAX = (1n << 128n) - 1n;

function parsePositiveBigInt(value: bigint | string, field: string, max: bigint): bigint {
  let parsed: bigint;
  if (typeof value === "bigint") {
    parsed = value;
  } else if (typeof value === "string" && /^[0-9]+$/.test(value)) {
    parsed = BigInt(value);
  } else {
    throw new OracleServiceError("INVALID_INPUT", `${field} must be a positive decimal integer`);
  }
  if (parsed <= 0n || parsed > max) {
    throw new OracleServiceError(
      "INVALID_INPUT",
      `${field} must be in range 1..=${max.toString()}`,
    );
  }
  return parsed;
}

function recordInfrastructureFailure(health: HealthRegistry, err: unknown): void {
  if (err instanceof OracleServiceError && err.code === "INVALID_INPUT") {
    return;
  }
  health.recordFailure("evidence", err);
}

function parse32ByteHex(value: string, field: string): Uint8Array {
  if (typeof value !== "string" || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new OracleServiceError("INVALID_INPUT", `${field} must be 64 hex characters (32 bytes)`);
  }
  const bytes = Uint8Array.from(Buffer.from(value, "hex"));
  if (bytes.every((b) => b === 0)) {
    throw new OracleServiceError("INVALID_INPUT", `${field} must be non-zero`);
  }
  return bytes;
}

export class HostedOracleService {
  private readonly registry: OracleSignerRegistry;
  private readonly slotSource: OracleSlotHashSource;
  private readonly health: HealthRegistry;
  private readonly thresholds: FreshnessThresholds;
  private lastC1IssuedSlot: number | null = null;
  private lastSnapshotIssuedSlot: number | null = null;

  constructor(opts: {
    registry: OracleSignerRegistry;
    slotSource: OracleSlotHashSource;
    health?: HealthRegistry;
    freshnessThresholds?: FreshnessThresholds;
  }) {
    const thresholds = opts.freshnessThresholds ?? {};
    const windowSlots = thresholds.windowSlots ?? C1_SLOTHASHES_WINDOW_SLOTS;
    const warnSlots = thresholds.warnSlots ?? DEFAULT_FRESHNESS_WARN_SLOTS;
    const criticalSlots = thresholds.criticalSlots ?? DEFAULT_FRESHNESS_CRITICAL_SLOTS;
    if (
      !Number.isSafeInteger(windowSlots) ||
      windowSlots <= 0 ||
      !Number.isSafeInteger(warnSlots) ||
      warnSlots <= 0 ||
      !Number.isSafeInteger(criticalSlots) ||
      criticalSlots <= 0 ||
      warnSlots > criticalSlots ||
      criticalSlots > windowSlots
    ) {
      throw new OracleServiceError(
        "INVALID_INPUT",
        "freshnessThresholds must satisfy 0 < warnSlots <= criticalSlots <= windowSlots",
      );
    }
    this.registry = opts.registry;
    this.slotSource = opts.slotSource;
    this.health = opts.health ?? new HealthRegistry();
    this.thresholds = thresholds;
  }

  /** Configured custody mode ("production" | "development"). */
  get custodyMode(): OracleCustodyMode {
    return this.registry.mode;
  }

  private async resolveSlotHash(
    requestedSlot?: number,
  ): Promise<{ slot: number; hash: Uint8Array; freshness: FreshnessLevel }> {
    try {
      if (requestedSlot !== undefined) {
        if (!Number.isSafeInteger(requestedSlot) || requestedSlot <= 0) {
          throw new OracleServiceError("INVALID_INPUT", "issuedSlot must be a positive integer");
        }
        if (!this.slotSource.getSlotHash) {
          throw new OracleServiceError(
            "SLOTHASH_UNAVAILABLE",
            "explicit issuedSlot lookup is not supported by this slot source",
          );
        }
        const currentSlot = await this.slotSource.getCurrentSlot();
        if (!Number.isSafeInteger(currentSlot) || currentSlot <= 0) {
          throw new OracleServiceError(
            "RPC_UNAVAILABLE",
            "destination cluster current slot lookup returned invalid slot",
          );
        }
        const assessment = assessSlotFreshness(requestedSlot, currentSlot, this.thresholds);
        if (assessment.level === "expired") {
          throw new OracleServiceError(
            "INVALID_INPUT",
            `explicit issuedSlot ${requestedSlot} is outside the active SlotHashes freshness window (currentSlot=${currentSlot})`,
          );
        }
        const hash = await this.slotSource.getSlotHash(requestedSlot);
        if (!hash || hash.length !== 32) {
          throw new OracleServiceError(
            "INVALID_INPUT",
            `explicit issuedSlot ${requestedSlot} has no 32-byte SlotHashes entry (skipped or evicted)`,
          );
        }
        return { slot: requestedSlot, hash, freshness: assessment.level };
      }
      const recent = await this.slotSource.getRecentSlotHash();
      if (!recent || recent.hash.length !== 32 || !Number.isSafeInteger(recent.slot) || recent.slot <= 0) {
        throw new OracleServiceError(
          "SLOTHASH_UNAVAILABLE",
          "could not resolve a recent SlotHashes entry on the destination cluster",
        );
      }
      return { slot: recent.slot, hash: recent.hash, freshness: "fresh" };
    } catch (err) {
      if (err instanceof OracleServiceError) throw err;
      throw new OracleServiceError("RPC_UNAVAILABLE", "destination cluster SlotHashes lookup failed");
    }
  }

  /** Issue a canonical 112-byte C1 last-swap attestation signed by `activity_oracle`. */
  async issueC1(req: IssueC1Request): Promise<SignedAttestationResponse> {
    const start = Date.now();
    try {
      const ammProgramId = parsePubkey(req.ammProgramId, "ammProgramId");
      const poolAddress = parsePubkey(req.poolAddress, "poolAddress");
      const sigStr = typeof req.lastSwapSignature === "string" ? req.lastSwapSignature.trim() : "";
      if (
        !Number.isSafeInteger(req.lastSwapUnixTs) ||
        req.lastSwapUnixTs <= 0 ||
        !/^[^\s\x00-\x1f\x7f]{1,128}$/.test(sigStr)
      ) {
        throw new OracleServiceError(
          "INVALID_INPUT",
          "C1 attestation requires verified lastSwapUnixTs > 0 and a valid non-empty lastSwapSignature",
        );
      }
      const { slot, hash, freshness } = await this.resolveSlotHash(req.issuedSlot);
      const msg = buildAttestationMessage({
        ammProgramId,
        poolAddress,
        lastSwapUnixTs: req.lastSwapUnixTs,
        issuedSlot: slot,
        slotHash: hash,
      });
      let sig: Uint8Array;
      try {
        sig = await this.registry.activity.signMessage(msg);
      } catch (err) {
        throw new OracleServiceError(
          "SIGNER_UNAVAILABLE",
          err instanceof OracleSignerBackendError
            ? err.message
            : "activity oracle signer unavailable",
        );
      }
      this.lastC1IssuedSlot =
        this.lastC1IssuedSlot === null ? slot : Math.max(this.lastC1IssuedSlot, slot);
      this.health.recordSuccess("evidence", Date.now() - start);
      return {
        domain: "activity",
        messageHex: Buffer.from(msg).toString("hex"),
        signatureHex: Buffer.from(sig).toString("hex"),
        oraclePublicKey: this.registry.activity.publicKey.toBase58(),
        oracleFingerprint: this.registry.activity.fingerprint,
        issuedSlot: slot,
        slotHashHex: Buffer.from(hash).toString("hex"),
        issuedAtUnixMs: Date.now(),
        freshness,
      };
    } catch (err) {
      recordInfrastructureFailure(this.health, err);
      throw err;
    }
  }

  /** Issue a canonical 168-byte C2 launch-price attestation signed by `launch_price_oracle`. */
  async issueC2(req: IssueC2Request): Promise<SignedAttestationResponse> {
    const start = Date.now();
    try {
      const ammProgramId = parsePubkey(req.ammProgramId, "ammProgramId");
      const poolAddress = parsePubkey(req.poolAddress, "poolAddress");
      const baseMint = parsePubkey(req.baseMint, "baseMint");
      const quoteMint = parsePubkey(req.quoteMint, "quoteMint");
      if (baseMint.equals(quoteMint)) {
        throw new OracleServiceError("INVALID_INPUT", "baseMint and quoteMint must be distinct");
      }
      if (!Number.isSafeInteger(req.firstSwapSlot) || req.firstSwapSlot <= 0) {
        throw new OracleServiceError("INVALID_INPUT", "firstSwapSlot must be a positive integer");
      }
      if (!Number.isSafeInteger(req.firstSwapUnixTs) || req.firstSwapUnixTs <= 0) {
        throw new OracleServiceError("INVALID_INPUT", "firstSwapUnixTs must be a positive integer");
      }
      const launchPriceQ64x64 = parsePositiveBigInt(req.launchPriceQ64x64, "launchPriceQ64x64", U128_MAX);
      let issuedSlot: number;
      if (req.issuedSlot !== undefined) {
        if (!Number.isSafeInteger(req.issuedSlot) || req.issuedSlot <= 0) {
          throw new OracleServiceError("INVALID_INPUT", "issuedSlot must be a positive integer");
        }
        issuedSlot = req.issuedSlot;
      } else {
        try {
          issuedSlot = await this.slotSource.getCurrentSlot();
        } catch {
          throw new OracleServiceError("RPC_UNAVAILABLE", "destination cluster current slot lookup failed");
        }
        if (!Number.isSafeInteger(issuedSlot) || issuedSlot <= 0) {
          throw new OracleServiceError("RPC_UNAVAILABLE", "destination cluster current slot lookup returned invalid slot");
        }
      }
      if (req.firstSwapSlot > issuedSlot) {
        throw new OracleServiceError(
          "INVALID_INPUT",
          `firstSwapSlot (${req.firstSwapSlot}) cannot exceed issuedSlot (${issuedSlot})`,
        );
      }
      const msg = buildLaunchPriceMessage({
        ammProgramId,
        poolAddress,
        baseMint,
        quoteMint,
        firstSwapSlot: req.firstSwapSlot,
        firstSwapUnixTs: req.firstSwapUnixTs,
        launchPriceQ64x64,
        issuedSlot,
      });
      let sig: Uint8Array;
      try {
        sig = await this.registry.launchPrice.signMessage(msg);
      } catch (err) {
        throw new OracleServiceError(
          "SIGNER_UNAVAILABLE",
          err instanceof OracleSignerBackendError
            ? err.message
            : "launch-price oracle signer unavailable",
        );
      }
      this.health.recordSuccess("evidence", Date.now() - start);
      return {
        domain: "launch-price",
        messageHex: Buffer.from(msg).toString("hex"),
        signatureHex: Buffer.from(sig).toString("hex"),
        oraclePublicKey: this.registry.launchPrice.publicKey.toBase58(),
        oracleFingerprint: this.registry.launchPrice.fingerprint,
        issuedSlot,
        slotHashHex: null,
        issuedAtUnixMs: Date.now(),
        freshness: "immortal-historical",
      };
    } catch (err) {
      recordInfrastructureFailure(this.health, err);
      throw err;
    }
  }

  /** Issue a canonical 192-byte GY_SNAP1 LP-holder snapshot attestation signed by `snapshot_oracle`. */
  async issueSnapshot(req: IssueSnapshotRequest): Promise<SignedAttestationResponse> {
    const start = Date.now();
    try {
      const ammProgramId = parsePubkey(req.ammProgramId, "ammProgramId");
      const poolAddress = parsePubkey(req.poolAddress, "poolAddress");
      const lpMint = parsePubkey(req.lpMint, "lpMint");
      const lpSnapshotMerkleRoot = parse32ByteHex(
        req.lpSnapshotMerkleRootHex,
        "lpSnapshotMerkleRootHex",
      );
      const lpTotalSupplyAtSnapshot = parsePositiveBigInt(
        req.lpTotalSupplyAtSnapshot,
        "lpTotalSupplyAtSnapshot",
        U64_MAX,
      );
      const minLpBurnAmount = parsePositiveBigInt(req.minLpBurnAmount, "minLpBurnAmount", U64_MAX);
      if (minLpBurnAmount > lpTotalSupplyAtSnapshot) {
        throw new OracleServiceError(
          "INVALID_INPUT",
          "minLpBurnAmount cannot exceed lpTotalSupplyAtSnapshot",
        );
      }
      const { slot, hash, freshness } = await this.resolveSlotHash(req.issuedSlot);
      const msg = buildSnapshotAttestationMessage({
        ammProgramId,
        poolAddress,
        lpMint,
        lpSnapshotMerkleRoot,
        lpTotalSupplyAtSnapshot,
        minLpBurnAmount,
        issuedSlot: slot,
        slotHash: hash,
      });
      let sig: Uint8Array;
      try {
        sig = await this.registry.snapshot.signMessage(msg);
      } catch (err) {
        throw new OracleServiceError(
          "SIGNER_UNAVAILABLE",
          err instanceof OracleSignerBackendError
            ? err.message
            : "snapshot oracle signer unavailable",
        );
      }
      this.lastSnapshotIssuedSlot =
        this.lastSnapshotIssuedSlot === null ? slot : Math.max(this.lastSnapshotIssuedSlot, slot);
      this.health.recordSuccess("evidence", Date.now() - start);
      return {
        domain: "snapshot",
        messageHex: Buffer.from(msg).toString("hex"),
        signatureHex: Buffer.from(sig).toString("hex"),
        oraclePublicKey: this.registry.snapshot.publicKey.toBase58(),
        oracleFingerprint: this.registry.snapshot.fingerprint,
        issuedSlot: slot,
        slotHashHex: Buffer.from(hash).toString("hex"),
        issuedAtUnixMs: Date.now(),
        freshness,
      };
    } catch (err) {
      recordInfrastructureFailure(this.health, err);
      throw err;
    }
  }

  /** Produce a secret-free operational health & SlotHashes freshness report. */
  async healthReport(currentSlotOverride?: number): Promise<OracleHealthReport> {
    let currentSlot: number | null = currentSlotOverride ?? null;
    if (currentSlot === null && (this.lastC1IssuedSlot !== null || this.lastSnapshotIssuedSlot !== null)) {
      try {
        currentSlot = await this.slotSource.getCurrentSlot();
      } catch {
        currentSlot = null;
      }
    }
    const lastC1Assessment =
      this.lastC1IssuedSlot !== null && currentSlot !== null
        ? assessSlotFreshness(this.lastC1IssuedSlot, currentSlot, this.thresholds)
        : null;
    const lastSnapshotAssessment =
      this.lastSnapshotIssuedSlot !== null && currentSlot !== null
        ? assessSlotFreshness(this.lastSnapshotIssuedSlot, currentSlot, this.thresholds)
        : null;

    const snap = this.health.snapshot();
    const evidenceComp = snap.components.find((c) => c.component === "evidence");
    let status: "ok" | "degraded" | "failing" =
      evidenceComp?.status === "failing"
        ? "failing"
        : evidenceComp?.status === "ok"
          ? "ok"
          : "degraded";
    if (
      lastC1Assessment?.level === "expired" ||
      lastSnapshotAssessment?.level === "expired"
    ) {
      status = status === "failing" ? "failing" : "degraded";
    }

    return {
      status,
      mode: this.registry.mode,
      downtimePolicy: "fail-closed-stall-evaluations",
      generatedAtUnixMs: Date.now(),
      signers: this.registry.publicSummaries(),
      freshness: {
        c1WindowSlots: this.thresholds.windowSlots ?? C1_SLOTHASHES_WINDOW_SLOTS,
        lastC1IssuedSlot: this.lastC1IssuedSlot,
        lastC1Assessment,
        lastSnapshotIssuedSlot: this.lastSnapshotIssuedSlot,
        lastSnapshotAssessment,
      },
      health: snap,
    };
  }
}

export interface HostedOracleHttpOptions {
  /** Bearer token required on POST /v1/attest/* endpoints (mandatory in production mode or non-loopback binds). */
  bearerToken?: string;
  /** Maximum JSON request body size in bytes (default 16 KiB). */
  maxBodyBytes?: number;
  /** Maximum concurrent POST /v1/attest/* requests allowed in flight (default 32). */
  maxConcurrentRequests?: number;
  /** Node HTTP server headersTimeout in ms (default 10_000). */
  headersTimeoutMs?: number;
  /** Node HTTP server requestTimeout in ms (default 15_000). */
  requestTimeoutMs?: number;
  /** Node HTTP server keepAliveTimeout in ms (default 5_000). */
  keepAliveTimeoutMs?: number;
}

function isLoopbackBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return (
    normalized === "127.0.0.1" ||
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

function constantTimeTokenEquals(actual: string, expected: string): boolean {
  const a = Buffer.from(actual, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const contentLengthHeader = req.headers["content-length"];
  if (contentLengthHeader !== undefined) {
    const rawLen = (Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader).trim();
    if (!/^[0-9]+$/.test(rawLen)) {
      throw new OracleServiceError("INVALID_INPUT", "invalid content-length header");
    }
    const declared = Number(rawLen);
    if (!Number.isSafeInteger(declared) || declared < 0) {
      throw new OracleServiceError("INVALID_INPUT", "invalid content-length header");
    }
    if (declared > maxBytes) {
      throw new OracleServiceError("INVALID_INPUT", "request body too large");
    }
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new OracleServiceError("INVALID_INPUT", "request body too large");
    }
    chunks.push(buf);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new OracleServiceError("INVALID_INPUT", "request body must be valid JSON");
  }
}

/** Build a Node HTTP request handler for the hosted oracle service. */
export function createHostedOracleHttpHandler(
  service: HostedOracleService,
  opts: HostedOracleHttpOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  if (opts.bearerToken !== undefined && opts.bearerToken.trim().length === 0) {
    throw new OracleServiceError("INVALID_INPUT", "bearerToken must be non-empty when configured");
  }
  if (service.custodyMode === "production" && !opts.bearerToken) {
    throw new OracleServiceError(
      "INVALID_INPUT",
      "bearerToken is required in production custody mode",
    );
  }
  const maxBodyBytes = opts.maxBodyBytes ?? 16_384;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes <= 0) {
    throw new OracleServiceError("INVALID_INPUT", "maxBodyBytes must be a positive integer");
  }
  const maxConcurrentRequests = opts.maxConcurrentRequests ?? 32;
  if (!Number.isSafeInteger(maxConcurrentRequests) || maxConcurrentRequests <= 0) {
    throw new OracleServiceError("INVALID_INPUT", "maxConcurrentRequests must be a positive integer");
  }
  let inFlightAttestations = 0;
  let cachedHealth: { atMs: number; statusCode: number; body: Record<string, unknown> } | null = null;
  let inFlightHealth: Promise<{ statusCode: number; body: Record<string, unknown> }> | null = null;

  const getPublicHealth = async (): Promise<{ statusCode: number; body: Record<string, unknown> }> => {
    const now = Date.now();
    if (cachedHealth && now - cachedHealth.atMs < 2_000) {
      return { statusCode: cachedHealth.statusCode, body: cachedHealth.body };
    }
    if (!inFlightHealth) {
      inFlightHealth = service
        .healthReport()
        .then((report) => {
          const publicPayload: Record<string, unknown> = {
            status: report.status,
            mode: report.mode,
            downtimePolicy: report.downtimePolicy,
            generatedAtUnixMs: report.generatedAtUnixMs,
            signers: Object.fromEntries(
              Object.entries(report.signers).map(([k, { keyRef: _ignored, ...rest }]) => [k, rest]),
            ),
            freshness: report.freshness,
            health: {
              ...report.health,
              components: report.health.components.map(({ recentErrors: _ignored, ...rest }) => rest),
            },
          };
          const out = {
            statusCode: report.status === "failing" ? 503 : 200,
            body: publicPayload,
          };
          cachedHealth = { atMs: Date.now(), ...out };
          return out;
        })
        .finally(() => {
          inFlightHealth = null;
        });
    }
    return inFlightHealth;
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? "GET";
    const path = (req.url ?? "/").split("?")[0];

    try {
      if (method === "GET" && path === "/health") {
        const { statusCode, body } = await getPublicHealth();
        sendJson(res, statusCode, body);
        return;
      }

      if (
        method === "POST" &&
        (path === "/v1/attest/c1" || path === "/v1/attest/c2" || path === "/v1/attest/snapshot")
      ) {
        if (opts.bearerToken) {
          const authHeader = req.headers.authorization ?? "";
          const prefix = "Bearer ";
          const provided = authHeader.startsWith(prefix) ? authHeader.slice(prefix.length) : "";
          if (!provided || !constantTimeTokenEquals(provided, opts.bearerToken)) {
            sendJson(res, 401, { error: "UNAUTHORIZED" });
            return;
          }
        }
        if (inFlightAttestations >= maxConcurrentRequests) {
          sendJson(
            res,
            503,
            { error: "OVERLOADED", message: "too many concurrent attestation requests" },
            { "retry-after": "1" },
          );
          return;
        }
        inFlightAttestations += 1;
        try {
          const body = (await readJsonBody(req, maxBodyBytes)) as Record<string, unknown>;
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            throw new OracleServiceError("INVALID_INPUT", "request body must be a JSON object");
          }
          if (path === "/v1/attest/c1") {
            const result = await service.issueC1(body as unknown as IssueC1Request);
            sendJson(res, 200, result);
            return;
          }
          if (path === "/v1/attest/c2") {
            const result = await service.issueC2(body as unknown as IssueC2Request);
            sendJson(res, 200, result);
            return;
          }
          const result = await service.issueSnapshot(body as unknown as IssueSnapshotRequest);
          sendJson(res, 200, result);
          return;
        } finally {
          inFlightAttestations -= 1;
        }
      }

      sendJson(res, 404, { error: "NOT_FOUND" });
    } catch (err) {
      if (err instanceof OracleServiceError) {
        sendJson(res, err.httpStatus, { error: err.code, message: err.message });
        return;
      }
      sendJson(res, 503, { error: "SIGNER_UNAVAILABLE", message: "oracle service failed closed" });
    }
  };
}

/** Start the hosted oracle HTTP server (binds strictly to 127.0.0.1 by default). */
export async function startHostedOracleServer(
  service: HostedOracleService,
  opts: HostedOracleHttpOptions & { host?: string; port?: number } = {},
): Promise<{ server: Server; url: string; close: () => Promise<void> }> {
  const host = opts.host ?? "127.0.0.1";
  const port = opts.port ?? 0;
  if (!isLoopbackBindHost(host) && !opts.bearerToken) {
    throw new OracleServiceError(
      "INVALID_INPUT",
      "bearerToken is required when binding to a non-loopback host",
    );
  }
  const headersTimeoutMs = opts.headersTimeoutMs ?? 10_000;
  const requestTimeoutMs = opts.requestTimeoutMs ?? 15_000;
  const keepAliveTimeoutMs = opts.keepAliveTimeoutMs ?? 5_000;
  if (
    !Number.isSafeInteger(headersTimeoutMs) ||
    headersTimeoutMs <= 0 ||
    !Number.isSafeInteger(requestTimeoutMs) ||
    requestTimeoutMs <= 0 ||
    !Number.isSafeInteger(keepAliveTimeoutMs) ||
    keepAliveTimeoutMs <= 0
  ) {
    throw new OracleServiceError("INVALID_INPUT", "HTTP server timeout options must be positive integers");
  }
  const handler = createHostedOracleHttpHandler(service, opts);
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  server.headersTimeout = headersTimeoutMs;
  server.requestTimeout = requestTimeoutMs;
  server.keepAliveTimeout = keepAliveTimeoutMs;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const urlHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return {
    server,
    url: `http://${urlHost}:${actualPort}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

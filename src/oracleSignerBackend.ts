// SPDX-License-Identifier: Apache-2.0
//
// Pluggable oracle signer backends (ORACLE-003 / P3.2) — supports
// Solana Keychain (KMS/HSM/MPC/managed server-side signers) for
// production custody and local-file signers for local-fork / dev
// testing ONLY.
//
// Custody invariants enforced fail-closed:
//   1. Strict 3-key separation:
//        activity_oracle !== launch_price_oracle !== snapshot_oracle
//   2. Production custody policy:
//        "production" mode rejects "local-file" backends so zero raw
//        private keys sit on host disk.
//   3. Wire-format domain lock:
//        "activity"     -> exact 112-byte C1 message
//        "launch-price" -> exact 168-byte C2 message
//        "snapshot"     -> exact 192-byte GY_SNAP1 message with domain tag
//   4. Self-verification:
//        Every signature returned by any backend (including remote
//        Solana Keychain signers) is cryptographically verified against
//        the backend's pinned publicKey before returning.
//   5. Secret hygiene:
//        No auth token, private key, seed, or local file path ever
//        appears in publicSummary() or thrown error messages.

import { PublicKey } from "@solana/web3.js";
import {
  LAUNCH_PRICE_MSG_LEN,
  SNAPSHOT_ATTESTATION_DOMAIN,
  SNAPSHOT_ATTESTATION_MSG_LEN,
} from "@graveyield/sdk";
import {
  publicKeyFingerprint,
  signAttestationMessage,
  signLaunchPriceMessage,
  signSnapshotMessage,
  verifyAttestationSignature,
  type OracleSigner,
} from "./sign.js";

/** The three protocol Ed25519 attestation signing domains. */
export type OracleDomain = "activity" | "launch-price" | "snapshot";

/** Supported custody backend categories. */
export type OracleBackendKind = "solana-keychain" | "local-file";

/** Deployment custody mode. Production forbids local-file signers. */
export type OracleCustodyMode = "production" | "development";

export const C1_ACTIVITY_MSG_LEN = 112;

export class OracleCustodyPolicyError extends Error {
  readonly code = "CUSTODY_POLICY_VIOLATION" as const;
  constructor(message: string) {
    super(message);
    this.name = "OracleCustodyPolicyError";
  }
}

export class OracleKeySeparationError extends Error {
  readonly code = "KEY_SEPARATION_VIOLATION" as const;
  constructor(message: string) {
    super(message);
    this.name = "OracleKeySeparationError";
  }
}

export class OracleSignerBackendError extends Error {
  readonly code:
    | "INVALID_MESSAGE_FORMAT"
    | "SIGNER_UNAVAILABLE"
    | "SIGNATURE_VERIFICATION_FAILED"
    | "INVALID_CONFIGURATION";
  constructor(
    code:
      | "INVALID_MESSAGE_FORMAT"
      | "SIGNER_UNAVAILABLE"
      | "SIGNATURE_VERIFICATION_FAILED"
      | "INVALID_CONFIGURATION",
    message: string,
  ) {
    super(message);
    this.name = "OracleSignerBackendError";
    this.code = code;
  }
}

/** Public-safe descriptor emitted in health endpoints and logs. */
export interface OracleSignerPublicSummary {
  domain: OracleDomain;
  backend: OracleBackendKind;
  publicKey: string;
  fingerprint: string;
  /** Opaque public key handle (e.g., Keychain key ID / ARN); never secret. */
  keyRef: string;
}

/** Unified async signing contract for all oracle custody backends. */
export interface OracleSignerBackend {
  readonly domain: OracleDomain;
  readonly backend: OracleBackendKind;
  readonly publicKey: PublicKey;
  readonly fingerprint: string;
  readonly keyRef: string;
  signMessage(message: Uint8Array): Promise<Uint8Array>;
  publicSummary(): OracleSignerPublicSummary;
}

/** Validate that a message matches the exact wire length & domain prefix for its oracle domain. */
export function assertDomainMessageFormat(domain: OracleDomain, message: Uint8Array): void {
  if (domain === "activity") {
    if (message.length !== C1_ACTIVITY_MSG_LEN) {
      throw new OracleSignerBackendError(
        "INVALID_MESSAGE_FORMAT",
        `activity (C1) message must be exactly ${C1_ACTIVITY_MSG_LEN} bytes, got ${message.length}`,
      );
    }
    return;
  }
  if (domain === "launch-price") {
    if (message.length !== LAUNCH_PRICE_MSG_LEN) {
      throw new OracleSignerBackendError(
        "INVALID_MESSAGE_FORMAT",
        `launch-price (C2) message must be exactly ${LAUNCH_PRICE_MSG_LEN} bytes, got ${message.length}`,
      );
    }
    return;
  }
  if (message.length !== SNAPSHOT_ATTESTATION_MSG_LEN) {
    throw new OracleSignerBackendError(
      "INVALID_MESSAGE_FORMAT",
      `snapshot (GY_SNAP1) message must be exactly ${SNAPSHOT_ATTESTATION_MSG_LEN} bytes, got ${message.length}`,
    );
  }
  for (let i = 0; i < SNAPSHOT_ATTESTATION_DOMAIN.length; i++) {
    if (message[i] !== SNAPSHOT_ATTESTATION_DOMAIN[i]) {
      throw new OracleSignerBackendError(
        "INVALID_MESSAGE_FORMAT",
        "snapshot (GY_SNAP1) message domain tag mismatch",
      );
    }
  }
}

function assertValidSignature(
  domain: OracleDomain,
  publicKey: PublicKey,
  message: Uint8Array,
  signature: Uint8Array,
): Uint8Array {
  if (!(signature instanceof Uint8Array) || signature.length !== 64) {
    throw new OracleSignerBackendError(
      "SIGNATURE_VERIFICATION_FAILED",
      `${domain} signer returned invalid signature length (expected 64 bytes)`,
    );
  }
  if (!verifyAttestationSignature(signature, message, publicKey.toBytes())) {
    throw new OracleSignerBackendError(
      "SIGNATURE_VERIFICATION_FAILED",
      `${domain} signer returned a signature that failed Ed25519 self-verification against ${publicKeyFingerprint(publicKey)}`,
    );
  }
  return signature;
}

/**
 * Local-file / in-memory oracle backend for local-fork and devnet testing.
 * Rejected automatically when `OracleSignerRegistry` is constructed in
 * `"production"` custody mode.
 */
export class LocalFileOracleSignerBackend implements OracleSignerBackend {
  readonly backend = "local-file" as const;
  readonly domain: OracleDomain;
  readonly publicKey: PublicKey;
  readonly fingerprint: string;
  readonly keyRef: string;
  private readonly signer: OracleSigner;

  constructor(domain: OracleDomain, signer: OracleSigner, keyRef?: string) {
    this.domain = domain;
    this.signer = signer;
    this.publicKey = signer.publicKey;
    this.fingerprint = signer.fingerprint;
    // Never expose raw filesystem paths in public summaries.
    this.keyRef = keyRef ?? `local-dev:${domain}:${signer.fingerprint}`;
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    assertDomainMessageFormat(this.domain, message);
    let sig: Uint8Array;
    if (this.domain === "activity") {
      sig = signAttestationMessage(this.signer, message);
    } else if (this.domain === "launch-price") {
      sig = signLaunchPriceMessage(this.signer, message);
    } else {
      sig = signSnapshotMessage(this.signer, message);
    }
    return assertValidSignature(this.domain, this.publicKey, message, sig);
  }

  publicSummary(): OracleSignerPublicSummary {
    return {
      domain: this.domain,
      backend: this.backend,
      publicKey: this.publicKey.toBase58(),
      fingerprint: this.fingerprint,
      keyRef: this.keyRef,
    };
  }
}

/**
 * Structural interface compatible with Solana Keychain signers
 * (`@solana/keychain-kit-plugin` / `@solana/keychain-core` `SolanaSigner`
 * implementing `@solana/kit` `MessagePartialSigner`, or a minimal
 * `signBytes` KMS/HSM/MPC wrapper).
 */
export interface SolanaKeychainSignerLike {
  /** Base58 Solana public key (matching `@solana/kit` `Address`). */
  readonly address: string;
  /** Standard Kit / Keychain message signing method. */
  signMessages?: (
    messages: ReadonlyArray<{ content: Uint8Array; signatures: Readonly<Record<string, Uint8Array>> }>,
  ) => Promise<ReadonlyArray<Readonly<Record<string, Uint8Array>>>>;
  /** Optional raw-bytes Ed25519 signing method for lightweight Keychain adapters. */
  signBytes?: (message: Uint8Array) => Promise<Uint8Array>;
}

/**
 * Production oracle signer backend powered by Solana Keychain
 * (AWS KMS, Vault, MPC custody, or managed remote signers — zero raw
 * private keys on host disk).
 */
export class SolanaKeychainSignerBackend implements OracleSignerBackend {
  readonly backend = "solana-keychain" as const;
  readonly domain: OracleDomain;
  readonly publicKey: PublicKey;
  readonly fingerprint: string;
  readonly keyRef: string;
  private readonly keychainSigner: SolanaKeychainSignerLike;

  constructor(opts: {
    domain: OracleDomain;
    keychainSigner: SolanaKeychainSignerLike;
    keyRef: string;
    expectedPublicKey?: PublicKey | string;
  }) {
    if (!opts.keyRef || opts.keyRef.trim().length === 0) {
      throw new OracleSignerBackendError(
        "INVALID_CONFIGURATION",
        `Solana Keychain ${opts.domain} backend requires a non-empty keyRef`,
      );
    }
    if (!opts.keychainSigner.signMessages && !opts.keychainSigner.signBytes) {
      throw new OracleSignerBackendError(
        "INVALID_CONFIGURATION",
        `Solana Keychain ${opts.domain} signer must implement signMessages or signBytes`,
      );
    }
    let pk: PublicKey;
    try {
      pk = new PublicKey(opts.keychainSigner.address);
    } catch {
      throw new OracleSignerBackendError(
        "INVALID_CONFIGURATION",
        `Solana Keychain ${opts.domain} signer address is not a valid Solana public key`,
      );
    }
    if (pk.equals(PublicKey.default)) {
      throw new OracleSignerBackendError(
        "INVALID_CONFIGURATION",
        `Solana Keychain ${opts.domain} signer address must not be the default (all-zero) public key`,
      );
    }
    if (opts.expectedPublicKey !== undefined) {
      const expected =
        typeof opts.expectedPublicKey === "string"
          ? new PublicKey(opts.expectedPublicKey)
          : opts.expectedPublicKey;
      if (!pk.equals(expected)) {
        throw new OracleSignerBackendError(
          "INVALID_CONFIGURATION",
          `Solana Keychain ${opts.domain} public key mismatch: expected ${publicKeyFingerprint(expected)}, got ${publicKeyFingerprint(pk)}`,
        );
      }
    }
    this.domain = opts.domain;
    this.keychainSigner = opts.keychainSigner;
    this.publicKey = pk;
    this.fingerprint = publicKeyFingerprint(pk);
    this.keyRef = opts.keyRef.trim();
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    assertDomainMessageFormat(this.domain, message);
    let rawSig: Uint8Array | undefined;
    try {
      if (this.keychainSigner.signMessages) {
        const results = await this.keychainSigner.signMessages([
          { content: message, signatures: {} },
        ]);
        const dict = results?.[0];
        rawSig = dict?.[this.keychainSigner.address] ?? dict?.[this.publicKey.toBase58()];
      } else if (this.keychainSigner.signBytes) {
        rawSig = await this.keychainSigner.signBytes(message);
      }
    } catch (err) {
      const reason = err instanceof Error ? err.name : "UnknownError";
      throw new OracleSignerBackendError(
        "SIGNER_UNAVAILABLE",
        `Solana Keychain ${this.domain} signer failed (${reason})`,
      );
    }
    if (!rawSig) {
      throw new OracleSignerBackendError(
        "SIGNER_UNAVAILABLE",
        `Solana Keychain ${this.domain} signer returned no signature for ${this.fingerprint}`,
      );
    }
    return assertValidSignature(this.domain, this.publicKey, message, rawSig);
  }

  publicSummary(): OracleSignerPublicSummary {
    return {
      domain: this.domain,
      backend: this.backend,
      publicKey: this.publicKey.toBase58(),
      fingerprint: this.fingerprint,
      keyRef: this.keyRef,
    };
  }
}

export interface SolanaKeychainHttpTransportOptions {
  /** HTTPS endpoint (loopback http://127.0.0.1 or http://localhost allowed for local tests). */
  endpoint: string;
  /** Public Keychain key identifier / ARN. */
  keyId: string;
  /** Expected Base58 Solana public key of the remote key. */
  expectedPublicKey: string;
  /** Optional bearer token sent in Authorization header (never logged). */
  authToken?: string;
  /** Request timeout in ms (default 5000). */
  timeoutMs?: number;
  /** Injectable fetch for unit testing. */
  fetchImpl?: typeof fetch;
}

/** Maximum response body size accepted from a remote Solana Keychain gateway (16 KiB). */
export const MAX_KEYCHAIN_RESPONSE_BYTES = 16_384;

function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1" || hostname === "[::1]";
}

async function readBoundedResponseText(res: Response, maxBytes: number): Promise<string> {
  const contentLengthHeader = res.headers?.get?.("content-length");
  if (contentLengthHeader !== null && contentLengthHeader !== undefined) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error("KEYCHAIN_RESPONSE_TOO_LARGE");
    }
  }
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => undefined);
            throw new Error("KEYCHAIN_RESPONSE_TOO_LARGE");
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString("utf8");
  }
  const text = await res.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new Error("KEYCHAIN_RESPONSE_TOO_LARGE");
  }
  return text;
}

/**
 * Create a fail-closed HTTPS transport conforming to `SolanaKeychainSignerLike`
 * for calling a remote Solana Keychain signing sidecar/gateway without storing
 * raw private keys on host disk.
 */
export function createSolanaKeychainHttpTransport(
  opts: SolanaKeychainHttpTransportOptions,
): SolanaKeychainSignerLike {
  if (typeof opts.keyId !== "string" || opts.keyId.trim().length === 0) {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain keyId must be a non-empty string",
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(opts.endpoint);
  } catch {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain endpoint must be a valid URL",
    );
  }
  const isLoopback = isLoopbackHost(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain endpoint must use HTTPS for non-loopback hosts",
    );
  }
  if (!isLoopback && (typeof opts.authToken !== "string" || opts.authToken.trim().length === 0)) {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain non-loopback HTTPS endpoint requires a non-empty authToken",
    );
  }
  let expectedPk: PublicKey;
  try {
    expectedPk = new PublicKey(opts.expectedPublicKey);
  } catch {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain expectedPublicKey is not a valid Solana public key",
    );
  }
  if (expectedPk.equals(PublicKey.default)) {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain expectedPublicKey must not be the default (all-zero) public key",
    );
  }
  const timeoutMs = opts.timeoutMs ?? 5_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new OracleSignerBackendError(
      "INVALID_CONFIGURATION",
      "Solana Keychain timeoutMs must be a positive integer",
    );
  }
  const keyId = opts.keyId.trim();
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;

  return {
    address: expectedPk.toBase58(),
    async signBytes(message: Uint8Array): Promise<Uint8Array> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const headers: Record<string, string> = {
          "content-type": "application/json",
          accept: "application/json",
        };
        if (opts.authToken) {
          headers["authorization"] = `Bearer ${opts.authToken}`;
        }
        const res = await fetchFn(parsed.toString(), {
          method: "POST",
          headers,
          body: JSON.stringify({
            keyId,
            messageBase64: Buffer.from(message).toString("base64"),
          }),
          redirect: "error",
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP_${res.status}`);
        }
        const rawText = await readBoundedResponseText(res, MAX_KEYCHAIN_RESPONSE_BYTES);
        const body = JSON.parse(rawText) as { signatureBase64?: unknown; signatureHex?: unknown };
        if (
          typeof body.signatureBase64 === "string" &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(body.signatureBase64) &&
          body.signatureBase64.length % 4 === 0
        ) {
          return Uint8Array.from(Buffer.from(body.signatureBase64, "base64"));
        }
        if (typeof body.signatureHex === "string" && /^[0-9a-fA-F]{128}$/.test(body.signatureHex)) {
          return Uint8Array.from(Buffer.from(body.signatureHex, "hex"));
        }
        throw new Error("MALFORMED_KEYCHAIN_RESPONSE");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Three-domain oracle signer registry enforcing key separation and custody policy. */
export interface OracleSignerRegistry {
  readonly mode: OracleCustodyMode;
  readonly activity: OracleSignerBackend;
  readonly launchPrice: OracleSignerBackend;
  readonly snapshot: OracleSignerBackend;
  publicSummaries(): Record<OracleDomain, OracleSignerPublicSummary>;
}

/**
 * Construct a validated 3-domain `OracleSignerRegistry`.
 *
 * Fails closed if:
 *   - Any domain backend does not match its assigned `domain` label.
 *   - Any two domains share the same public key (`activity !== launchPrice !== snapshot`).
 *   - `mode === "production"` and any backend is `"local-file"`.
 */
export function createOracleSignerRegistry(opts: {
  mode: OracleCustodyMode;
  activity: OracleSignerBackend;
  launchPrice: OracleSignerBackend;
  snapshot: OracleSignerBackend;
}): OracleSignerRegistry {
  const { mode, activity, launchPrice, snapshot } = opts;

  if (activity.domain !== "activity") {
    throw new OracleCustodyPolicyError(`expected activity domain backend, got ${activity.domain}`);
  }
  if (launchPrice.domain !== "launch-price") {
    throw new OracleCustodyPolicyError(
      `expected launch-price domain backend, got ${launchPrice.domain}`,
    );
  }
  if (snapshot.domain !== "snapshot") {
    throw new OracleCustodyPolicyError(`expected snapshot domain backend, got ${snapshot.domain}`);
  }

  const all = [activity, launchPrice, snapshot];
  if (mode === "production") {
    for (const b of all) {
      if (b.backend !== "solana-keychain") {
        throw new OracleCustodyPolicyError(
          `production custody policy forbids ${b.backend} backend for ${b.domain} oracle (Solana Keychain required; zero raw private keys on host disk)`,
        );
      }
    }
  }

  const aKey = activity.publicKey.toBase58();
  const lKey = launchPrice.publicKey.toBase58();
  const sKey = snapshot.publicKey.toBase58();
  if (aKey === lKey || aKey === sKey || lKey === sKey) {
    throw new OracleKeySeparationError(
      "strict oracle key separation violated: activity_oracle, launch_price_oracle, and snapshot_oracle must be three distinct public keys",
    );
  }

  return {
    mode,
    activity,
    launchPrice,
    snapshot,
    publicSummaries() {
      return {
        activity: activity.publicSummary(),
        "launch-price": launchPrice.publicSummary(),
        snapshot: snapshot.publicSummary(),
      };
    },
  };
}

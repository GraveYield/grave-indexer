// SPDX-License-Identifier: Apache-2.0
//
// D5 — INDEPENDENT CLAIMS-SNAPSHOT REVALIDATION.
//
// The production producer (graveyield-protocol `grave-snapshotter-cli`) is
// never the sole source of truth for validating its own output. This module
// re-derives the ENTIRE snapshot the artifact claims to represent from a
// SECOND, INDEPENDENTLY OPERATED RPC endpoint, and compares it against the
// exact immutable artifact bytes:
//
//   * complete LP-holder re-enumeration (getProgramAccounts over the classic
//     SPL token program, exact size + mint memcmp — the same wire contract
//     the producer uses) with per-owner aggregation;
//   * independent total-supply reads (initial anchor + post-enumeration
//     re-read, WD-02 consistent-state protocol: every read after the anchor
//     carries `minContextSlot`, served context slots must be at least the
//     anchor, supply drift and stale context fail closed);
//   * independent UNCX `TokenLock` re-read (same 146-byte layout,
//     discriminator, PDA re-derivation and binding checks as the producer's
//     `locked.rs`) reproducing custody resolution and beneficial-owner
//     attribution;
//   * exact reconstruction of the producer's leaf-set semantics
//     (zero-balance exclusions, governed sink exclusions, custody removal,
//     locked-LP attribution merge — builder.rs steps 4b–8) and a COMPLETE
//     holder-set/balance comparison against the artifact entries;
//   * INDEPENDENT Merkle reproduction: this module carries its OWN leaf
//     encoding, sorted-pair parent hashing, tree builder and proof
//     verification (written from the published convention, NOT imported
//     from the SDK or the Rust tree). Leaves, root and every proof are
//     re-derived here and compared against the artifact;
//   * governed sink-ledger binding: when the ledger bytes are supplied,
//     their SHA-256 must equal the artifact's provenance digest and every
//     ledger field is re-validated against the independent enumeration.
//
// TRUST BOUNDARY (PRESERVED, per M1_EXECUTION_SPEC.md §5): this is
// OPERATIONAL verification. The on-chain salvage path pins total LP supply
// and checks proofs against the sealed registry root, but it does not
// prove that the root derives from a complete enumeration. D5 adds an
// independent off-chain verification gate and evidence — it does NOT
// create an on-chain cryptographic guarantee, and it must not be described
// as one.
//
// INDEPENDENCE: the endpoint used here MUST be a genuinely independent RPC
// provider (a second request to the producer's endpoint, or to the same
// underlying provider, is NOT independent evidence). The URL is NEVER
// logged, echoed, or included in errors; only the safe endpoint KIND
// ("public-rpc" | "private-rpc", the repo-wide provenance classification)
// is recorded. Endpoint-independence itself is an operational control of
// whoever configures `GY_REVALIDATION_RPC_URL`.
//
// FAIL-CLOSED: every material inconsistency — missing or incomplete
// enumeration, stale or inconsistent chain state, RPC disagreement, supply
// mismatch, holder/balance mismatch, unaccounted holders, custody/lock
// disagreement, Merkle mismatch, sink-ledger disagreement — aborts with a
// typed error and a partial evidence record. Partial verification is never
// converted into PASS.

import { createHash } from "node:crypto";

import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";

import {
  ClaimsArtifactError,
  UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID,
  verifyClaimsArtifactBytes,
  type ClaimsArtifact,
} from "./claimsArtifact.js";
import { endpointKindFor } from "./provenance.js";
import { governed, rpcJsonRequest, type RpcTransportOptions } from "./rpcTransport.js";

/** Evidence schema id for the durable revalidation record. */
export const CLAIMS_REVALIDATION_SCHEMA = "graveyield.claims-revalidation.v1";

/** The fourth release asset: the durable revalidation evidence record. */
export const CLAIMS_REVALIDATION_ASSET_NAME = "claims-artifact-revalidation.json";

/** Classic SPL Token Program — Raydium V4 LP mints are classic SPL tokens
 * (mirror of snapshotter/src/rpc.rs `SPL_TOKEN_PROGRAM_ID`). */
const SPL_TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

/** Classic SPL token layout (mirror of rpc.rs `spl_layout`). */
const SPL_ACCOUNT_SIZE = 165;
const SPL_MINT_OFFSET = 0;
const SPL_OWNER_OFFSET = 32;
const SPL_AMOUNT_OFFSET = 64;
const SPL_MINT_SIZE = 82;
const SPL_MINT_SUPPLY_OFFSET = 36;

/** UNCX `TokenLock` layout (mirror of snapshotter/src/locked.rs `uncx`). */
const UNCX_TOKEN_LOCK_SIZE = 146;
const UNCX_TOKEN_LOCK_DISC = Uint8Array.of(0x49, 0xe4, 0x90, 0xf1, 0x9a, 0x2c, 0x5d, 0xee);
const UNCX_SEED_PREFIX = "uncx_locker";
const UNCX_OFFSET_AMM_ID = 9;
const UNCX_OFFSET_LP_MINT = 41;
const UNCX_OFFSET_LOCK_GLOBAL_ID = 73;
const UNCX_OFFSET_CURRENT_LOCKED_AMOUNT = 106;
const UNCX_OFFSET_LOCK_OWNER = 114;

/** serde strings of the producer's `CustodyMatchMethod` (artifact.rs:347-350). */
const CUSTODY_METHOD_EXACT = "exact_balance_match";
const CUSTODY_METHOD_OVERRIDE = "explicit_override";

/**
 * The Solana JSON-RPC commitment values this verifier supports (R1): sent
 * as the STRING value of the config object (`commitment: this.commitment`),
 * never as a nested `{ commitment: … }` object and never defaulted.
 */
const SUPPORTED_COMMITMENTS = ["confirmed", "finalized"] as const;
type SupportedCommitment = (typeof SUPPORTED_COMMITMENTS)[number];

function isSupportedCommitment(v: unknown): v is SupportedCommitment {
  return typeof v === "string" && (SUPPORTED_COMMITMENTS as readonly string[]).includes(v);
}

export class ClaimsRevalidationError extends Error {
  /** Stable failure code (see the module docs for the taxonomy). */
  readonly code: string;
  /** Partial evidence at the point of failure (decision "fail"). */
  readonly evidence: ClaimsRevalidationEvidence | null;

  constructor(code: string, message: string, evidence: ClaimsRevalidationEvidence | null = null) {
    super(`claims-revalidation[${code}]: ${message}`);
    this.name = "ClaimsRevalidationError";
    this.code = code;
    this.evidence = evidence;
  }
}

// ---------------------------------------------------------------------------
// Independent Merkle reproduction — a deliberately separate implementation of
// the published convention (leaf = SHA256(pubkey 32B || balance_le_u64 8B);
// parent = SHA256(min || max) by lexicographic byte order; an odd node
// promotes unchanged and contributes NO proof element). Written from the
// convention, not shared with the SDK tree or the Rust tree.
// ---------------------------------------------------------------------------

function sha256(...chunks: ReadonlyArray<Uint8Array>): Uint8Array {
  const h = createHash("sha256");
  for (const c of chunks) h.update(c);
  return h.digest();
}

function u64le(v: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  const view = new DataView(buf.buffer);
  view.setBigUint64(0, v, true);
  return buf;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const ai = a[i] as number;
    const bi = b[i] as number;
    if (ai !== bi) return ai - bi;
  }
  return a.length - b.length;
}

function hashPair(a: Uint8Array, b: Uint8Array): Uint8Array {
  return compareBytes(a, b) <= 0 ? sha256(a, b) : sha256(b, a);
}

export interface IndependentEntry {
  /** Raw 32-byte owner pubkey. */
  owner: Uint8Array;
  /** Raw LP balance (base units). Strictly positive. */
  lpBalance: bigint;
}

/**
 * Independent sorted-pair Merkle tree over the canonical entry set. Fails
 * closed on empty sets, non-positive balances, duplicate owners, or
 * non-canonical (non-ascending-owner-byte) order — the same invariants the
 * producer's tree enforces.
 */
export class IndependentClaimsMerkleTree {
  private readonly levels: Uint8Array[][];

  private constructor(levels: Uint8Array[][]) {
    this.levels = levels;
  }

  static fromEntries(entries: ReadonlyArray<IndependentEntry>): IndependentClaimsMerkleTree {
    if (entries.length === 0) {
      throw new ClaimsRevalidationError("merkle-mismatch", "empty entry set — no legitimate empty root");
    }
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i] as IndependentEntry;
      if (e.owner.length !== 32) {
        throw new ClaimsRevalidationError("merkle-mismatch", `entry ${i}: owner must be 32 raw bytes`);
      }
      if (e.lpBalance <= 0n) {
        throw new ClaimsRevalidationError("merkle-mismatch", `entry ${i}: non-positive balance`);
      }
      if (i > 0) {
        const prev = entries[i - 1] as IndependentEntry;
        const cmp = compareBytes(prev.owner, e.owner);
        if (cmp === 0) {
          throw new ClaimsRevalidationError("merkle-mismatch", `duplicate owner at entry ${i}`);
        }
        if (cmp > 0) {
          throw new ClaimsRevalidationError("merkle-mismatch", `entries not in ascending owner-byte order at ${i}`);
        }
      }
    }
    const leaves = entries.map((e) => sha256(e.owner, u64le(e.lpBalance)));
    const levels: Uint8Array[][] = [leaves];
    for (;;) {
      const last = levels[levels.length - 1] as Uint8Array[];
      if (last.length <= 1) break;
      const next: Uint8Array[] = [];
      for (let i = 0; i < last.length; i += 2) {
        const a = last[i] as Uint8Array;
        const b = i + 1 < last.length ? (last[i + 1] as Uint8Array) : null;
        next.push(b ? hashPair(a, b) : a); // odd node promotes unchanged
      }
      levels.push(next);
    }
    return new IndependentClaimsMerkleTree(levels);
  }

  root(): Uint8Array {
    const last = this.levels[this.levels.length - 1] as Uint8Array[];
    if (!last || last.length === 0) {
      throw new ClaimsRevalidationError("merkle-mismatch", "tree has no root");
    }
    return last[0] as Uint8Array;
  }

  leafCount(): number {
    return (this.levels[0] as Uint8Array[]).length;
  }

  /** Hashing levels above the leaves (0 for a single-leaf tree). */
  treeDepth(): number {
    return this.levels.length - 1;
  }

  leaf(index: number): Uint8Array {
    return (this.levels[0] as Uint8Array[])[index] as Uint8Array;
  }

  /** Proof for `index` in leaf→root order; a promotion level contributes no element. */
  proof(index: number): Uint8Array[] {
    const out: Uint8Array[] = [];
    let idx = index;
    for (let lvl = 0; lvl < this.levels.length - 1; lvl++) {
      const level = this.levels[lvl] as Uint8Array[];
      if (idx % 2 === 0) {
        if (idx + 1 < level.length) out.push(level[idx + 1] as Uint8Array);
        // trailing odd node: promoted unchanged, no sibling element
      } else {
        out.push(level[idx - 1] as Uint8Array);
      }
      idx = Math.floor(idx / 2);
    }
    return out;
  }
}

/** Fold a proof leaf→root in canonical (min, max) order and compare to the root. */
export function verifyIndependentMerkleProof(
  root: Uint8Array,
  leaf: Uint8Array,
  proof: ReadonlyArray<Uint8Array>,
): boolean {
  let current = leaf;
  for (const sibling of proof) current = hashPair(current, sibling);
  return compareBytes(current, root) === 0;
}

// ---------------------------------------------------------------------------
// On-chain account parsers — mirrors of the producer's wire parsing.
// ---------------------------------------------------------------------------

/** A parsed classic SPL token account (raw enumeration result). */
export interface EnumeratedTokenAccount {
  address: string;
  owner: string;
  /** Raw balance (base units). */
  amount: bigint;
}

function decodeBase58(s: string, what: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = bs58.decode(s);
  } catch {
    throw new ClaimsRevalidationError("identity", `invalid base58 ${what}`);
  }
  if (bytes.length !== 32) {
    throw new ClaimsRevalidationError("identity", `${what} is not a 32-byte pubkey`);
  }
  return bytes;
}

/** Mirror of rpc.rs `parse_spl_token_account`. */
export function parseSplTokenAccountData(data: Uint8Array, lpMint: Uint8Array): { owner: string; amount: bigint } {
  if (data.length !== SPL_ACCOUNT_SIZE) {
    throw new ClaimsRevalidationError("rpc-error", `token account data is ${data.length} bytes, expected ${SPL_ACCOUNT_SIZE}`);
  }
  for (let i = 0; i < 32; i++) {
    if (data[SPL_MINT_OFFSET + i] !== lpMint[i]) {
      throw new ClaimsRevalidationError("rpc-error", "token account mint field does not match the queried LP mint");
    }
  }
  const owner = bs58.encode(data.slice(SPL_OWNER_OFFSET, SPL_OWNER_OFFSET + 32));
  const view = new DataView(data.buffer, data.byteOffset + SPL_AMOUNT_OFFSET, 8);
  return { owner, amount: view.getBigUint64(0, true) };
}

/** Mirror of rpc.rs `parse_spl_mint_supply`. */
export function parseSplMintSupply(data: Uint8Array): bigint {
  if (data.length !== SPL_MINT_SIZE) {
    throw new ClaimsRevalidationError("rpc-error", `mint account data is ${data.length} bytes, expected ${SPL_MINT_SIZE}`);
  }
  const view = new DataView(data.buffer, data.byteOffset + SPL_MINT_SUPPLY_OFFSET, 8);
  return view.getBigUint64(0, true);
}

export interface UncxTokenLockRecord {
  address: string;
  lockGlobalId: bigint;
  currentLockedAmount: bigint;
  lockOwner: string;
}

/** Mirror of locked.rs `TokenLockRecord::parse`: exact size, exact
 * discriminator, anti-forgery PDA re-derivation from the record's own
 * declared id, and the (amm_id, lp_mint) binding. */
export async function parseUncxTokenLock(
  address: string,
  data: Uint8Array,
  ammId: Uint8Array,
  lpMint: Uint8Array,
): Promise<UncxTokenLockRecord> {
  const invalid = (reason: string) =>
    new ClaimsRevalidationError("lock-record-invalid", `UNCX TokenLock ${address}: ${reason}`);
  if (data.length !== UNCX_TOKEN_LOCK_SIZE) throw invalid("size");
  for (let i = 0; i < 8; i++) {
    if (data[i] !== UNCX_TOKEN_LOCK_DISC[i]) throw invalid("discriminator");
  }
  const idView = new DataView(data.buffer, data.byteOffset + UNCX_OFFSET_LOCK_GLOBAL_ID, 8);
  const lockGlobalId = idView.getBigUint64(0, true);
  // PDA re-derivation: seed prefix + LE u64 global id, canonical bump.
  const [derived] = await PublicKey.findProgramAddress(
    [Buffer.from(UNCX_SEED_PREFIX, "utf8"), Buffer.from(u64le(lockGlobalId))],
    new PublicKey(UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID),
  );
  if (bs58.encode(derived.toBytes()) !== address) throw invalid("pda re-derivation");
  for (let i = 0; i < 32; i++) {
    if (data[UNCX_OFFSET_AMM_ID + i] !== ammId[i]) throw invalid("amm_id binding");
    if (data[UNCX_OFFSET_LP_MINT + i] !== lpMint[i]) throw invalid("lp_mint binding");
  }
  const amountView = new DataView(data.buffer, data.byteOffset + UNCX_OFFSET_CURRENT_LOCKED_AMOUNT, 8);
  return {
    address,
    lockGlobalId,
    currentLockedAmount: amountView.getBigUint64(0, true),
    lockOwner: bs58.encode(data.slice(UNCX_OFFSET_LOCK_OWNER, UNCX_OFFSET_LOCK_OWNER + 32)),
  };
}

// ---------------------------------------------------------------------------
// Independent second-RPC source — raw JSON-RPC with explicit commitment and
// `minContextSlot`, issued under the governed transport. The URL is never
// logged; only its safe endpoint kind is recorded.
// ---------------------------------------------------------------------------

interface RpcContextSlot {
  context?: { slot?: number };
}

function servedSlot(res: RpcContextSlot, what: string): number {
  const slot = res.context?.slot;
  if (typeof slot !== "number" || !Number.isSafeInteger(slot) || slot < 0) {
    throw new ClaimsRevalidationError("state-anchor-missing", `${what}: RPC response carried no usable context slot`);
  }
  return slot;
}

export interface InitialSupplyRead {
  amount: bigint;
  slot: number;
}

export interface EnumerationRead {
  accounts: EnumeratedTokenAccount[];
  servedSlot: number;
}

export interface TokenLockRead {
  records: UncxTokenLockRecord[];
  servedSlot: number;
}

// ---------------------------------------------------------------------------
// Endpoint-independence guard (D5 Track B, defense in depth).
//
// INDEPENDENCE IS, FUNDAMENTALLY, AN OPERATIONAL/OWNER CONTROL (see the
// module docs): no string comparison can prove that two hosts are operated by
// different infrastructure. What this guard DOES catch fail-closed is the
// concrete misconfiguration where the revalidation secret is set to the
// PRODUCER's endpoint (same URL, or the same host:port under a different
// scheme, path, or credential) — a second request to the same endpoint can
// never be independent evidence, and silently running it would violate the
// documented gate. It is wired at the production CLIs, which consult the
// producer's `SNAPSHOTTER_RPC_URL` when the environment also carries it. The
// PRODUCTION publication path additionally REQUIRES the producer endpoint to
// be present (see src/claimsPublishCli.ts): a missing producer configuration
// must never silently disable the guard there.
//
// SECRET DISCIPLINE: the error NEVER quotes either URL, its host, or any
// credential-bearing material — only the stable failure code and a fixed
// remediation sentence.
// ---------------------------------------------------------------------------

/**
 * Reduce an RPC URL to its comparable endpoint identity (hostname only):
 * scheme, port, path, userinfo and query are ALL stripped by construction —
 * none of them is allowed to serve as an escape hatch from the same-host
 * check (fail-closed posture). Returns `null` for URLs that cannot be parsed
 * — unparseable endpoints are the constructor's fail-closed business, not
 * this guard's.
 */
export function revalidationEndpointIdentityKey(rpcUrl: string): string | null {
  try {
    const url = new URL(rpcUrl.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    // url.hostname already excludes userinfo; lowercase and strip trailing
    // FQDN root dots so `host.example.com.` cannot bypass `host.example.com`.
    return url.hostname.toLowerCase().replace(/\.+$/, "");
  } catch {
    return null;
  }
}

/** The stable failure code for the same-endpoint misconfiguration. */
export const REVALIDATION_ENDPOINT_NOT_INDEPENDENT = "revalidation-endpoint-not-independent";

/** The stable failure code for a producer endpoint that is set but unusable. */
export const REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE = "revalidation-endpoint-producer-url-unparseable";

/**
 * Fail closed when the configured revalidation endpoint IS the producer's
 * endpoint (same identity key — the same HOSTNAME, under any scheme, port,
 * path, or credential: none of those is an escape). Absent/blank producer
 * URLs pass through untouched (whether the producer endpoint is REQUIRED at
 * all is a property of the CALLING context — the production publication path
 * enforces presence itself, see src/claimsPublishCli.ts). A producer URL
 * that IS set but cannot be parsed as http(s) fails closed: independence
 * cannot be verified, so it is never silently assumed.
 */
export function assertRevalidationEndpointIndependence(opts: {
  revalidationRpcUrl: string;
  producerRpcUrl?: string | null | undefined;
}): void {
  const producer = (opts.producerRpcUrl ?? "").trim();
  if (producer.length === 0) return;
  const producerKey = revalidationEndpointIdentityKey(producer);
  if (producerKey === null) {
    throw new ClaimsRevalidationError(
      REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE,
      "SNAPSHOTTER_RPC_URL is set but is not a parseable http(s) URL: the endpoint-independence guard cannot verify independence and fails closed instead of silently passing (URLs are never logged or printed)",
    );
  }
  const revalidationKey = revalidationEndpointIdentityKey(opts.revalidationRpcUrl);
  if (revalidationKey === null) return;
  if (revalidationKey === producerKey) {
    throw new ClaimsRevalidationError(
      REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
      "the revalidation RPC endpoint resolves to the same endpoint identity as the producer RPC endpoint: a second request to the same endpoint is NOT independent evidence (D5 gate 3) — configure GY_REVALIDATION_RPC_URL with a genuinely independent provider (URLs are never logged or printed)",
    );
  }
}

/**
 * The independent revalidation source. One instance = ONE endpoint: the
 * caller (not this module) is responsible for it being genuinely
 * independent of the producer's endpoint (see module docs).
 */
export class ClaimsRevalidationRpcSource {
  private readonly rpcUrl: string;
  private readonly commitment: "confirmed" | "finalized";
  private readonly transport: RpcTransportOptions | undefined;

  constructor(opts: { rpcUrl: string; commitment: "confirmed" | "finalized"; transport?: RpcTransportOptions }) {
    const url = opts.rpcUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      throw new ClaimsRevalidationError("rpc-error", "revalidation RPC URL must be an http(s) endpoint");
    }
    // R1: the commitment is EXPLICITLY validated against the supported
    // values before any request is constructed — it is sent as the string
    // value of the RPC config object, never as a nested object.
    if (!isSupportedCommitment(opts.commitment)) {
      throw new ClaimsRevalidationError(
        "rpc-error",
        `unsupported revalidation commitment ${JSON.stringify(String(opts.commitment))} (supported: ${SUPPORTED_COMMITMENTS.join(", ")})`,
      );
    }
    this.rpcUrl = url;
    this.commitment = opts.commitment;
    this.transport = opts.transport;
  }

  /** Safe, non-secret endpoint identity (never the URL). */
  endpointKind(): string {
    return endpointKindFor(this.rpcUrl);
  }

  private call(method: string, params: unknown[]): Promise<{ result: unknown }> {
    return governed<{ result: unknown }>(
      endpointKindFor(this.rpcUrl),
      () =>
        rpcJsonRequest(this.rpcUrl, { jsonrpc: "2.0", id: 1, method, params }, this.transport) as Promise<{
          result: unknown;
        }>,
    ).catch((err: unknown) => {
      // rpcJsonRequest errors already carry the endpoint KIND, never the URL.
      throw new ClaimsRevalidationError(
        "rpc-error",
        `${method} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  /** Initial supply read = the state anchor (mirror of builder.rs step 1). */
  async initialSupply(lpMint: string): Promise<InitialSupplyRead> {
    // R1: commitment is the STRING config value (standard Solana JSON-RPC
    // shape) — never a nested `{ commitment: … }` object.
    const res = await this.call("getAccountInfo", [
      lpMint,
      { encoding: "base64", commitment: this.commitment },
    ]);
    const r = res.result as { context?: { slot?: number }; value: { data: [string, string]; owner: string } | null };
    if (typeof r !== "object" || r === null || Array.isArray(r)) {
      throw new ClaimsRevalidationError("rpc-error", "initial supply read: RPC response is not a context object");
    }
    const slot = servedSlot(r, "initial supply read");
    if (!r.value) throw new ClaimsRevalidationError("rpc-error", `LP mint ${lpMint} not found at the revalidation endpoint`);
    if (r.value.owner !== SPL_TOKEN_PROGRAM_ID.toBase58()) {
      throw new ClaimsRevalidationError("rpc-error", `LP mint ${lpMint} is not owned by the classic SPL Token Program`);
    }
    const data = Buffer.from(r.value.data[0] as string, "base64");
    return { amount: parseSplMintSupply(new Uint8Array(data)), slot };
  }

  /** Full enumeration pinned to the anchor (mirror of builder.rs step 2). */
  async tokenAccounts(lpMint: string, minContextSlot: number): Promise<EnumerationRead> {
    const mintBytes = decodeBase58(lpMint, "lp_mint");
    // R1 + R2: STRING commitment and explicit `withContext: true` — without
    // it a standard Solana RPC returns a PLAIN array, not the context-wrapped
    // shape the verifier requires (a plain array is rejected fail-closed).
    const res = await this.call("getProgramAccounts", [
      SPL_TOKEN_PROGRAM_ID.toBase58(),
      {
        commitment: this.commitment,
        minContextSlot,
        encoding: "base64",
        withContext: true,
        filters: [
          { dataSize: SPL_ACCOUNT_SIZE },
          { memcmp: { offset: SPL_MINT_OFFSET, bytes: lpMint } },
        ],
      },
    ]);
    const r = res.result as unknown;
    if (Array.isArray(r)) {
      // The standard RPC behavior when `withContext` is absent/false — the
      // verifier NEVER accepts this shape (no context slot exists).
      throw new ClaimsRevalidationError(
        "state-anchor-missing",
        "holder enumeration: RPC returned a plain array (withContext not honored) — no context slot, refusing",
      );
    }
    if (typeof r !== "object" || r === null) {
      throw new ClaimsRevalidationError("rpc-error", "holder enumeration: RPC response is not an object");
    }
    const ro = r as { context?: { slot?: number }; value?: unknown };
    const served = servedSlot(ro, "holder enumeration");
    if (!Array.isArray(ro.value)) {
      throw new ClaimsRevalidationError("rpc-error", "holder enumeration: RPC response carries no account value array");
    }
    const accounts: EnumeratedTokenAccount[] = [];
    for (const item of ro.value) {
      const it = item as { pubkey: string; account: { data: [string, string] } };
      const data = new Uint8Array(Buffer.from(it.account.data[0] as string, "base64"));
      const { owner, amount } = parseSplTokenAccountData(data, mintBytes);
      accounts.push({ address: it.pubkey, owner, amount });
    }
    return { accounts, servedSlot: served };
  }

  /** Post-enumeration supply re-read pinned to the anchor (builder.rs step 3b). */
  async finalSupply(lpMint: string, minContextSlot: number): Promise<InitialSupplyRead> {
    const res = await this.call("getAccountInfo", [
      lpMint,
      { encoding: "base64", commitment: this.commitment, minContextSlot },
    ]);
    const r = res.result as { context?: { slot?: number }; value: { data: [string, string]; owner: string } | null };
    if (typeof r !== "object" || r === null || Array.isArray(r)) {
      throw new ClaimsRevalidationError("rpc-error", "final supply read: RPC response is not a context object");
    }
    const slot = servedSlot(r, "final supply read");
    if (!r.value) throw new ClaimsRevalidationError("rpc-error", `LP mint ${lpMint} not found on the final supply read`);
    if (r.value.owner !== SPL_TOKEN_PROGRAM_ID.toBase58()) {
      throw new ClaimsRevalidationError("rpc-error", `LP mint ${lpMint} is not owned by the classic SPL Token Program`);
    }
    const data = Buffer.from(r.value.data[0] as string, "base64");
    return { amount: parseSplMintSupply(new Uint8Array(data)), slot };
  }

  /** UNCX TokenLock re-read pinned to the anchor (mirror of `RpcLockedLpEvidence`). */
  async tokenLocks(ammId: string, lpMint: string, minContextSlot: number): Promise<TokenLockRead> {
    const ammBytes = decodeBase58(ammId, "pool/amm id");
    const mintBytes = decodeBase58(lpMint, "lp_mint");
    // R1 + R2: STRING commitment + explicit `withContext: true` (same
    // contract as the SPL token-account enumeration).
    const res = await this.call("getProgramAccounts", [
      UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID,
      {
        commitment: this.commitment,
        minContextSlot,
        encoding: "base64",
        withContext: true,
        filters: [
          { dataSize: UNCX_TOKEN_LOCK_SIZE },
          { memcmp: { offset: 0, bytes: bs58.encode(UNCX_TOKEN_LOCK_DISC) } },
          { memcmp: { offset: UNCX_OFFSET_AMM_ID, bytes: ammId } },
          { memcmp: { offset: UNCX_OFFSET_LP_MINT, bytes: lpMint } },
        ],
      },
    ]);
    const r = res.result as unknown;
    if (Array.isArray(r)) {
      throw new ClaimsRevalidationError(
        "state-anchor-missing",
        "UNCX lock enumeration: RPC returned a plain array (withContext not honored) — no context slot, refusing",
      );
    }
    if (typeof r !== "object" || r === null) {
      throw new ClaimsRevalidationError("rpc-error", "UNCX lock enumeration: RPC response is not an object");
    }
    const ro = r as { context?: { slot?: number }; value?: unknown };
    const served = servedSlot(ro, "UNCX lock enumeration");
    if (!Array.isArray(ro.value)) {
      throw new ClaimsRevalidationError("rpc-error", "UNCX lock enumeration: RPC response carries no account value array");
    }
    const records: UncxTokenLockRecord[] = [];
    for (const item of ro.value) {
      const it = item as { pubkey: string; account: { data: [string, string] } };
      const data = new Uint8Array(Buffer.from(it.account.data[0] as string, "base64"));
      records.push(await parseUncxTokenLock(it.pubkey, data, ammBytes, mintBytes));
    }
    records.sort((a, b) => compareBytes(decodeBase58(a.address, "lock address"), decodeBase58(b.address, "lock address")));
    return { records, servedSlot: served };
  }
}

// ---------------------------------------------------------------------------
// Governed sink-ledger re-validation (TS mirror of snapshotter/src/sink_ledger.rs).
// ---------------------------------------------------------------------------

const SINK_LEDGER_SCHEMA_VERSION = 1n;
const SINK_LEDGER_KEYS = [
  "schema_version",
  "ledger_id",
  "pool_address",
  "amm_program_id",
  "lp_mint",
  "entries",
] as const;
const SINK_LEDGER_ENTRY_KEYS = [
  "owner",
  "token_account",
  "lp_mint",
  "raw_balance",
  "rationale",
  "evidence_references",
  "approval_identities",
  "independent_reviewer",
  "approved_at",
] as const;

export interface SinkLedgerEntry {
  owner: string;
  token_account: string;
  lp_mint: string;
  raw_balance: bigint;
  rationale: string;
  evidence_references: string[];
  approval_identities: string[];
  independent_reviewer: string;
  approved_at: string;
}

export interface SinkLedger {
  schema_version: bigint;
  ledger_id: string;
  pool_address: string;
  amm_program_id: string;
  lp_mint: string;
  entries: SinkLedgerEntry[];
}

function exactKeys(obj: Record<string, unknown>, keys: readonly string[], what: string): void {
  const expected = new Set(keys);
  for (const k of Object.keys(obj)) {
    if (!expected.has(k)) throw new ClaimsRevalidationError("sink-ledger-mismatch", `${what}: unexpected field "${k}"`);
  }
  for (const k of keys) {
    if (!(k in obj)) throw new ClaimsRevalidationError("sink-ledger-mismatch", `${what}: missing field "${k}"`);
  }
}

function nonEmptyString(v: unknown, what: string): string {
  if (typeof v !== "string" || v.length === 0) {
    throw new ClaimsRevalidationError("sink-ledger-mismatch", `${what} must be a non-empty string`);
  }
  return v;
}

function stringList(v: unknown, what: string): string[] {
  if (!Array.isArray(v) || v.length === 0) {
    throw new ClaimsRevalidationError("sink-ledger-mismatch", `${what} must be a non-empty array`);
  }
  return v.map((x, i) => nonEmptyString(x, `${what}[${i}]`));
}

/** Parse + validate the governed ledger EXACTLY as the producer does
 * (identity binding against pool/amm/mint is applied by the caller). */
export function parseSinkLedger(bytes: Uint8Array): SinkLedger {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch (err) {
    throw new ClaimsRevalidationError("sink-ledger-mismatch", `not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new ClaimsRevalidationError("sink-ledger-mismatch", "ledger is not a JSON object");
  }
  const obj = parsed as Record<string, unknown>;
  exactKeys(obj, SINK_LEDGER_KEYS, "sink ledger");
  if (typeof obj.schema_version !== "number" || BigInt(obj.schema_version) !== SINK_LEDGER_SCHEMA_VERSION) {
    throw new ClaimsRevalidationError("sink-ledger-mismatch", `unsupported sink ledger schema_version (only 1 is supported)`);
  }
  const entriesRaw = obj.entries;
  if (!Array.isArray(entriesRaw)) {
    throw new ClaimsRevalidationError("sink-ledger-mismatch", "entries must be an array");
  }
  const entries: SinkLedgerEntry[] = entriesRaw.map((e, i) => {
    if (typeof e !== "object" || e === null) {
      throw new ClaimsRevalidationError("sink-ledger-mismatch", `entry ${i} is not an object`);
    }
    const eo = e as Record<string, unknown>;
    exactKeys(eo, SINK_LEDGER_ENTRY_KEYS, `entry ${i}`);
    const owner = nonEmptyString(eo.owner, `entry ${i} owner`);
    const tokenAccount = nonEmptyString(eo.token_account, `entry ${i} token_account`);
    const lpMint = nonEmptyString(eo.lp_mint, `entry ${i} lp_mint`);
    decodeBase58(owner, `entry ${i} owner`);
    decodeBase58(tokenAccount, `entry ${i} token_account`);
    decodeBase58(lpMint, `entry ${i} lp_mint`);
    const raw = eo.raw_balance;
    if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw <= 0) {
      throw new ClaimsRevalidationError("sink-ledger-mismatch", `entry ${i} raw_balance must be a positive integer`);
    }
    return {
      owner,
      token_account: tokenAccount,
      lp_mint: lpMint,
      raw_balance: BigInt(raw),
      rationale: nonEmptyString(eo.rationale, `entry ${i} rationale`),
      evidence_references: stringList(eo.evidence_references, `entry ${i} evidence_references`),
      approval_identities: stringList(eo.approval_identities, `entry ${i} approval_identities`),
      independent_reviewer: nonEmptyString(eo.independent_reviewer, `entry ${i} independent_reviewer`),
      approved_at: nonEmptyString(eo.approved_at, `entry ${i} approved_at`),
    };
  });
  const seenOwners = new Set<string>();
  const seenAccounts = new Set<string>();
  for (const e of entries) {
    if (seenOwners.has(e.owner)) throw new ClaimsRevalidationError("sink-ledger-mismatch", `duplicate owner ${e.owner}`);
    if (seenAccounts.has(e.token_account)) {
      throw new ClaimsRevalidationError("sink-ledger-mismatch", `duplicate token_account ${e.token_account}`);
    }
    if (e.owner === e.token_account) {
      throw new ClaimsRevalidationError("sink-ledger-mismatch", "token_account must differ from owner");
    }
    seenOwners.add(e.owner);
    seenAccounts.add(e.token_account);
  }
  return {
    schema_version: BigInt(obj.schema_version as number),
    ledger_id: nonEmptyString(obj.ledger_id, "ledger_id"),
    pool_address: nonEmptyString(obj.pool_address, "pool_address"),
    amm_program_id: nonEmptyString(obj.amm_program_id, "amm_program_id"),
    lp_mint: nonEmptyString(obj.lp_mint, "lp_mint"),
    entries,
  };
}

// ---------------------------------------------------------------------------
// Evidence record + gate.
// ---------------------------------------------------------------------------

export interface RevalidationCheck {
  id: string;
  detail?: string;
}

export interface ClaimsRevalidationEvidence {
  schema: string;
  decision: "pass" | "fail";
  verified_at_unix_ms: number;
  artifact_sha256: string;
  artifact_byte_length: number;
  pool_address: string;
  amm_program_id: string;
  lp_mint: string;
  artifact_snapshot_slot: string;
  commitment: string;
  /** Safe endpoint identity — NEVER the URL. */
  endpoint_kind: string;
  /** The verifier's own anchored state slot. */
  anchor_slot: string;
  initial_supply: { slot: string; amount: string };
  final_supply: { slot: string; amount: string };
  enumeration: { account_count: number; owner_count: number; balance_total: string; served_slot: string };
  token_locks: { records_seen: number; total_locked: string; served_slot: string };
  merkle: { leaf_count: number; tree_depth: number; root: string };
  sink_ledger: { verified: boolean; input_sha256: string } | null;
  checks: RevalidationCheck[];
  failures?: Array<{ code: string; message: string }>;
}

/** The D5 gate the publication sequence calls with the EXACT artifact bytes. */
export interface ClaimsRevalidationGate {
  verify(artifactBytes: Uint8Array): Promise<ClaimsRevalidationEvidence>;
}

/**
 * Build the production gate over ONE independent RPC endpoint. The endpoint
 * MUST be operated independently of the producer's endpoint — that is an
 * operational responsibility of whoever configures the URL and is recorded
 * (kind only) in the evidence.
 */
export function claimsRevalidationGate(opts: {
  rpcUrl: string;
  transport?: RpcTransportOptions;
  /** Optional governed sink-ledger bytes to bind (digest + full re-validation). */
  sinkLedgerBytes?: Uint8Array;
  now?: () => number;
}): ClaimsRevalidationGate {
  return {
    verify: (artifactBytes: Uint8Array) => {
      // The commitment is read from the artifact itself (verified
      // claims-grade by the structural gate): comparable state is the
      // artifact's own commitment level.
      const revalidateOpts: RevalidateOptions = {
        rpcUrl: opts.rpcUrl,
        artifactBytes,
      };
      if (opts.now !== undefined) revalidateOpts.now = opts.now;
      if (opts.sinkLedgerBytes !== undefined) revalidateOpts.sinkLedgerBytes = opts.sinkLedgerBytes;
      if (opts.transport !== undefined) revalidateOpts.transport = opts.transport;
      return revalidateClaimsArtifact(revalidateOpts);
    },
  };
}

// ---------------------------------------------------------------------------
// The orchestrator.
// ---------------------------------------------------------------------------

export interface RevalidateOptions {
  rpcUrl: string;
  artifactBytes: Uint8Array;
  /** Optional governed sink-ledger bytes to bind (digest + full re-validation). */
  sinkLedgerBytes?: Uint8Array;
  transport?: RpcTransportOptions;
  now?: () => number;
}

class EvidenceBuilder {
  private readonly checks: RevalidationCheck[] = [];
  private readonly failures: Array<{ code: string; message: string }> = [];

  ok(id: string, detail?: string): void {
    this.checks.push(detail === undefined ? { id } : { id, detail });
  }

  fail(code: string, message: string): never {
    this.failures.push({ code, message });
    throw new ClaimsRevalidationError(code, message, null); // evidence attached by the orchestrator
  }

  allChecks(): RevalidationCheck[] {
    return [...this.checks];
  }

  allFailures(): Array<{ code: string; message: string }> {
    return [...this.failures];
  }
}

/**
 * Independently revalidate a claims artifact against a second RPC endpoint.
 * Resolves ONLY when every check passes; any material inconsistency throws
 * `ClaimsRevalidationError` (with the partial evidence attached).
 */
export async function revalidateClaimsArtifact(opts: RevalidateOptions): Promise<ClaimsRevalidationEvidence> {
  const now = opts.now ?? Date.now;
  const ev: ClaimsRevalidationEvidence = {
    schema: CLAIMS_REVALIDATION_SCHEMA,
    decision: "fail",
    verified_at_unix_ms: now(),
    artifact_sha256: "",
    artifact_byte_length: 0,
    pool_address: "",
    amm_program_id: "",
    lp_mint: "",
    artifact_snapshot_slot: "0",
    commitment: "",
    endpoint_kind: "",
    anchor_slot: "0",
    initial_supply: { slot: "0", amount: "0" },
    final_supply: { slot: "0", amount: "0" },
    enumeration: { account_count: 0, owner_count: 0, balance_total: "0", served_slot: "0" },
    token_locks: { records_seen: 0, total_locked: "0", served_slot: "0" },
    merkle: { leaf_count: 0, tree_depth: 0, root: "" },
    sink_ledger: null,
    checks: [],
    failures: [],
  };
  const b = new EvidenceBuilder();
  const attempt = async (): Promise<void> => {
    // ── Exact-byte identity ────────────────────────────────────────────────
    const bytes = Uint8Array.from(opts.artifactBytes);
    ev.artifact_sha256 = createHash("sha256").update(bytes).digest("hex");
    ev.artifact_byte_length = bytes.byteLength;

    // ── Structural verification (the D4 gate — reused, not duplicated) ────
    let artifact: ClaimsArtifact;
    let rootHex: string;
    let snapshotSlot: number;
    try {
      const v = verifyClaimsArtifactBytes(bytes);
      artifact = v.artifact;
      rootHex = v.rootHex;
      snapshotSlot = v.snapshotSlot;
    } catch (err) {
      throw new ClaimsRevalidationError(
        "artifact-structure",
        `artifact failed the claims-grade structural verification: ${err instanceof ClaimsArtifactError ? err.message : String(err)}`,
      );
    }
    b.ok("artifact-structure");
    ev.pool_address = artifact.pool_address;
    ev.amm_program_id = artifact.amm_program_id;
    ev.lp_mint = artifact.lp_mint;
    ev.artifact_snapshot_slot = artifact.snapshot_slot.toString();
    ev.commitment = artifact.provenance.lock_evidence.commitment;

    // R1: the artifact's commitment is EXPLICITLY validated against the
    // supported values (never cast blindly) — the structural gate already
    // enforces this; the re-check is defense in depth before any RPC call.
    const artifactCommitment = artifact.provenance.lock_evidence.commitment;
    if (!isSupportedCommitment(artifactCommitment)) {
      b.fail(
        "artifact-structure",
        `unsupported lock_evidence.commitment ${JSON.stringify(String(artifactCommitment))} (supported: ${SUPPORTED_COMMITMENTS.join(", ")})`,
      );
    }
    const sourceOpts: { rpcUrl: string; commitment: "confirmed" | "finalized"; transport?: RpcTransportOptions } = {
      rpcUrl: opts.rpcUrl,
      commitment: artifactCommitment as "confirmed" | "finalized",
    };
    if (opts.transport !== undefined) sourceOpts.transport = opts.transport;
    const source = new ClaimsRevalidationRpcSource(sourceOpts);
    ev.endpoint_kind = source.endpointKind();

    // ── Independent consistent-state reads (WD-02) ────────────────────────
    const initial = await source.initialSupply(artifact.lp_mint);
    if (initial.slot <= 0) b.fail("state-anchor-missing", "initial supply read carried no usable context slot");
    const anchorSlot = initial.slot;
    ev.anchor_slot = String(anchorSlot);
    ev.initial_supply = { slot: String(initial.slot), amount: initial.amount.toString() };

    // ── R3: INDEPENDENT ANCHOR FRESHNESS vs the artifact snapshot ─────────
    // A second RPC that is BEHIND the artifact's snapshot state must never
    // produce a PASS merely because balances and supply happen to match.
    // Both values are recorded in the evidence (artifact_snapshot_slot,
    // anchor_slot); failure is explicit and machine-readable.
    if (anchorSlot < snapshotSlot) {
      b.fail(
        "anchor-behind-snapshot",
        `independent anchor slot ${anchorSlot} is OLDER than the artifact snapshot slot ${snapshotSlot} — a second RPC behind the snapshot state cannot validate it, no matter how the balances compare`,
      );
    }
    b.ok("anchor-freshness", `independent anchor ${anchorSlot} >= artifact snapshot slot ${snapshotSlot}`);
    b.ok("state-anchor");

    const enumeration = await source.tokenAccounts(artifact.lp_mint, anchorSlot);
    if (enumeration.servedSlot < anchorSlot) {
      b.fail("stale-state", `enumeration served slot ${enumeration.servedSlot} is older than the anchor ${anchorSlot}`);
    }
    ev.enumeration = {
      account_count: enumeration.accounts.length,
      owner_count: new Set(enumeration.accounts.map((a) => a.owner)).size,
      balance_total: "0",
      served_slot: String(enumeration.servedSlot),
    };
    b.ok("enumeration-fresh");

    const final = await source.finalSupply(artifact.lp_mint, anchorSlot);
    if (final.slot < anchorSlot) {
      b.fail("stale-state", `final supply read served slot ${final.slot} is older than the anchor ${anchorSlot}`);
    }
    ev.final_supply = { slot: String(final.slot), amount: final.amount.toString() };
    if (final.amount !== initial.amount) {
      b.fail(
        "supply-drift",
        `supply moved between the anchor and the re-read: ${initial.amount} → ${final.amount} (inconsistent state; nothing accepted)`,
      );
    }
    b.ok("supply-agreement");

    // ── Complete holder-set reconstruction (builder.rs steps 3–8) ─────────
    const perOwner = new Map<string, bigint>();
    const accountsByAddress = new Map<string, EnumeratedTokenAccount>();
    let enumeratedTotal = 0n;
    for (const acct of enumeration.accounts) {
      enumeratedTotal += acct.amount;
      accountsByAddress.set(acct.address, acct);
      perOwner.set(acct.owner, (perOwner.get(acct.owner) ?? 0n) + acct.amount);
    }
    ev.enumeration.balance_total = enumeratedTotal.toString();

    if (enumeratedTotal !== initial.amount) {
      b.fail(
        "supply-mismatch",
        `Σ enumerated balances (${enumeratedTotal}) != independently read LP supply (${initial.amount}) — incomplete enumeration`,
      );
    }
    if (initial.amount !== artifact.lp_total_supply_at_snapshot) {
      b.fail(
        "supply-mismatch",
        `independent supply ${initial.amount} != artifact supply ${artifact.lp_total_supply_at_snapshot}`,
      );
    }
    b.ok("supply-reconciliation");

    // ── Independent UNCX lock evidence + custody reproduction ─────────────
    const locks = await source.tokenLocks(artifact.pool_address, artifact.lp_mint, anchorSlot);
    if (locks.servedSlot < anchorSlot) {
      b.fail("stale-state", `UNCX lock enumeration served slot ${locks.servedSlot} is older than the anchor ${anchorSlot}`);
    }
    ev.token_locks = {
      records_seen: locks.records.length,
      total_locked: "0",
      served_slot: String(locks.servedSlot),
    };
    let totalLocked = 0n;
    const attributions = new Map<string, bigint>();
    for (const rec of locks.records) {
      totalLocked += rec.currentLockedAmount;
      attributions.set(rec.lockOwner, (attributions.get(rec.lockOwner) ?? 0n) + rec.currentLockedAmount);
    }
    ev.token_locks.total_locked = totalLocked.toString();

    if (totalLocked !== artifact.locked.total_locked) {
      b.fail(
        "lock-mismatch",
        `independent UNCX locked total ${totalLocked} != artifact total_locked ${artifact.locked.total_locked}`,
      );
    }
    if (BigInt(locks.records.length) !== artifact.locked.lock_records_seen) {
      b.fail(
        "lock-mismatch",
        `independent UNCX record count ${locks.records.length} != artifact lock_records_seen ${artifact.locked.lock_records_seen}`,
      );
    }
    const artifactAttributions = new Map(artifact.locked.attributions.map((a) => [a.owner, a.lp_balance]));
    if (artifactAttributions.size !== attributions.size) {
      b.fail("lock-mismatch", `attribution owner sets differ (artifact ${artifactAttributions.size} vs independent ${attributions.size})`);
    }
    for (const [owner, amount] of attributions) {
      const expected = artifactAttributions.get(owner);
      if (expected === undefined || expected !== amount) {
        b.fail("lock-mismatch", `attribution for ${owner}: artifact ${expected ?? "absent"} vs independent ${amount}`);
      }
    }
    b.ok("lock-evidence");

    // ── Custody resolution reproduction (builder.rs step 6) ───────────────
    const custody = artifact.locked.custody;
    if (totalLocked > 0n) {
      if (!custody) b.fail("custody-mismatch", "locked LP present but the artifact records no custody");
      else {
        const chosen = accountsByAddress.get(custody.token_account);
        if (!chosen || chosen.owner !== custody.owner || chosen.amount !== custody.balance) {
          b.fail("custody-mismatch", `custody account ${custody.token_account} does not reconcile against the independent enumeration`);
        }
        if (chosen && chosen.amount !== totalLocked) {
          b.fail("custody-mismatch", `custody balance ${chosen.amount} != independent locked total ${totalLocked}`);
        }
        const candidates = enumeration.accounts.filter((a) => a.amount === totalLocked).length;
        if (custody.method === CUSTODY_METHOD_EXACT && candidates !== 1) {
          b.fail("custody-mismatch", `custody method ${CUSTODY_METHOD_EXACT} but ${candidates} exact-balance candidates exist`);
        }
        if (custody.method === CUSTODY_METHOD_OVERRIDE) {
          const ownerCandidate = enumeration.accounts.some(
            (a) => a.amount === totalLocked && a.owner === custody.owner,
          );
          if (!ownerCandidate) {
            b.fail("custody-mismatch", "custody override does not name an exact-balance candidate owner");
          }
        }
        if (custody.method !== CUSTODY_METHOD_EXACT && custody.method !== CUSTODY_METHOD_OVERRIDE) {
          b.fail("custody-mismatch", `unknown custody method ${custody.method}`);
        }
        if (attributions.has(custody.owner)) {
          b.fail("custody-mismatch", `custody owner ${custody.owner} is also a lock attribution owner`);
        }
        b.ok("custody-resolution");
      }
    } else if (custody) {
      b.fail("custody-mismatch", "no locked LP independently observed but the artifact records a custody account");
    }

    // ── Exclusion ledger reproduction (builder.rs step 5 + 4b) ────────────
    const zeroBalanceOwners = new Set([...perOwner.entries()].filter(([, amt]) => amt === 0n).map(([o]) => o));
    const artifactZero = new Set(artifact.exclusions.filter((e) => e.reason === "zero_balance").map((e) => e.owner));
    const artifactSinks = artifact.exclusions.filter((e) => e.reason === "explicit_sink");
    const artifactSinkOwners = new Set(artifactSinks.map((e) => e.owner));
    const unknownReason = artifact.exclusions.filter((e) => e.reason !== "zero_balance" && e.reason !== "explicit_sink");
    if (unknownReason.length > 0) b.fail("exclusion-mismatch", `unsupported exclusion reason(s): ${unknownReason.map((e) => e.reason).join(", ")}`);
    for (const e of artifact.exclusions) {
      const chain = perOwner.get(e.owner);
      if (chain === undefined) {
        b.fail("exclusion-mismatch", `excluded owner ${e.owner} is not present in the independent enumeration`);
      } else if (chain !== e.lp_balance) {
        b.fail("exclusion-mismatch", `excluded owner ${e.owner}: artifact balance ${e.lp_balance} != independent ${chain}`);
      }
    }
    for (const owner of artifactZero) {
      if (!zeroBalanceOwners.has(owner)) {
        b.fail("exclusion-mismatch", `zero_balance exclusion ${owner} does not have a zero independent balance`);
      }
    }
    const onChainZeroExcluded = [...zeroBalanceOwners].filter((o) => !artifactSinkOwners.has(o) && !artifactZero.has(o));
    if (onChainZeroExcluded.length > 0) {
      b.fail("exclusion-mismatch", `zero-balance owner(s) missing from the artifact exclusions: ${onChainZeroExcluded.join(", ")}`);
    }
    if (artifactSinks.length > 0 && artifact.provenance.sink_ledger === null) {
      b.fail("exclusion-mismatch", "explicit sink exclusions present without governed sink-ledger provenance");
    }
    // ── R4: governed sink exclusions REQUIRE the exact ledger bytes ───────
    // The mandatory gate can never accept a sink-bearing artifact on
    // provenance metadata alone: the EXACT governed ledger bytes must be
    // supplied (the production handoff retrieves them from the same
    // producer run) and are digest-bound and fully re-validated below.
    if (artifactSinks.length > 0 && opts.sinkLedgerBytes === undefined) {
      b.fail(
        "sink-ledger-required",
        "artifact contains governed sink exclusions but NO governed sink-ledger bytes were supplied to the mandatory gate — publication cannot proceed without the exact ledger (R4 fail-closed)",
      );
    }
    if (artifactSinks.length > 0 && artifact.provenance.sink_ledger !== null) {
      if (BigInt(artifactSinks.length) !== artifact.provenance.sink_ledger.entry_count) {
        b.fail(
          "exclusion-mismatch",
          `sink-ledger provenance entry_count ${artifact.provenance.sink_ledger.entry_count} != ${artifactSinks.length} explicit_sink exclusions`,
        );
      }
      const sinkSum = artifactSinks.reduce((acc, e) => acc + e.lp_balance, 0n);
      if (sinkSum !== artifact.provenance.sink_ledger.sink_exclusions_total) {
        b.fail("exclusion-mismatch", "Σ explicit_sink balances != provenance sink_exclusions_total");
      }
    }
    b.ok("exclusion-ledger");

    // ── Optional governed sink-ledger binding (exact bytes + digest) ──────
    if (opts.sinkLedgerBytes !== undefined) {
      const ledgerBytes = Uint8Array.from(opts.sinkLedgerBytes);
      const digest = createHash("sha256").update(ledgerBytes).digest("hex");
      if (artifact.provenance.sink_ledger === null || digest !== artifact.provenance.sink_ledger.input_sha256) {
        b.fail("sink-ledger-mismatch", "supplied ledger digest does not match the artifact's provenance input_sha256");
      }
      const ledger = parseSinkLedger(ledgerBytes);
      if (ledger.pool_address !== artifact.pool_address || ledger.amm_program_id !== artifact.amm_program_id || ledger.lp_mint !== artifact.lp_mint) {
        b.fail("sink-ledger-mismatch", "ledger identity does not bind the artifact's pool/AMM/mint");
      }
      const ledgerOwners = new Set(ledger.entries.map((e) => e.owner));
      if (ledgerOwners.size !== ledger.entries.length) b.fail("sink-ledger-mismatch", "duplicate ledger owners");
      if (ledgerOwners.size !== artifactSinkOwners.size || [...artifactSinkOwners].some((o) => !ledgerOwners.has(o))) {
        b.fail("sink-ledger-mismatch", "ledger owners do not equal the artifact's explicit_sink exclusion owners");
      }
      let ledgerTotal = 0n;
      for (const entry of ledger.entries) {
        if (entry.lp_mint !== ledger.lp_mint) b.fail("sink-ledger-mismatch", `ledger entry ${entry.owner} binds a different LP mint`);
        const enumerated = perOwner.get(entry.owner);
        if (enumerated === undefined || enumerated !== entry.raw_balance) {
          b.fail("sink-ledger-mismatch", `ledger entry ${entry.owner}: declared balance ${entry.raw_balance} != independent enumerated ${enumerated ?? "absent"}`);
        }
        const acct = accountsByAddress.get(entry.token_account);
        if (!acct || acct.owner !== entry.owner || acct.amount !== entry.raw_balance) {
          b.fail("sink-ledger-mismatch", `ledger entry ${entry.owner}: token_account does not carry the full declared balance`);
        }
        ledgerTotal += entry.raw_balance;
      }
      if (artifact.provenance.sink_ledger !== null && BigInt(ledger.entries.length) !== artifact.provenance.sink_ledger.entry_count) {
        b.fail("sink-ledger-mismatch", "ledger entry count disagrees with the artifact provenance");
      }
      if (artifact.provenance.sink_ledger !== null && ledgerTotal !== artifact.provenance.sink_ledger.sink_exclusions_total) {
        b.fail("sink-ledger-mismatch", "Σ ledger raw_balance disagrees with the artifact provenance sink_exclusions_total");
      }
      ev.sink_ledger = { verified: true, input_sha256: digest };
      b.ok("sink-ledger-binding");
    }

    // ── Holder-set reconstruction + complete comparison ───────────────────
    const expectedEntries = new Map<string, bigint>();
    for (const [owner, amount] of perOwner) {
      if (amount === 0n) continue;
      if (artifactSinkOwners.has(owner)) continue;
      if (custody && totalLocked > 0n && owner === custody.owner) continue;
      expectedEntries.set(owner, amount);
    }
    for (const [owner, amount] of attributions) {
      expectedEntries.set(owner, (expectedEntries.get(owner) ?? 0n) + amount);
    }
    const artifactEntries = new Map(artifact.entries.map((e) => [e.owner, e.lp_balance]));
    const missing = [...expectedEntries.keys()].filter((o) => !artifactEntries.has(o));
    const unexpected = [...artifactEntries.keys()].filter((o) => !expectedEntries.has(o));
    if (missing.length > 0) b.fail("holder-mismatch", `holder(s) required by the independent enumeration are missing from the artifact: ${missing.join(", ")}`);
    if (unexpected.length > 0) b.fail("holder-mismatch", `artifact entr(y|ies) not supported by the independent enumeration: ${unexpected.join(", ")}`);
    for (const [owner, balance] of expectedEntries) {
      const got = artifactEntries.get(owner);
      if (got !== balance) {
        b.fail("holder-mismatch", `balance mismatch for ${owner}: artifact ${got ?? "absent"} vs independent ${balance}`);
      }
    }
    b.ok("holder-set");

    // ── Closing reconciliation identity against INDEPENDENT totals ────────
    const expectedEntriesTotal = [...expectedEntries.values()].reduce((a, v) => a + v, 0n);
    const sinkTotal = artifactSinks.reduce((acc, e) => acc + e.lp_balance, 0n);
    if (expectedEntriesTotal + sinkTotal !== enumeratedTotal) {
      b.fail("reconciliation-mismatch", `entries (${expectedEntriesTotal}) + sink exclusions (${sinkTotal}) != independent enumerated total (${enumeratedTotal})`);
    }
    if (artifact.reconciliation.entries_total !== expectedEntriesTotal) {
      b.fail("reconciliation-mismatch", `artifact entries_total ${artifact.reconciliation.entries_total} != independent ${expectedEntriesTotal}`);
    }
    if (artifact.reconciliation.enumerated_total !== enumeratedTotal) {
      b.fail("reconciliation-mismatch", `artifact enumerated_total ${artifact.reconciliation.enumerated_total} != independent ${enumeratedTotal}`);
    }
    b.ok("reconciliation-closing");

    // ── Independent Merkle reproduction ───────────────────────────────────
    const independentEntries: IndependentEntry[] = artifact.entries.map((e) => ({
      owner: decodeBase58(e.owner, "entry owner"),
      lpBalance: e.lp_balance,
    }));
    const tree = IndependentClaimsMerkleTree.fromEntries(independentEntries);
    const derivedRoot = Buffer.from(tree.root()).toString("hex");
    ev.merkle = { leaf_count: tree.leafCount(), tree_depth: tree.treeDepth(), root: derivedRoot };
    if (derivedRoot !== rootHex || derivedRoot !== artifact.merkle_root) {
      b.fail("merkle-mismatch", `independently derived root ${derivedRoot} != artifact root ${artifact.merkle_root}`);
    }
    for (let i = 0; i < artifact.entries.length; i++) {
      const entry = artifact.entries[i] as ClaimsArtifact["entries"][number];
      const leafHex = Buffer.from(tree.leaf(i)).toString("hex");
      if (leafHex !== entry.leaf) {
        b.fail("merkle-mismatch", `independently derived leaf ${i} does not match the artifact leaf (owner ${entry.owner})`);
      }
      const independentProof = tree.proof(i).map((p) => Buffer.from(p).toString("hex"));
      if (independentProof.length !== entry.proof.length || independentProof.some((p, j) => p !== entry.proof[j])) {
        b.fail("merkle-mismatch", `independently derived proof ${i} does not match the artifact proof (owner ${entry.owner})`);
      }
      if (!verifyIndependentMerkleProof(tree.root(), tree.leaf(i), tree.proof(i))) {
        b.fail("merkle-mismatch", `independently derived proof ${i} does not fold to the independently derived root`);
      }
    }
    if (BigInt(tree.leafCount()) !== artifact.leaf_count || BigInt(tree.treeDepth()) !== artifact.tree_depth) {
      b.fail("merkle-mismatch", "independent leaf count / tree depth disagree with the artifact");
    }
    b.ok("merkle-independent");
  };

  try {
    await attempt();
  } catch (err) {
    if (err instanceof ClaimsRevalidationError) {
      ev.decision = "fail";
      ev.failures = [...b.allFailures()];
      if (ev.failures.length === 0) {
        ev.failures = [{ code: err.code, message: err.message }];
      }
      (err as { evidence: ClaimsRevalidationEvidence | null }).evidence = ev;
      throw err;
    }
    throw err;
  }
  ev.decision = "pass";
  ev.checks = b.allChecks();
  ev.failures = [];
  return ev;
}

// ---------------------------------------------------------------------------
// Evidence binding — the publication sequence uses this to prove the gate
// verified the EXACT bytes it is about to publish (never another artifact).
// ---------------------------------------------------------------------------

export interface RevalidationBindingExpectation {
  artifactSha256: string;
  artifactByteLength: number;
  pool: string;
  snapshotSlot: number;
  merkleRoot: string;
  leafCount: number;
}

/**
 * Field-for-field binding of a revalidation evidence record to the exact
 * artifact the caller is about to persist. ANY disagreement (including a
 * PASS produced for a different artifact) is rejected — the verifier cannot
 * accidentally validate one artifact and report success for another.
 */
export function validateRevalidationEvidenceBinding(
  evidence: ClaimsRevalidationEvidence,
  expected: RevalidationBindingExpectation,
): void {
  const reject = (why: string): never => {
    throw new ClaimsRevalidationError("evidence-binding", `revalidation evidence is not bound to this artifact: ${why}`);
  };
  if (evidence.schema !== CLAIMS_REVALIDATION_SCHEMA) reject(`schema ${evidence.schema}`);
  if (evidence.decision !== "pass") reject(`decision ${evidence.decision}`);
  if (evidence.artifact_sha256 !== expected.artifactSha256) {
    reject(`artifact_sha256 ${evidence.artifact_sha256} != ${expected.artifactSha256}`);
  }
  if (evidence.artifact_byte_length !== expected.artifactByteLength) {
    reject(`artifact_byte_length ${evidence.artifact_byte_length} != ${expected.artifactByteLength}`);
  }
  if (evidence.pool_address !== expected.pool) reject(`pool ${evidence.pool_address} != ${expected.pool}`);
  if (evidence.artifact_snapshot_slot !== String(expected.snapshotSlot)) {
    reject(`snapshot_slot ${evidence.artifact_snapshot_slot} != ${expected.snapshotSlot}`);
  }
  if (evidence.merkle.root !== expected.merkleRoot) {
    reject(`merkle root ${evidence.merkle.root} != ${expected.merkleRoot}`);
  }
  if (evidence.merkle.leaf_count !== expected.leafCount) {
    reject(`leaf count ${evidence.merkle.leaf_count} != ${expected.leafCount}`);
  }
  if (typeof evidence.endpoint_kind !== "string" || evidence.endpoint_kind.length === 0) {
    reject("endpoint_kind missing");
  }
  if (!Array.isArray(evidence.checks) || evidence.checks.length === 0) reject("no checks recorded");
}

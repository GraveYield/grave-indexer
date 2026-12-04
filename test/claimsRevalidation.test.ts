// SPDX-License-Identifier: Apache-2.0
//
// D5 — independent claims-snapshot revalidation tests.
//
// Two layers:
//   1. The REAL verifier (`revalidateClaimsArtifact`) driven against a
//      deterministic MOCK second RPC (an in-memory chain state served
//      through `fetchImpl`) — the adversarial battery: incomplete
//      enumeration, RPC disagreement, stale state, altered artifact bytes,
//      holder/balance lies with CONSISTENTLY recomputed Merkle roots,
//      supply mismatch, custody/lock tampering, sink-ledger disagreement,
//      and evidence-binding substitution at the publication boundary.
//      A mocked second RPC is deterministic-test evidence ONLY — it does
//      not demonstrate real independent-RPC verification; the production
//      gate runs against `GY_REVALIDATION_RPC_URL`.
//   2. The independent Merkle implementation cross-checked BIT-FOR-BIT
//      against the byte-locked SDK tree (the producer convention) so the
//      independent re-derivation can never silently drift from the
//      convention it audits.

import { offlineGithubFetch } from "./installOfflineGithubFetch.js";

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";

import { PublicKey } from "@solana/web3.js";
import { SnapshotMerkleTree, verifyMerkleProof } from "@graveyield/sdk";

import {
  UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID,
  verifyClaimsArtifactBytes,
} from "../src/claimsArtifact.js";
import {
  CLAIMS_REVALIDATION_SCHEMA,
  IndependentClaimsMerkleTree,
  ClaimsRevalidationError,
  parseSplTokenAccountData,
  parseSplMintSupply,
  parseUncxTokenLock,
  revalidateClaimsArtifact,
  claimsRevalidationGate,
  validateRevalidationEvidenceBinding,
  verifyIndependentMerkleProof,
  type ClaimsRevalidationEvidence,
  type ClaimsRevalidationGate,
} from "../src/claimsRevalidation.js";
import {
  CLAIMS_REVALIDATION_ASSET_NAME,
  ClaimsPublicationError,
  InMemoryClaimsReleaseStore,
  runClaimsPublicationSequence,
} from "../src/claimsPublication.js";
import { revalidationGateFromEnv } from "../src/claimsPublishCli.js";
import type { ClaimsProducerHandoffResult } from "../src/claimsProducerHandoff.js";
import { claimsTrustedProducerEvidenceFromHandoff } from "../src/claimsPublication.js";
import { verifiedHandoffForPublicationInput } from "./verifiedHandoffFixture.js";
import { passingRevalidationGate } from "./revalidationTestGate.js";

// ---------------------------------------------------------------------------
// Deterministic identity helpers.
// ---------------------------------------------------------------------------

let counter = 0;
function key(prefix: number): PublicKey {
  counter = (counter + 1) % 251;
  const bytes = new Uint8Array(32);
  bytes[0] = prefix;
  bytes[1] = counter;
  return new PublicKey(bytes);
}

function byteCompare(a: PublicKey, b: PublicKey): number {
  const ab = a.toBytes();
  const bb = b.toBytes();
  for (let i = 0; i < 32; i++) {
    const d = (ab[i] ?? 0) - (bb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const UNCX_PROGRAM = new PublicKey(UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID);
const SPL_TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

// ---------------------------------------------------------------------------
// The world: chain state + a producer-faithful artifact built FROM it.
// ---------------------------------------------------------------------------

interface HolderSpec {
  owner: PublicKey;
  balance: bigint;
}

interface LockSpec {
  globalId: bigint;
  amount: bigint;
  owner: PublicKey;
}

interface WorldSpec {
  holders: HolderSpec[];
  /** Zero-balance enumerated owners (auto-excluded by the producer). */
  zeroBalanceOwners?: PublicKey[];
  /** One governed sink exclusion. */
  sink?: { owner: PublicKey; balance: bigint };
  /** UNCX TokenLock records; custody is auto-resolved (exact-balance match). */
  locks?: LockSpec[];
  /** Chain slot serving as the snapshot anchor. */
  slot?: number;
  commitment?: "confirmed" | "finalized";
}

interface TokenAccountRecord {
  address: string;
  mint: Uint8Array;
  owner: string;
  amount: bigint;
}

interface ChainState {
  slot: number;
  mintSupply: bigint;
  tokenAccounts: TokenAccountRecord[];
  locks: Array<{ address: string; data: Uint8Array }>;
  /** Adversarial overrides (null/undefined = faithful behavior). */
  /** Served context slot for the INITIAL supply read (the anchor). */
  anchorSlotOverride: number | null;
  enumerationSlotOverride: number | null;
  finalSlotOverride: number | null;
  finalSupplyOverride: bigint | null;
  lockSlotOverride: number | null;
  /** Respond to the SPL enumeration with a PLAIN array (standard RPC
   * behavior when withContext is not honored) even though the verifier
   * always requests withContext:true — the verifier must reject this. */
  plainArrayEnumeration: boolean;
  /** Same adversarial shape for the UNCX lock enumeration. */
  plainArrayLocks: boolean;
  /** Serve a malformed (non-integer) enumeration context slot. */
  malformedEnumContext: boolean;
}

interface World {
  chain: ChainState;
  artifactBytes: Uint8Array;
  artifactText: string;
  ledgerBytes: Uint8Array | null;
  rootHex: string;
  snapshotSlot: number;
  pool: PublicKey;
  amm: PublicKey;
  mint: PublicKey;
  supply: bigint;
  fetch: typeof fetch;
  /** Every JSON-RPC request the verifier issued (serialized method + params). */
  rpcLog: Array<{ method: string; params: unknown[] }>;
}

function encodeSplTokenAccount(mint: Uint8Array, owner: PublicKey, amount: bigint): Uint8Array {
  const data = new Uint8Array(165);
  data.set(mint, 0);
  data.set(owner.toBytes(), 32);
  new DataView(data.buffer).setBigUint64(64, amount, true);
  return data;
}

function encodeSplMint(supply: bigint): Uint8Array {
  const data = new Uint8Array(82);
  new DataView(data.buffer).setBigUint64(36, supply, true);
  return data;
}

async function lockAddress(globalId: bigint): Promise<PublicKey> {
  const idBytes = new Uint8Array(8);
  new DataView(idBytes.buffer).setBigUint64(0, globalId, true);
  const [addr] = await PublicKey.findProgramAddress(
    [Buffer.from("uncx_locker", "utf8"), Buffer.from(idBytes)],
    UNCX_PROGRAM,
  );
  return addr;
}

function sortOwnersAsc(entries: Array<{ owner: string }>): void {
  entries.sort((a, b) => byteCompare(new PublicKey(a.owner), new PublicKey(b.owner)));
}

/**
 * Build the full world: mock chain + governed sink ledger + producer-
 * faithful artifact (builder.rs semantics: per-owner aggregation,
 * zero-balance exclusions, governed sink exclusion, custody removal,
 * locked-LP attribution merge, closing identity, SDK-canonical Merkle).
 */
async function buildWorld(spec: WorldSpec): Promise<World> {
  const pool = key(0xa0);
  const amm = key(0xa1);
  const mint = key(0xa2);
  const slot = spec.slot ?? 123_000;
  const commitment = spec.commitment ?? "confirmed";
  const mintBytes = mint.toBytes();

  const accounts: TokenAccountRecord[] = [];
  const addAccount = (owner: PublicKey, amount: bigint): TokenAccountRecord => {
    const addr = key(0xb0);
    const rec: TokenAccountRecord = { address: addr.toBase58(), mint: mintBytes, owner: owner.toBase58(), amount };
    accounts.push(rec);
    return rec;
  };

  for (const h of spec.holders) addAccount(h.owner, h.balance);
  for (const z of spec.zeroBalanceOwners ?? []) addAccount(z, 0n);

  const sinkRecord = spec.sink ? addAccount(spec.sink.owner, spec.sink.balance) : null;

  // Locked LP: the custody owner holds exactly the locked total in ONE
  // account; locks re-attribute to beneficial owners (builder.rs step 6-7).
  const locks = spec.locks ?? [];
  const totalLocked = locks.reduce((a, l) => a + l.amount, 0n);
  const custodyOwner = key(0xc0);
  const custodyRecord = totalLocked > 0n ? addAccount(custodyOwner, totalLocked) : null;

  const lockRecords: Array<{ address: string; data: Uint8Array }> = [];
  for (const l of locks) {
    const addr = await lockAddress(l.globalId);
    const data = new Uint8Array(146);
    data.set([0x49, 0xe4, 0x90, 0xf1, 0x9a, 0x2c, 0x5d, 0xee], 0);
    data[8] = 253;
    data.set(pool.toBytes(), 9);
    data.set(mintBytes, 41);
    const view = new DataView(data.buffer);
    view.setBigUint64(73, l.globalId, true);
    view.setBigUint64(106, l.amount, true);
    data.set(l.owner.toBytes(), 114);
    lockRecords.push({ address: addr.toBase58(), data });
  }

  const supply = accounts.reduce((a, r) => a + r.amount, 0n);

  const chain: ChainState = {
    slot,
    mintSupply: supply,
    tokenAccounts: accounts,
    locks: lockRecords,
    anchorSlotOverride: null,
    enumerationSlotOverride: null,
    finalSlotOverride: null,
    finalSupplyOverride: null,
    lockSlotOverride: null,
    plainArrayEnumeration: false,
    plainArrayLocks: false,
    malformedEnumContext: false,
  };

  // ── Governed sink ledger (exact producer schema) ────────────────────────
  let ledgerBytes: Uint8Array | null = null;
  if (spec.sink && sinkRecord) {
    const doc = {
      schema_version: 1,
      ledger_id: "GY-SINK-D5-TEST",
      pool_address: pool.toBase58(),
      amm_program_id: amm.toBase58(),
      lp_mint: mint.toBase58(),
      entries: [
        {
          owner: spec.sink.owner.toBase58(),
          token_account: sinkRecord.address,
          lp_mint: mint.toBase58(),
          raw_balance: Number(spec.sink.balance),
          rationale: "owner-approved incinerator sink (test)",
          evidence_references: ["gy-evidence-d5-001"],
          approval_identities: ["owner-identity-d5"],
          independent_reviewer: "reviewer-identity-d5",
          approved_at: "2026-11-28T00:00:00Z",
        },
      ],
    };
    ledgerBytes = Buffer.from(JSON.stringify(doc, null, 2) + "\n", "utf8");
  }

  // ── Producer-faithful artifact construction (builder.rs steps 4–8) ─────
  const perOwner = new Map<string, bigint>();
  for (const r of accounts) perOwner.set(r.owner, (perOwner.get(r.owner) ?? 0n) + r.amount);
  const sinkOwners = new Set<string>(spec.sink ? [spec.sink.owner.toBase58()] : []);
  const custodyOwnerStr = custodyOwner.toBase58();

  const exclusions: Array<{ owner: string; lp_balance: bigint; reason: string }> = [];
  for (const [owner, amount] of perOwner) {
    if (amount === 0n) exclusions.push({ owner, lp_balance: 0n, reason: "zero_balance" });
    else if (sinkOwners.has(owner)) exclusions.push({ owner, lp_balance: amount, reason: "explicit_sink" });
  }
  sortOwnersAsc(exclusions);

  const claimable = new Map<string, bigint>();
  for (const [owner, amount] of perOwner) {
    if (amount === 0n || sinkOwners.has(owner) || owner === custodyOwnerStr) continue;
    claimable.set(owner, amount);
  }
  const attributions = new Map<string, bigint>();
  for (const l of locks) attributions.set(l.owner.toBase58(), (attributions.get(l.owner.toBase58()) ?? 0n) + l.amount);
  for (const [owner, amount] of attributions) claimable.set(owner, (claimable.get(owner) ?? 0n) + amount);

  const sortedClaimable = [...claimable.entries()]
    .map(([owner, lp_balance]) => ({ owner, lp_balance }))
    .sort((a, b) => byteCompare(new PublicKey(a.owner), new PublicKey(b.owner)));
  const tree = SnapshotMerkleTree.fromEntries(
    sortedClaimable.map((e) => ({ owner: new PublicKey(e.owner), lpBalance: e.lp_balance })),
  );
  const entries = sortedClaimable.map((e, i) => ({
    owner: e.owner,
    lp_balance: e.lp_balance,
    leaf: Buffer.from(tree.leaf(i) ?? new Uint8Array()).toString("hex"),
    proof: (tree.proof(i) ?? []).map((p) => Buffer.from(p).toString("hex")),
  }));

  const entriesTotal = [...claimable.values()].reduce((a, v) => a + v, 0n);
  const sinkTotal = spec.sink ? spec.sink.balance : 0n;
  const attributionList = [...attributions.entries()]
    .map(([owner, lp_balance]) => ({ owner, lp_balance }))
    .sort((a, b) => byteCompare(new PublicKey(a.owner), new PublicKey(b.owner)));

  const doc: Record<string, unknown> = {
    format_version: 2,
    pool_address: pool.toBase58(),
    amm_program_id: amm.toBase58(),
    lp_mint: mint.toBase58(),
    snapshot_slot: slot,
    lp_total_supply_at_snapshot: supply,
    merkle_root: Buffer.from(tree.root()).toString("hex"),
    leaf_count: entries.length,
    tree_depth: tree.treeDepth(),
    entries,
    reconciliation: {
      entries_total: entriesTotal,
      sink_exclusions_total: sinkTotal,
      enumerated_total: supply,
    },
    exclusions,
    locked: {
      lock_records_seen: locks.length,
      total_locked: totalLocked,
      attributions: attributionList,
      custody:
        totalLocked > 0n && custodyRecord
          ? {
              token_account: custodyRecord.address,
              owner: custodyOwnerStr,
              balance: totalLocked,
              method: "exact_balance_match",
            }
          : null,
    },
    provenance: {
      sink_ledger:
        ledgerBytes && spec.sink
          ? {
              schema_version: 1,
              ledger_id: "GY-SINK-D5-TEST",
              input_sha256: sha256Hex(ledgerBytes),
              entry_count: 1,
              sink_exclusions_total: sinkTotal,
            }
          : null,
      lock_evidence: {
        source: "rpc",
        program_id: UNCX_RAYDIUM_AMM_V4_LOCKER_PROGRAM_ID,
        commitment,
        anchor_slot: slot,
        records_seen: locks.length,
        total_locked: totalLocked,
      },
    },
  };
  const artifactText = JSON.stringify(doc, (_k, v: unknown) => (typeof v === "bigint" ? Number(v) : v), 2) + "\n";
  const artifactBytes = Buffer.from(artifactText, "utf8");

  // Sanity: the artifact MUST pass the D4 structural gate as built.
  verifyClaimsArtifactBytes(artifactBytes);

  // ── Mock second-RPC fetch — ENFORCES the actual Solana JSON-RPC wire
  // contract (R1/R2 review correction): a config whose commitment is not a
  // supported STRING (a nested object, omitted, or an unintended value) is
  // rejected with a JSON-RPC error; getProgramAccounts WITHOUT
  // `withContext: true` receives the standard PLAIN-array response (never a
  // context-wrapped one). The mock therefore cannot mask a request-shape
  // defect: a verifier that constructs the wrong request fails here. ──────
  const rpcLog: Array<{ method: string; params: unknown[] }> = [];
  const rpcError = (id: number, code: number, message: string): Response =>
    new Response(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }), { status: 200 });
  const fetchMock: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { id: number; method: string; params: unknown[] };
    rpcLog.push({ method: body.method, params: body.params });
    const respond = (result: unknown): Response =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), { status: 200 });
    // Wire-contract validation of the CONFIG object (params[1]).
    const cfg = body.params[1] as Record<string, unknown> | undefined;
    if (typeof cfg !== "object" || cfg === null || Array.isArray(cfg)) {
      return rpcError(body.id, -32602, "invalid request config: expected an options object");
    }
    // R1: commitment MUST be the string value ("confirmed" | "finalized").
    // A nested { commitment: … } object, an omission, or any other value is
    // a malformed request — exactly how a standard Solana RPC responds.
    if (typeof cfg["commitment"] !== "string" || (cfg["commitment"] !== "confirmed" && cfg["commitment"] !== "finalized")) {
      return rpcError(body.id, -32602, "invalid commitment config: expected the string \"confirmed\" or \"finalized\"");
    }
    if (cfg["encoding"] !== "base64") {
      return rpcError(body.id, -32602, "invalid encoding config: expected \"base64\"");
    }
    // minContextSlot, when present, must be a non-negative integer.
    if (cfg["minContextSlot"] !== undefined && (typeof cfg["minContextSlot"] !== "number" || !Number.isSafeInteger(cfg["minContextSlot"]) || (cfg["minContextSlot"] as number) < 0)) {
      return rpcError(body.id, -32602, "invalid minContextSlot config: expected a non-negative integer");
    }
    if (body.method === "getAccountInfo") {
      const asked = body.params[0] as string;
      const withMin = cfg["minContextSlot"] as number | undefined;
      const isFinal = withMin !== undefined;
      const slotServed = isFinal ? (chain.finalSlotOverride ?? chain.slot) : (chain.anchorSlotOverride ?? chain.slot);
      if (asked === mint.toBase58()) {
        const amount = isFinal && chain.finalSupplyOverride !== null ? chain.finalSupplyOverride : chain.mintSupply;
        return respond({
          context: { slot: slotServed },
          value: {
            data: [Buffer.from(encodeSplMint(amount)).toString("base64"), "base64"],
            owner: SPL_TOKEN_PROGRAM.toBase58(),
          },
        });
      }
      return respond({ context: { slot: slotServed }, value: null });
    }
    if (body.method === "getProgramAccounts") {
      // R2: a standard Solana RPC returns a PLAIN array unless the request
      // explicitly carries withContext: true — the mock models exactly that.
      if (cfg["withContext"] !== true) {
        return respond([]); // plain array: NO context, NO value wrapper
      }
      const filters = cfg["filters"];
      if (!Array.isArray(filters)) {
        return rpcError(body.id, -32602, "invalid filters config: expected an array");
      }
      const program = body.params[0] as string;
      if (program === SPL_TOKEN_PROGRAM.toBase58()) {
        if (chain.malformedEnumContext) {
          return respond({ context: { slot: "not-a-slot" }, value: [] });
        }
        if (chain.plainArrayEnumeration) {
          // Adversarial RPC: context NOT honored even though requested.
          return respond(chain.tokenAccounts.map((r) => ({
            pubkey: r.address,
            account: {
              data: [
                Buffer.from(encodeSplTokenAccount(r.mint, new PublicKey(r.owner), r.amount)).toString("base64"),
                "base64",
              ],
            },
          })));
        }
        return respond({
          context: { slot: chain.enumerationSlotOverride ?? chain.slot },
          value: chain.tokenAccounts.map((r) => ({
            pubkey: r.address,
            account: {
              data: [
                Buffer.from(encodeSplTokenAccount(r.mint, new PublicKey(r.owner), r.amount)).toString("base64"),
                "base64",
              ],
            },
          })),
        });
      }
      if (program === UNCX_PROGRAM.toBase58()) {
        if (chain.plainArrayLocks) {
          return respond(chain.locks.map((l) => ({
            pubkey: l.address,
            account: { data: [Buffer.from(l.data).toString("base64"), "base64"] },
          })));
        }
        return respond({
          context: { slot: chain.lockSlotOverride ?? chain.slot },
          value: chain.locks.map((l) => ({
            pubkey: l.address,
            account: { data: [Buffer.from(l.data).toString("base64"), "base64"] },
          })),
        });
      }
      return respond({ context: { slot: chain.slot }, value: [] });
    }
    return rpcError(body.id, -32601, "method not found");
  };

  return {
    chain,
    artifactBytes,
    artifactText,
    ledgerBytes,
    rootHex: Buffer.from(tree.root()).toString("hex"),
    snapshotSlot: slot,
    pool,
    amm,
    mint,
    supply,
    fetch: fetchMock,
    rpcLog,
  };
}

const MOCK_RPC_URL = "http://revalidation-secondary.invalid:8899";

function mockTransport(w: World) {
  return {
    fetchImpl: w.fetch,
    maxAttempts: 1,
    baseDelayMs: 1,
    maxDelayMs: 1,
    deadlineMs: 5_000,
    sleep: async () => {},
  };
}

/** Run the REAL verifier against a world (the mock is the second RPC). */
async function revalidate(w: World, extra: { sinkLedgerBytes?: Uint8Array } = {}): Promise<ClaimsRevalidationEvidence> {
  const opts: Parameters<typeof revalidateClaimsArtifact>[0] = {
    rpcUrl: MOCK_RPC_URL,
    artifactBytes: w.artifactBytes,
    transport: mockTransport(w),
  };
  if (extra.sinkLedgerBytes !== undefined) opts.sinkLedgerBytes = extra.sinkLedgerBytes;
  return revalidateClaimsArtifact(opts);
}

async function expectRejection(
  w: World,
  code: string,
  extra: { sinkLedgerBytes?: Uint8Array } = {},
): Promise<ClaimsRevalidationError> {
  try {
    await revalidate(w, extra);
  } catch (err) {
    assert.ok(err instanceof ClaimsRevalidationError, `expected ClaimsRevalidationError, got ${String(err)}`);
    const e = err as ClaimsRevalidationError;
    assert.equal(e.code, code, `expected code ${code}, got ${e.code}: ${e.message}`);
    assert.ok(!e.message.includes("revalidation-secondary.invalid"), "error messages must never carry the endpoint URL");
    if (e.evidence) {
      assert.equal(e.evidence.decision, "fail");
      assert.equal(e.evidence.schema, CLAIMS_REVALIDATION_SCHEMA);
    }
    return e;
  }
  throw new Error(`expected rejection with code ${code}, but verification PASSED`);
}

// ---------------------------------------------------------------------------
// 1. Wire-format parsers (mirrors of the producer's Rust parsing).
// ---------------------------------------------------------------------------

describe("D5 wire parsers", () => {
  test("parseSplTokenAccountData extracts owner + LE u64 amount and rejects foreign mint", () => {
    const mint = key(0xe1);
    const owner = key(0xe2);
    const data = encodeSplTokenAccount(mint.toBytes(), owner, 123_456_789n);
    const parsed = parseSplTokenAccountData(data, mint.toBytes());
    assert.equal(parsed.owner, owner.toBase58());
    assert.equal(parsed.amount, 123_456_789n);
    const foreign = key(0xe3);
    assert.throws(() => parseSplTokenAccountData(data, foreign.toBytes()), ClaimsRevalidationError);
    assert.throws(() => parseSplTokenAccountData(data.slice(0, 164), mint.toBytes()), ClaimsRevalidationError);
  });

  test("parseSplMintSupply reads the supply field at offset 36 and rejects wrong size", () => {
    assert.equal(parseSplMintSupply(encodeSplMint(999n)), 999n);
    assert.throws(() => parseSplMintSupply(new Uint8Array(81)), ClaimsRevalidationError);
  });

  test("parseUncxTokenLock validates size, discriminator, PDA re-derivation and bindings", async () => {
    const amm = key(0xf1);
    const mint = key(0xf2);
    const owner = key(0xf3);
    const addr = await lockAddress(7n);
    const data = new Uint8Array(146);
    data.set([0x49, 0xe4, 0x90, 0xf1, 0x9a, 0x2c, 0x5d, 0xee], 0);
    data[8] = 253;
    data.set(amm.toBytes(), 9);
    data.set(mint.toBytes(), 41);
    new DataView(data.buffer).setBigUint64(73, 7n, true);
    new DataView(data.buffer).setBigUint64(106, 42_000n, true);
    data.set(owner.toBytes(), 114);
    const rec = await parseUncxTokenLock(addr.toBase58(), data, amm.toBytes(), mint.toBytes());
    assert.equal(rec.currentLockedAmount, 42_000n);
    assert.equal(rec.lockOwner, owner.toBase58());
    // Forged address (right data, wrong PDA) must fail.
    await assert.rejects(
      () => parseUncxTokenLock(key(0xf4).toBase58(), data, amm.toBytes(), mint.toBytes()),
      (err: unknown) => err instanceof ClaimsRevalidationError && (err as ClaimsRevalidationError).message.includes("pda re-derivation"),
    );
    // Foreign amm/mint binding must fail.
    await assert.rejects(() => parseUncxTokenLock(addr.toBase58(), data, key(0xf5).toBytes(), mint.toBytes()), ClaimsRevalidationError);
    await assert.rejects(() => parseUncxTokenLock(addr.toBase58(), data, amm.toBytes(), key(0xf6).toBytes()), ClaimsRevalidationError);
    // Bad size / bad discriminator.
    await assert.rejects(() => parseUncxTokenLock(addr.toBase58(), data.slice(0, 145), amm.toBytes(), mint.toBytes()), ClaimsRevalidationError);
    const badDisc = Uint8Array.from(data);
    badDisc[0] = (badDisc[0] ?? 0) ^ 0xff;
    await assert.rejects(() => parseUncxTokenLock(addr.toBase58(), badDisc, amm.toBytes(), mint.toBytes()), ClaimsRevalidationError);
  });
});

// ---------------------------------------------------------------------------
// 2. Independent Merkle reproduction — bit-for-bit cross-check vs the SDK tree.
// ---------------------------------------------------------------------------

describe("D5 independent Merkle reproduction", () => {
  const sizes = [1, 2, 3, 5, 8, 13];
  for (const n of sizes) {
    test(`root/leaves/proofs match the SDK tree bit-for-bit (${n} entries)`, () => {
      const entries = Array.from({ length: n }, (_, i) => ({
        owner: key(0x20 + i),
        lpBalance: BigInt(1_000 + i * 777),
      })).sort((a, b) => byteCompare(a.owner, b.owner));
      const sdk = SnapshotMerkleTree.fromEntries(entries);
      const independent = IndependentClaimsMerkleTree.fromEntries(
        entries.map((e) => ({ owner: e.owner.toBytes(), lpBalance: e.lpBalance })),
      );
      assert.equal(Buffer.from(independent.root()).toString("hex"), Buffer.from(sdk.root()).toString("hex"));
      assert.equal(independent.leafCount(), sdk.leafCount());
      assert.equal(independent.treeDepth(), sdk.treeDepth());
      for (let i = 0; i < n; i++) {
        assert.equal(
          Buffer.from(independent.leaf(i)).toString("hex"),
          Buffer.from(sdk.leaf(i) ?? new Uint8Array()).toString("hex"),
        );
        const mine = independent.proof(i);
        const theirs = sdk.proof(i) ?? [];
        assert.equal(mine.length, theirs.length);
        for (let j = 0; j < mine.length; j++) {
          assert.equal(
            Buffer.from(mine[j] as Uint8Array).toString("hex"),
            Buffer.from(theirs[j] as Uint8Array).toString("hex"),
          );
        }
        assert.ok(verifyIndependentMerkleProof(independent.root(), independent.leaf(i), mine));
        assert.ok(verifyMerkleProof(sdk.root(), sdk.leaf(i) as Uint8Array, theirs));
      }
    });
  }

  test("a tampered root and a tampered proof fail the independent verification", () => {
    const entries = [
      { owner: key(0x31), lpBalance: 5_000n },
      { owner: key(0x32), lpBalance: 4_000n },
      { owner: key(0x33), lpBalance: 3_000n },
    ].sort((a, b) => byteCompare(a.owner, b.owner));
    const independent = IndependentClaimsMerkleTree.fromEntries(
      entries.map((e) => ({ owner: e.owner.toBytes(), lpBalance: e.lpBalance })),
    );
    const wrongRoot = Uint8Array.from(independent.root());
    wrongRoot[0] = (wrongRoot[0] ?? 0) ^ 0x01;
    assert.ok(!verifyIndependentMerkleProof(wrongRoot, independent.leaf(0), independent.proof(0)));
    const wrongProof = independent.proof(1).map((p) => Uint8Array.from(p));
    if (wrongProof.length > 0) {
      wrongProof[0]![0] = (wrongProof[0]![0] ?? 0) ^ 0x01;
      assert.ok(!verifyIndependentMerkleProof(independent.root(), independent.leaf(1), wrongProof));
    }
    // Canonical-order enforcement: unsorted / duplicate / non-positive / empty fail.
    const unsorted = [entries[1]!, entries[0]!, entries[2]!];
    assert.throws(
      () => IndependentClaimsMerkleTree.fromEntries(unsorted.map((e) => ({ owner: e.owner.toBytes(), lpBalance: e.lpBalance }))),
      ClaimsRevalidationError,
    );
    assert.throws(
      () =>
        IndependentClaimsMerkleTree.fromEntries([
          { owner: entries[0]!.owner.toBytes(), lpBalance: 1n },
          { owner: entries[0]!.owner.toBytes(), lpBalance: 2n },
        ]),
      ClaimsRevalidationError,
    );
    assert.throws(
      () => IndependentClaimsMerkleTree.fromEntries([{ owner: entries[0]!.owner.toBytes(), lpBalance: 0n }]),
      ClaimsRevalidationError,
    );
    assert.throws(() => IndependentClaimsMerkleTree.fromEntries([]), ClaimsRevalidationError);
  });
});

// ---------------------------------------------------------------------------
// 3. Positive path — the real verifier PASSES a faithful world.
// ---------------------------------------------------------------------------

describe("D5 positive revalidation", () => {
  test("a faithful chain state reproduces the artifact exactly (no sink, no locks)", async () => {
    const w = await buildWorld({
      holders: [
        { owner: key(0x11), balance: 4_000n },
        { owner: key(0x12), balance: 2_500n },
        { owner: key(0x13), balance: 1_000n },
      ],
    });
    const ev = await revalidate(w);
    assert.equal(ev.decision, "pass");
    assert.equal(ev.schema, CLAIMS_REVALIDATION_SCHEMA);
    assert.equal(ev.artifact_sha256, sha256Hex(w.artifactBytes));
    assert.equal(ev.artifact_byte_length, w.artifactBytes.byteLength);
    assert.equal(ev.pool_address, w.pool.toBase58());
    assert.equal(ev.artifact_snapshot_slot, String(w.snapshotSlot));
    assert.equal(ev.initial_supply.amount, w.supply.toString());
    assert.equal(ev.final_supply.amount, w.supply.toString());
    assert.equal(ev.enumeration.owner_count, 3);
    assert.equal(ev.enumeration.balance_total, w.supply.toString());
    assert.equal(ev.token_locks.records_seen, 0);
    assert.equal(ev.merkle.root, w.rootHex);
    assert.ok(ev.endpoint_kind === "public-rpc" || ev.endpoint_kind === "private-rpc");
    const ids = ev.checks.map((c) => c.id);
    for (const required of [
      "artifact-structure",
      "state-anchor",
      "enumeration-fresh",
      "supply-agreement",
      "supply-reconciliation",
      "lock-evidence",
      "exclusion-ledger",
      "holder-set",
      "reconciliation-closing",
      "merkle-independent",
    ]) {
      assert.ok(ids.includes(required), `missing check ${required}`);
    }
  });

  test("locked LP + custody + governed sink reproduces exactly, with ledger binding", async () => {
    const sinkOwner = key(0x51);
    const lockOwnerA = key(0x52);
    const w = await buildWorld({
      holders: [
        { owner: key(0x41), balance: 6_000n },
        { owner: lockOwnerA, balance: 2_000n },
      ],
      sink: { owner: sinkOwner, balance: 500n },
      locks: [{ globalId: 11n, amount: 900n, owner: lockOwnerA }],
    });
    const ev = await revalidate(w, { sinkLedgerBytes: w.ledgerBytes as Uint8Array });
    assert.equal(ev.decision, "pass");
    assert.equal(ev.token_locks.records_seen, 1);
    assert.equal(ev.token_locks.total_locked, "900");
    assert.equal(ev.sink_ledger?.verified, true);
    assert.equal(ev.sink_ledger?.input_sha256, sha256Hex(w.ledgerBytes as Uint8Array));
    // The lock owner's entry carries unlocked + locked (2_000 + 900).
    const artifact = JSON.parse(w.artifactText) as { entries: Array<{ owner: string; lp_balance: number }> };
    const lockEntry = artifact.entries.find((e) => e.owner === lockOwnerA.toBase58());
    assert.equal(lockEntry?.lp_balance, 2_900);
    // The custody owner has NO entry.
    const custodyStr = w.chain.tokenAccounts.find((a) => a.amount === 900n)!.owner;
    assert.ok(!artifact.entries.some((e) => e.owner === custodyStr));
  });

  test("zero-balance owners are auto-excluded and reconciled", async () => {
    const zeroOwner = key(0x61);
    const w = await buildWorld({
      holders: [{ owner: key(0x62), balance: 3_000n }],
      zeroBalanceOwners: [zeroOwner],
    });
    const ev = await revalidate(w);
    assert.equal(ev.decision, "pass");
    const artifact = JSON.parse(w.artifactText) as { exclusions: Array<{ owner: string; reason: string }> };
    assert.ok(artifact.exclusions.some((e) => e.owner === zeroOwner.toBase58() && e.reason === "zero_balance"));
  });
});

// ---------------------------------------------------------------------------
// 4. Adversarial battery — every material inconsistency fails closed.
// ---------------------------------------------------------------------------

describe("D5 adversarial revalidation (fail-closed)", () => {
  test("incomplete enumeration (holder dropped, supply unchanged) → supply-mismatch", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x71), balance: 5_000n }, { owner: key(0x72), balance: 2_000n }] });
    w.chain.tokenAccounts = w.chain.tokenAccounts.filter((a) => a.amount !== 2_000n);
    await expectRejection(w, "supply-mismatch");
  });

  test("holder vanished from BOTH chain and supply → holder-mismatch", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x73), balance: 5_000n }, { owner: key(0x74), balance: 2_000n }] });
    // Holder B disappears but its balance moves to holder A: the total
    // supply is unchanged, so ONLY a complete holder-set comparison can
    // detect the substitution (supply equality alone cannot).
    w.chain.tokenAccounts = w.chain.tokenAccounts.filter((a) => a.amount !== 2_000n);
    w.chain.tokenAccounts.find((a) => a.amount === 5_000n)!.amount = 7_000n;
    await expectRejection(w, "holder-mismatch");
  });

  test("untracked holder added on chain (supply raised to match) → holder-mismatch", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x75), balance: 5_000n }] });
    const sneaky = key(0x76);
    // A same-total transfer: supply is unchanged, the holder SET is not.
    w.chain.tokenAccounts.find((a) => a.amount === 5_000n)!.amount = 4_223n;
    w.chain.tokenAccounts.push({ address: key(0x77).toBase58(), mint: w.mint.toBytes(), owner: sneaky.toBase58(), amount: 777n });
    await expectRejection(w, "holder-mismatch");
  });

  test("holder/balance lie with a CONSISTENTLY recomputed Merkle root → holder-mismatch", async () => {
    // The strongest attack: the artifact is internally coherent (leaves,
    // root, proofs, reconciliation all recomputed) but mis-describes the
    // chain. Only an independent enumeration can catch this.
    const holderA = key(0x78);
    const holderB = key(0x79);
    const w = await buildWorld({ holders: [{ owner: holderA, balance: 5_000n }, { owner: holderB, balance: 4_000n }] });
    const lieBalance = 5_500n;
    // SUPPLY-NEUTRAL lie: holder A's balance is inflated and holder B's is
    // deflated by the same amount, so total supply still matches the chain —
    // only the complete holder/balance comparison exposes it.
    const lieEntries = [
      { owner: holderA, lpBalance: lieBalance },
      { owner: holderB, lpBalance: 3_500n },
    ].sort((a, b) => byteCompare(a.owner, b.owner));
    const lieTree = SnapshotMerkleTree.fromEntries(lieEntries);
    const doc = JSON.parse(w.artifactText) as {
      entries: Array<{ owner: string; lp_balance: number; leaf: string; proof: string[] }>;
      reconciliation: { entries_total: number };
      lp_total_supply_at_snapshot: number;
      merkle_root: string;
    };
    doc.entries = lieEntries.map((e, i) => ({
      owner: e.owner.toBase58(),
      lp_balance: Number(e.lpBalance),
      leaf: Buffer.from(lieTree.leaf(i) ?? new Uint8Array()).toString("hex"),
      proof: (lieTree.proof(i) ?? []).map((p) => Buffer.from(p).toString("hex")),
    }));
    doc.reconciliation.entries_total = Number(lieBalance) + 3_500;
    doc.lp_total_supply_at_snapshot = Number(lieBalance) + 3_500;
    doc.merkle_root = Buffer.from(lieTree.root()).toString("hex");
    const text = JSON.stringify(doc) + "\n";
    verifyClaimsArtifactBytes(Buffer.from(text, "utf8")); // internally coherent
    w.artifactBytes = Buffer.from(text, "utf8");
    w.artifactText = text;
    await expectRejection(w, "holder-mismatch");
  });

  test("RPC disagreement (final supply re-read differs) → supply-drift", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x7a), balance: 5_000n }] });
    w.chain.finalSupplyOverride = 5_500n;
    await expectRejection(w, "supply-drift");
  });

  test("stale final supply read (served slot older than the anchor) → stale-state", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x7b), balance: 5_000n }] });
    w.chain.finalSlotOverride = w.snapshotSlot - 1;
    await expectRejection(w, "stale-state");
  });

  test("stale enumeration (served slot older than the anchor) → stale-state", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x7c), balance: 5_000n }] });
    w.chain.enumerationSlotOverride = w.snapshotSlot - 1;
    await expectRejection(w, "stale-state");
  });

  test("stale UNCX lock read → stale-state", async () => {
    const lockOwner = key(0x7d);
    const w = await buildWorld({
      holders: [{ owner: lockOwner, balance: 3_000n }],
      locks: [{ globalId: 21n, amount: 500n, owner: lockOwner }],
    });
    w.chain.lockSlotOverride = w.snapshotSlot - 1;
    await expectRejection(w, "stale-state");
  });

  test("chain supply drifted vs the artifact → supply-mismatch", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x7e), balance: 5_000n }] });
    w.chain.mintSupply += 100n;
    w.chain.finalSupplyOverride = w.chain.mintSupply;
    await expectRejection(w, "supply-mismatch");
  });

  test("altered artifact bytes (incoherent JSON) → artifact-structure", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x7f), balance: 5_000n }] });
    const text = w.artifactText.replace("5000", "9999");
    w.artifactBytes = Buffer.from(text, "utf8");
    await expectRejection(w, "artifact-structure");
  });

  test("wrong Merkle root → artifact-structure (the D4 structural gate catches it first)", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x81), balance: 5_000n }, { owner: key(0x82), balance: 1n }] });
    const doc = JSON.parse(w.artifactText) as Record<string, unknown>;
    doc.merkle_root = "ff".repeat(32);
    w.artifactBytes = Buffer.from(JSON.stringify(doc) + "\n", "utf8");
    await expectRejection(w, "artifact-structure");
  });

  test("missing UNCX lock record (chain has fewer locks) → lock-mismatch", async () => {
    const lockOwner = key(0x83);
    const w = await buildWorld({
      holders: [{ owner: lockOwner, balance: 3_000n }],
      locks: [
        { globalId: 31n, amount: 400n, owner: lockOwner },
        { globalId: 32n, amount: 600n, owner: lockOwner },
      ],
    });
    w.chain.locks = w.chain.locks.slice(0, 1);
    await expectRejection(w, "lock-mismatch");
  });

  test("tampered UNCX locked amount → lock-mismatch", async () => {
    const lockOwner = key(0x84);
    const w = await buildWorld({ holders: [{ owner: lockOwner, balance: 3_000n }], locks: [{ globalId: 33n, amount: 500n, owner: lockOwner }] });
    const data = Uint8Array.from(w.chain.locks[0]!.data);
    new DataView(data.buffer).setBigUint64(106, 555n, true);
    w.chain.locks[0]!.data = data;
    await expectRejection(w, "lock-mismatch");
  });

  test("custody balance no longer equals the locked total → custody-mismatch", async () => {
    const lockOwner = key(0x85);
    const w = await buildWorld({ holders: [{ owner: lockOwner, balance: 3_000n }], locks: [{ globalId: 34n, amount: 500n, owner: lockOwner }] });
    const custodyAccount = w.chain.tokenAccounts.find((a) => a.amount === 500n)!;
    custodyAccount.amount = 400n;
    // Rebalance the missing 100 into the holder's account: total supply is
    // unchanged, so ONLY custody reconciliation can catch the drift.
    w.chain.tokenAccounts.find((a) => a.amount === 3_000n)!.amount = 3_100n;
    await expectRejection(w, "custody-mismatch");
  });

  test("sink-ledger digest substitution → sink-ledger-mismatch", async () => {
    const sinkOwner = key(0x86);
    const w = await buildWorld({
      holders: [{ owner: key(0x87), balance: 5_000n }],
      sink: { owner: sinkOwner, balance: 500n },
    });
    const wrongLedger = Buffer.from(
      (w.ledgerBytes as Buffer).toString("utf8").replace("GY-SINK-D5-TEST", "GY-SINK-OTHER"),
      "utf8",
    );
    await expectRejection(w, "sink-ledger-mismatch", { sinkLedgerBytes: wrongLedger });
  });

  test("sink-ledger owner substitution (same layout, different owner) → sink-ledger-mismatch", async () => {
    const sinkOwner = key(0x89);
    const w = await buildWorld({
      holders: [{ owner: key(0x8a), balance: 5_000n }],
      sink: { owner: sinkOwner, balance: 500n },
    });
    const impostor = JSON.parse((w.ledgerBytes as Buffer).toString("utf8")) as { entries: Array<{ owner: string }> };
    impostor.entries[0]!.owner = key(0x8c).toBase58();
    await expectRejection(w, "sink-ledger-mismatch", {
      sinkLedgerBytes: Buffer.from(JSON.stringify(impostor), "utf8"),
    });
  });

  test("explicit sink exclusion whose balance disagrees with the chain → exclusion-mismatch", async () => {
    const sinkOwner = key(0x8d);
    const w = await buildWorld({
      holders: [{ owner: key(0x8e), balance: 5_000n }],
      sink: { owner: sinkOwner, balance: 500n },
    });
    // SUPPLY-NEUTRAL chain drift: the sink's real balance drops by 100 and
    // the difference re-appears on the ordinary holder, so total supply
    // still matches and ONLY the exclusion reconciliation can catch it.
    w.chain.tokenAccounts.find((a) => a.amount === 500n)!.amount = 400n;
    w.chain.tokenAccounts.find((a) => a.amount === 5_000n)!.amount = 5_100n;
    await expectRejection(w, "exclusion-mismatch");
  });

  test("artifact claims a custody account while no LP is locked → artifact-structure", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x90), balance: 5_000n }] });
    const doc = JSON.parse(w.artifactText) as { locked: { custody: unknown } };
    doc.locked.custody = {
      token_account: w.chain.tokenAccounts[0]!.address,
      owner: w.chain.tokenAccounts[0]!.owner,
      balance: 0,
      method: "exact_balance_match",
    };
    w.artifactBytes = Buffer.from(JSON.stringify(doc) + "\n", "utf8");
    await expectRejection(w, "artifact-structure");
  });

  test("missing context slot on enumeration → fail-closed (no fabricated anchor)", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x91), balance: 5_000n }] });
    w.chain.enumerationSlotOverride = -1;
    await expectRejection(w, "state-anchor-missing");
  });
});

// ---------------------------------------------------------------------------
// 4b. RPC wire contract (R1+R2) — the mock ENFORCES the real Solana
// JSON-RPC contract, so a request-shape defect fails the battery instead of
// being masked by a permissive mock.
// ---------------------------------------------------------------------------

describe("D5 RPC wire contract (R1+R2)", () => {
  test("every request carries a STRING commitment; program-account requests carry withContext:true + integer minContextSlot", async () => {
    const sinkOwner = key(0x93);
    const lockOwner = key(0x94);
    const w = await buildWorld({
      holders: [{ owner: lockOwner, balance: 3_000n }],
      sink: { owner: sinkOwner, balance: 500n },
      locks: [{ globalId: 41n, amount: 700n, owner: lockOwner }],
      commitment: "finalized",
    });
    const ev = await revalidate(w, { sinkLedgerBytes: w.ledgerBytes as Uint8Array });
    assert.equal(ev.decision, "pass");
    assert.ok(w.rpcLog.length >= 4, "all four RPC request kinds were issued");
    for (const req of w.rpcLog) {
      const cfg = req.params[1] as Record<string, unknown>;
      // R1: commitment is the string value — an object/omission would have
      // been rejected by the wire-contract mock before any response.
      assert.equal(typeof cfg["commitment"], "string", `${req.method}: commitment must be a string`);
      assert.ok(cfg["commitment"] === "confirmed" || cfg["commitment"] === "finalized", `${req.method}: supported commitment`);
      assert.ok(!((typeof cfg["commitment"] === "object" && cfg["commitment"] !== null)), `${req.method}: commitment must not be an object`);
      if (req.method === "getProgramAccounts") {
        // R2: context MUST be requested explicitly.
        assert.equal(cfg["withContext"], true, `${req.method}: withContext must be true`);
        assert.equal(typeof cfg["minContextSlot"], "number", `${req.method}: minContextSlot must be an integer`);
        assert.ok(Number.isSafeInteger(cfg["minContextSlot"] as number));
      }
    }
    const methods = w.rpcLog.map((r) => r.method);
    assert.ok(methods.filter((m) => m === "getAccountInfo").length === 2, "anchor + final supply reads");
    assert.ok(methods.filter((m) => m === "getProgramAccounts").length === 2, "SPL enumeration + UNCX enumeration");
  });

  test("the mock rejects a nested-object commitment, an omitted commitment, and an unsupported value (wire self-check)", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x95), balance: 1_000n }] });
    const call = async (cfg: unknown): Promise<{ error?: { code: number } }> => {
      const res = await w.fetch("http://revalidation-secondary.invalid", {
        method: "POST",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [w.mint.toBase58(), cfg] }),
      });
      return (await res.json()) as { error?: { code: number } };
    };
    // The EXACT defect R1 corrects: a nested { commitment: … } object.
    const nested = await call({ encoding: "base64", commitment: { commitment: "confirmed" } });
    assert.equal(nested.error?.code, -32602);
    // Omitted commitment.
    const omitted = await call({ encoding: "base64" });
    assert.equal(omitted.error?.code, -32602);
    // Unsupported commitment value.
    const unsupported = await call({ encoding: "base64", commitment: "processed" });
    assert.equal(unsupported.error?.code, -32602);
  });

  test("a plain-array enumeration response (withContext not honored) is rejected fail-closed", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x96), balance: 5_000n }] });
    w.chain.plainArrayEnumeration = true;
    await expectRejection(w, "state-anchor-missing");
  });

  test("a plain-array UNCX lock response (withContext not honored) is rejected fail-closed", async () => {
    const lockOwner = key(0x97);
    const w = await buildWorld({
      holders: [{ owner: lockOwner, balance: 3_000n }],
      locks: [{ globalId: 42n, amount: 500n, owner: lockOwner }],
    });
    w.chain.plainArrayLocks = true;
    await expectRejection(w, "state-anchor-missing");
  });

  test("a malformed (non-integer) enumeration context slot is rejected fail-closed", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x98), balance: 5_000n }] });
    w.chain.malformedEnumContext = true;
    await expectRejection(w, "state-anchor-missing");
  });
});

// ---------------------------------------------------------------------------
// 4c. Independent anchor freshness (R3): the anchor MUST be at least as
// recent as the artifact snapshot slot. Matching balances and supply can
// never substitute for freshness.
// ---------------------------------------------------------------------------

describe("D5 independent anchor freshness (R3)", () => {
  test("anchor EQUAL to the artifact snapshot slot is accepted (all other checks pass)", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x99), balance: 4_000n }] });
    const ev = await revalidate(w);
    assert.equal(ev.decision, "pass");
    assert.equal(ev.anchor_slot, String(w.snapshotSlot));
    assert.equal(ev.artifact_snapshot_slot, String(w.snapshotSlot));
    assert.ok(ev.checks.some((c) => c.id === "anchor-freshness"), "the freshness check is recorded");
  });

  test("anchor GREATER than the artifact snapshot slot is accepted (all other checks pass)", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x9a), balance: 4_000n }] });
    const later = w.snapshotSlot + 500;
    w.chain.anchorSlotOverride = later;
    w.chain.enumerationSlotOverride = later;
    w.chain.finalSlotOverride = later;
    w.chain.lockSlotOverride = later;
    const ev = await revalidate(w);
    assert.equal(ev.decision, "pass");
    assert.equal(ev.anchor_slot, String(later));
    assert.equal(ev.artifact_snapshot_slot, String(w.snapshotSlot));
  });

  test("anchor OLDER than the artifact snapshot slot is REJECTED even though balances and total supply match", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x9b), balance: 4_000n }] });
    // The chain state is otherwise FAITHFUL: every balance and the total
    // supply agree with the artifact. Only the anchor is stale — and that
    // alone must fail closed (R3).
    w.chain.anchorSlotOverride = w.snapshotSlot - 10;
    const err = await expectRejection(w, "anchor-behind-snapshot");
    assert.ok(err.message.includes("OLDER than the artifact snapshot slot"), "explicit machine-readable reason");
    assert.ok(err.evidence !== null);
    assert.equal(err.evidence?.artifact_snapshot_slot, String(w.snapshotSlot));
  });

  test("a malformed artifact snapshot_slot (zero) is rejected by the structural gate", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x9c), balance: 4_000n }] });
    const doc = JSON.parse(w.artifactText) as Record<string, unknown>;
    doc["snapshot_slot"] = 0;
    w.artifactBytes = Buffer.from(JSON.stringify(doc) + "\n", "utf8");
    await expectRejection(w, "artifact-structure");
  });

  test("a malformed artifact snapshot_slot (non-integer) is rejected by the structural gate", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0x9d), balance: 4_000n }] });
    const doc = JSON.parse(w.artifactText) as Record<string, unknown>;
    doc["snapshot_slot"] = 1.5;
    w.artifactBytes = Buffer.from(JSON.stringify(doc) + "\n", "utf8");
    await expectRejection(w, "artifact-structure");
  });
});

// ---------------------------------------------------------------------------
// 4d. Governed sink-ledger REQUIRED at the mandatory gate (R4): a
// sink-bearing artifact can never pass on provenance metadata alone.
// ---------------------------------------------------------------------------

describe("D5 governed sink-ledger required at the gate (R4)", () => {
  function sinkWorld(): ReturnType<typeof buildWorld> {
    return buildWorld({
      holders: [{ owner: key(0xb1), balance: 5_000n }],
      sink: { owner: key(0xb2), balance: 500n },
    });
  }

  test("sink-bearing artifact WITHOUT ledger bytes → fail closed (sink-ledger-required)", async () => {
    const w = await sinkWorld();
    await expectRejection(w, "sink-ledger-required");
  });

  test("ledger with a mismatched pool binding → sink-ledger-mismatch", async () => {
    const w = await sinkWorld();
    const doc = JSON.parse((w.ledgerBytes as Buffer).toString("utf8")) as { pool_address: string };
    doc.pool_address = key(0xb3).toBase58();
    await expectRejection(w, "sink-ledger-mismatch", {
      sinkLedgerBytes: Buffer.from(JSON.stringify(doc, null, 2) + "\n", "utf8"),
    });
  });

  test("ledger with a mismatched AMM program binding → sink-ledger-mismatch", async () => {
    const w = await sinkWorld();
    const doc = JSON.parse((w.ledgerBytes as Buffer).toString("utf8")) as { amm_program_id: string };
    doc.amm_program_id = key(0xb4).toBase58();
    await expectRejection(w, "sink-ledger-mismatch", {
      sinkLedgerBytes: Buffer.from(JSON.stringify(doc, null, 2) + "\n", "utf8"),
    });
  });

  test("ledger entry whose token_account does not carry the declared balance → sink-ledger-mismatch", async () => {
    const w = await sinkWorld();
    const doc = JSON.parse((w.ledgerBytes as Buffer).toString("utf8")) as { entries: Array<{ token_account: string }> };
    doc.entries[0]!.token_account = key(0xb5).toBase58();
    await expectRejection(w, "sink-ledger-mismatch", {
      sinkLedgerBytes: Buffer.from(JSON.stringify(doc, null, 2) + "\n", "utf8"),
    });
  });

  test("ledger entry with EMPTY independent reviewer evidence → sink-ledger-mismatch", async () => {
    const w = await sinkWorld();
    const doc = JSON.parse((w.ledgerBytes as Buffer).toString("utf8")) as { entries: Array<{ independent_reviewer: string }> };
    doc.entries[0]!.independent_reviewer = "";
    await expectRejection(w, "sink-ledger-mismatch", {
      sinkLedgerBytes: Buffer.from(JSON.stringify(doc, null, 2) + "\n", "utf8"),
    });
  });

  test("ledger entry with EMPTY approval identities → sink-ledger-mismatch", async () => {
    const w = await sinkWorld();
    const doc = JSON.parse((w.ledgerBytes as Buffer).toString("utf8")) as { entries: Array<{ approval_identities: string[] }> };
    doc.entries[0]!.approval_identities = [];
    await expectRejection(w, "sink-ledger-mismatch", {
      sinkLedgerBytes: Buffer.from(JSON.stringify(doc, null, 2) + "\n", "utf8"),
    });
  });

  test("a no-sink artifact WITHOUT ledger bytes follows the explicit valid no-sink path", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0xb6), balance: 4_000n }] });
    const ev = await revalidate(w);
    assert.equal(ev.decision, "pass");
    assert.equal(ev.sink_ledger, null);
  });
});

// ---------------------------------------------------------------------------
// 5. Publication-sequence integration (cross-layer).
// ---------------------------------------------------------------------------

describe("D5 publication integration", () => {
  const SOURCE_COMMIT = "a".repeat(40);

  function publicationInput(f: World, revalidation: ClaimsRevalidationGate): {
    store: InMemoryClaimsReleaseStore;
    input: Parameters<typeof runClaimsPublicationSequence>[0]["input"];
  } {
    const bytes = Buffer.from(f.artifactBytes);
    return {
      store: new InMemoryClaimsReleaseStore(),
      input: {
        artifactBytes: bytes,
        sourceCommit: SOURCE_COMMIT,
        producer: { identity: "grave-snapshotter-cli", version: "d5-test" },
        publishedAtUnixMs: 1_800_000_000_000,
        trustedProducer: null as unknown as ReturnType<typeof claimsTrustedProducerEvidenceFromHandoff>,
        verifiedHandoff: null as unknown as ClaimsProducerHandoffResult,
        revalidation,
      },
    };
  }

  test("the REAL verifier gate publishes a faithful artifact and persists the evidence asset", async () => {
    const w = await buildWorld({
      holders: [{ owner: key(0xa1), balance: 4_000n }, { owner: key(0xa2), balance: 2_000n }],
    });
    const bytes = Buffer.from(w.artifactBytes);
    const handoff: ClaimsProducerHandoffResult = await verifiedHandoffForPublicationInput(bytes, SOURCE_COMMIT);
    const { store, input } = publicationInput(w, claimsRevalidationGate({ rpcUrl: MOCK_RPC_URL, transport: mockTransport(w) }));
    input.trustedProducer = claimsTrustedProducerEvidenceFromHandoff(handoff);
    input.verifiedHandoff = handoff;
    const result = await runClaimsPublicationSequence({ store, input });
    assert.ok(result.executed.includes("revalidate-independent"));
    assert.equal(result.revalidation.decision, "pass");
    assert.equal(result.revalidation.artifact_sha256, sha256Hex(w.artifactBytes));
    const evidence = await store.fetchAssetByTag(result.activatedTag as string, CLAIMS_REVALIDATION_ASSET_NAME);
    const parsed = JSON.parse(Buffer.from(evidence).toString("utf8")) as {
      schema: string;
      decision: string;
      artifact_sha256: string;
    };
    assert.equal(parsed.schema, CLAIMS_REVALIDATION_SCHEMA);
    assert.equal(parsed.decision, "pass");
    assert.equal(parsed.artifact_sha256, sha256Hex(w.artifactBytes));
    // The evidence digest equals the pointer's immutable artifact digest.
    const refSha = (await store.stableRefSha())!;
    const pointer = JSON.parse((await store.fetchTagObject(refSha)).message) as { artifact: { sha256: string } };
    assert.equal(parsed.artifact_sha256, pointer.artifact.sha256);
  });

  test("a rejecting verifier (chain drift) blocks publication with ZERO side effects", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0xa3), balance: 4_000n }] });
    const bytes = Buffer.from(w.artifactBytes);
    const handoff: ClaimsProducerHandoffResult = await verifiedHandoffForPublicationInput(bytes, SOURCE_COMMIT);
    const drifted = await buildWorld({ holders: [{ owner: key(0xa3), balance: 4_000n }] });
    drifted.chain.finalSupplyOverride = 4_100n; // drift → the verifier rejects
    const { store, input } = publicationInput(
      w,
      claimsRevalidationGate({ rpcUrl: MOCK_RPC_URL, transport: mockTransport(drifted) }),
    );
    input.trustedProducer = claimsTrustedProducerEvidenceFromHandoff(handoff);
    input.verifiedHandoff = handoff;
    await assert.rejects(
      () => runClaimsPublicationSequence({ store, input }),
      (err: unknown) => err instanceof Error,
    );
    assert.deepEqual(await store.listTags(), [], "no draft/release identity may be created when revalidation fails");
    assert.equal(await store.stableRefSha(), null, "the stable pointer stays untouched");
  });

  test("a gate that PASSED A DIFFERENT ARTIFACT cannot publish these bytes (evidence binding)", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0xa4), balance: 4_000n }] });
    const other = await buildWorld({ holders: [{ owner: key(0xa5), balance: 8_888n }] });
    // The gate's evidence is FIXED to `other`'s bytes — it can never honestly
    // describe `w`'s artifact.
    const otherEvidence = await revalidate(other);
    const lyingGate: ClaimsRevalidationGate = { verify: async () => otherEvidence };
    const bytes = Buffer.from(w.artifactBytes);
    const handoff: ClaimsProducerHandoffResult = await verifiedHandoffForPublicationInput(bytes, SOURCE_COMMIT);
    const { store, input } = publicationInput(w, lyingGate);
    input.trustedProducer = claimsTrustedProducerEvidenceFromHandoff(handoff);
    input.verifiedHandoff = handoff;
    await assert.rejects(() => runClaimsPublicationSequence({ store, input }), (err: unknown) => {
      assert.ok(err instanceof Error && err.message.includes("evidence is not bound to this artifact"));
      return true;
    });
    assert.deepEqual(await store.listTags(), [], "zero side effects");
    assert.equal(await store.stableRefSha(), null);
  });

  test("validateRevalidationEvidenceBinding refuses field substitutions", async () => {
    const w = await buildWorld({ holders: [{ owner: key(0xa6), balance: 4_000n }] });
    const ev = await revalidate(w);
    const expected = {
      artifactSha256: sha256Hex(w.artifactBytes),
      artifactByteLength: w.artifactBytes.byteLength,
      pool: w.pool.toBase58(),
      snapshotSlot: w.snapshotSlot,
      merkleRoot: w.rootHex,
      leafCount: 1,
    };
    validateRevalidationEvidenceBinding(ev, expected);
    const mutations: Array<(e: ClaimsRevalidationEvidence) => void> = [
      (e) => {
        e.artifact_sha256 = "0".repeat(64);
      },
      (e) => {
        e.pool_address = key(0xa7).toBase58();
      },
      (e) => {
        e.merkle.root = "ff".repeat(32);
      },
      (e) => {
        e.merkle.leaf_count = 2;
      },
      (e) => {
        e.decision = "fail";
      },
      (e) => {
        e.artifact_snapshot_slot = "999";
      },
      (e) => {
        e.artifact_byte_length += 1;
      },
      (e) => {
        e.endpoint_kind = "";
      },
      (e) => {
        e.checks = [];
      },
    ];
    for (const mutate of mutations) {
      const copy = JSON.parse(JSON.stringify(ev)) as ClaimsRevalidationEvidence;
      mutate(copy);
      assert.throws(() => validateRevalidationEvidenceBinding(copy, expected), ClaimsRevalidationError);
    }
  });
});

// ---------------------------------------------------------------------------
// 5b. Production publication wiring (R4) — the REAL claimsPublishCli gate
// constructor (`revalidationGateFromEnv`), exercised end-to-end: the
// governed ledger flows from the verified handoff into the mandatory gate,
// with NO CLI flag and NO environment variable for the ledger.
// ---------------------------------------------------------------------------

describe("D5 production publication wiring (R4)", () => {
  const SOURCE_COMMIT = "b".repeat(40);
  const ENV_KEY = "GY_REVALIDATION_RPC_URL";
  // D5 Track B: the production wiring REQUIRES the producer endpoint (a
  // missing SNAPSHOTTER_RPC_URL must never silently disable the
  // endpoint-independence guard), so these tests provision a producer URL
  // on a clearly distinct host from the revalidation mock.
  const PRODUCER_ENV_KEY = "SNAPSHOTTER_RPC_URL";
  const MOCK_PRODUCER_RPC_URL = "http://producer-primary.invalid:8899";
  let savedEnv: string | undefined;
  let savedProducerEnv: string | undefined;

  // (Local copy of the publication-input builder from the integration
  // describe above, bound to THIS describe's source commit.)
  function publicationInput(f: World, revalidation: ClaimsRevalidationGate): {
    store: InMemoryClaimsReleaseStore;
    input: Parameters<typeof runClaimsPublicationSequence>[0]["input"];
  } {
    const bytes = Buffer.from(f.artifactBytes);
    return {
      store: new InMemoryClaimsReleaseStore(),
      input: {
        artifactBytes: bytes,
        sourceCommit: SOURCE_COMMIT,
        producer: { identity: "grave-snapshotter-cli", version: "d5-test" },
        publishedAtUnixMs: 1_800_000_000_000,
        trustedProducer: null as unknown as ReturnType<typeof claimsTrustedProducerEvidenceFromHandoff>,
        verifiedHandoff: null as unknown as ClaimsProducerHandoffResult,
        revalidation,
      },
    };
  }

  function useRpcEnv(value: string | undefined): void {
    if (value === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = value;
    if (value === undefined) delete process.env[PRODUCER_ENV_KEY];
    else process.env[PRODUCER_ENV_KEY] = MOCK_PRODUCER_RPC_URL;
  }

  test("the CLI gate built from the handoff supplies the governed ledger and publishes a sink-bearing artifact", async () => {
    const sinkOwner = key(0xc1);
    const lockOwner = key(0xc2);
    const w = await buildWorld({
      holders: [{ owner: lockOwner, balance: 6_000n }],
      sink: { owner: sinkOwner, balance: 500n },
      locks: [{ globalId: 51n, amount: 900n, owner: lockOwner }],
    });
    savedEnv = process.env[ENV_KEY];
    savedProducerEnv = process.env[PRODUCER_ENV_KEY];
    useRpcEnv(MOCK_RPC_URL);
    try {
      // The REAL handoff pipeline (Actions mock) mints a verifier-issued
      // handoff carrying the exact governed ledger bytes for THIS run.
      const handoff = await verifiedHandoffForPublicationInput(w.artifactBytes, SOURCE_COMMIT, {
        sinkLedgerBytes: w.ledgerBytes as Uint8Array,
      });
      assert.ok(handoff.sinkLedgerBytes instanceof Uint8Array, "the handoff carries the governed ledger");
      assert.equal(handoff.sinkLedgerSha256Hex, sha256Hex(w.ledgerBytes as Uint8Array));
      // Route the gate's RPC calls to the mock second RPC (the dispatcher is
      // the process-global fetch the production transport binds by default).
      const previous = offlineGithubFetch.current;
      offlineGithubFetch.current = w.fetch;
      try {
        // The EXACT production gate constructor from claimsPublishCli.ts.
        const gate = revalidationGateFromEnv(handoff);
        const { store, input } = publicationInput(w, gate);
        input.trustedProducer = claimsTrustedProducerEvidenceFromHandoff(handoff);
        input.verifiedHandoff = handoff;
        const result = await runClaimsPublicationSequence({ store, input });
        assert.equal(result.revalidation.decision, "pass");
        assert.equal(result.revalidation.sink_ledger?.verified, true);
        assert.equal(result.revalidation.sink_ledger?.input_sha256, sha256Hex(w.ledgerBytes as Uint8Array));
      } finally {
        offlineGithubFetch.current = previous;
      }
    } finally {
      useRpcEnv(savedEnv);
      if (savedProducerEnv === undefined) delete process.env[PRODUCER_ENV_KEY];
      else process.env[PRODUCER_ENV_KEY] = savedProducerEnv;
    }
  });

  test("a handoff WITHOUT ledger bytes can never publish a sink-bearing artifact (zero side effects)", async () => {
    const sinkOwner = key(0xc3);
    const w = await buildWorld({
      holders: [{ owner: key(0xc4), balance: 6_000n }],
      sink: { owner: sinkOwner, balance: 500n },
    });
    savedEnv = process.env[ENV_KEY];
    savedProducerEnv = process.env[PRODUCER_ENV_KEY];
    useRpcEnv(MOCK_RPC_URL);
    try {
      // A handoff minted for a NO-SINK artifact carries no ledger bytes —
      // point the publication input at a sink-bearing artifact instead: the
      // production gate MUST fail closed (sink-ledger-required) and the
      // publication must have ZERO side effects.
      const handoff = await verifiedHandoffForPublicationInput(
        (await buildWorld({ holders: [{ owner: key(0xc5), balance: 1_000n }] })).artifactBytes,
        SOURCE_COMMIT,
      );
      assert.equal(handoff.sinkLedgerBytes, null);
      const previous = offlineGithubFetch.current;
      offlineGithubFetch.current = w.fetch;
      try {
        const gate = revalidationGateFromEnv(handoff);
        const { store, input } = publicationInput(w, gate);
        input.trustedProducer = claimsTrustedProducerEvidenceFromHandoff(handoff);
        input.verifiedHandoff = handoff;
        await assert.rejects(() => runClaimsPublicationSequence({ store, input }), (err: unknown) => {
          assert.ok(err instanceof Error && err.message.includes("sink-ledger-required"), err instanceof Error ? err.message : String(err));
          return true;
        });
        assert.deepEqual(await store.listTags(), [], "ZERO side effects");
        assert.equal(await store.stableRefSha(), null, "the stable pointer stays untouched");
      } finally {
        offlineGithubFetch.current = previous;
      }
    } finally {
      useRpcEnv(savedEnv);
      if (savedProducerEnv === undefined) delete process.env[PRODUCER_ENV_KEY];
      else process.env[PRODUCER_ENV_KEY] = savedProducerEnv;
    }
  });

  test("a missing GY_REVALIDATION_RPC_URL fails closed BEFORE any gate is built", () => {
    savedEnv = process.env[ENV_KEY];
    savedProducerEnv = process.env[PRODUCER_ENV_KEY];
    useRpcEnv(undefined);
    try {
      assert.throws(
        () =>
          revalidationGateFromEnv({
            sinkLedgerBytes: null,
            sinkLedgerSha256Hex: null,
          } as unknown as Parameters<typeof revalidationGateFromEnv>[0]),
        ClaimsPublicationError,
      );
    } finally {
      useRpcEnv(savedEnv);
      if (savedProducerEnv === undefined) delete process.env[PRODUCER_ENV_KEY];
      else process.env[PRODUCER_ENV_KEY] = savedProducerEnv;
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Workflow wiring — the publication gate is forwarded and non-optional.
// ---------------------------------------------------------------------------

describe("D5 workflow wiring", () => {
  test("publish-claims-artifact.yml forwards GY_REVALIDATION_RPC_URL into the publish step", () => {
    const yml = readFileSync(new URL("../.github/workflows/publish-claims-artifact.yml", import.meta.url), "utf8");
    const publishIdx = yml.indexOf("Publish (draft-first");
    assert.ok(publishIdx > 0);
    const publishBlock = yml.slice(publishIdx, yml.indexOf("- name: Report", publishIdx));
    assert.ok(publishBlock.includes("GY_REVALIDATION_RPC_URL: ${{ secrets.GY_REVALIDATION_RPC_URL }}"));
    // No dispatch input may be interpolated into a `run:` script — inputs
    // cross into the shell ONLY as `env:` values (the sanctioned channel).
    const runScript = publishBlock.slice(publishBlock.indexOf("run: |"));
    assert.ok(!runScript.includes("${{"));
  });
});

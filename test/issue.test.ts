// SPDX-License-Identifier: Apache-2.0
//
// P2.2 regression tests for `issueEvidenceBundle` — proves issuance reads
// canonical `(slot, hash)` pairs directly from `SlotHashes` via
// `fetchRecentSlotHash` (never `getSlot("finalized") - 4` arithmetic).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { SYSVAR_SLOT_HASHES_PUBKEY, type Connection } from "@solana/web3.js";
import { SYSVAR_PROGRAM_ID } from "@graveyield/sdk";
import { DEVNET_SCANNER_PROGRAM_ID, DEVNET_VAULT_PROGRAM_ID } from "../src/config.js";
import type { EvidenceIssuanceInput } from "../src/index.js";
import { issueEvidenceBundle } from "../src/issue.js";
import { generateDisposableOracleSigner } from "../src/sign.js";
import { synth, WSOL_MINT } from "./fixtures.js";

function encodeSlotHashes(entries: Array<{ slot: number; hash: Uint8Array }>): Uint8Array {
  const buf = new Uint8Array(8 + entries.length * 40);
  const view = new DataView(buf.buffer);
  view.setBigUint64(0, BigInt(entries.length), true);
  let off = 8;
  for (const e of entries) {
    view.setBigUint64(off, BigInt(e.slot), true);
    off += 8;
    buf.set(e.hash, off);
    off += 32;
  }
  return buf;
}

function baseInput(overrides: Partial<EvidenceIssuanceInput> = {}): EvidenceIssuanceInput {
  return {
    destinationCluster: "devnet",
    scannerProgramId: DEVNET_SCANNER_PROGRAM_ID,
    vaultProgramId: DEVNET_VAULT_PROGRAM_ID,
    poolIdentity: {
      ammProgramId: synth(0x99).toBase58(),
      poolAddress: synth(0xa1).toBase58(),
      baseMint: synth(0xa2).toBase58(),
      quoteMint: WSOL_MINT.toBase58(),
      lpMint: synth(0xa3).toBase58(),
      coinVault: synth(0xa4).toBase58(),
      pcVault: synth(0xa5).toBase58(),
    },
    ammProgramId: synth(0x99),
    poolAddress: synth(0xa1),
    lastSwapUnixTs: 1_700_000_000,
    lastSwapSlot: 999,
    lastSwapSignature: "5".repeat(88),
    derivationCluster: "mainnet-beta",
    ...overrides,
  };
}

describe("issueEvidenceBundle (P2.2 SlotHashes issuance)", () => {
  test("without issuedSlot, selects newest entry via fetchRecentSlotHash and never calls getSlot", async () => {
    const oracle = await generateDisposableOracleSigner();
    const newestHash = new Uint8Array(32).fill(0xaa);
    const olderHash = new Uint8Array(32).fill(0xbb);
    const sysvarBytes = encodeSlotHashes([
      { slot: 12_345, hash: newestHash },
      { slot: 12_340, hash: olderHash },
    ]);
    let getSlotCalls = 0;
    const conn = {
      getSlot: async () => {
        getSlotCalls++;
        throw new Error("getSlot must not be called when issuedSlot is omitted");
      },
      getAccountInfo: async (pubkey: { equals(other: unknown): boolean }) => {
        if (pubkey.equals(SYSVAR_SLOT_HASHES_PUBKEY)) {
          return { owner: SYSVAR_PROGRAM_ID, data: Buffer.from(sysvarBytes) };
        }
        return null;
      },
    } as unknown as Connection;

    const bundle = await issueEvidenceBundle(conn, oracle, baseInput());
    assert.equal(getSlotCalls, 0);
    assert.equal(bundle.issuance.issuedSlot, 12_345);
    assert.equal(bundle.issuance.slotHashHex, Buffer.from(newestHash).toString("hex"));
  });

  test("with explicit issuedSlot, resolves that exact slot via fetchSlotHash", async () => {
    const oracle = await generateDisposableOracleSigner();
    const newestHash = new Uint8Array(32).fill(0x11);
    const targetHash = new Uint8Array(32).fill(0x22);
    const sysvarBytes = encodeSlotHashes([
      { slot: 20_005, hash: newestHash },
      { slot: 20_000, hash: targetHash },
    ]);
    const conn = {
      getAccountInfo: async (pubkey: { equals(other: unknown): boolean }) => {
        if (pubkey.equals(SYSVAR_SLOT_HASHES_PUBKEY)) {
          return { owner: SYSVAR_PROGRAM_ID, data: Buffer.from(sysvarBytes) };
        }
        return null;
      },
    } as unknown as Connection;

    const bundle = await issueEvidenceBundle(conn, oracle, baseInput({ issuedSlot: 20_000 }));
    assert.equal(bundle.issuance.issuedSlot, 20_000);
    assert.equal(bundle.issuance.slotHashHex, Buffer.from(targetHash).toString("hex"));
  });

  test("without issuedSlot, fails closed mentioning SlotHashes and 6029 when sysvar is unavailable", async () => {
    const oracle = await generateDisposableOracleSigner();
    const conn = {
      getAccountInfo: async () => null,
    } as unknown as Connection;

    await assert.rejects(
      () => issueEvidenceBundle(conn, oracle, baseInput()),
      /SlotHashes.*6029/,
    );
  });
});

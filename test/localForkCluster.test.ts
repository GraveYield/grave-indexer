// SPDX-License-Identifier: Apache-2.0
//
// Track 3B unit tests — M1 §7.8 `local-mainnet-fork` destination cluster
// support in `grave-indexer` (keeps `derivationCluster` strictly mainnet-beta|devnet).

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Keypair, PublicKey } from "@solana/web3.js";
import { scannerProtocolConfigPda } from "@graveyield/sdk";

import { loadPipelineConfig, DEVNET_SCANNER_PROGRAM_ID } from "../src/config.js";
import {
  buildEvidenceBundle,
  buildEvidenceMessage,
  MalformedEvidenceError,
  parseEvidenceBundle,
} from "../src/evidence.js";
import { endpointKindFor } from "../src/provenance.js";
import { generateDisposableOracleSigner, signAttestationMessage } from "../src/sign.js";

describe("M1 §7.8 local-mainnet-fork destination cluster support", () => {
  it("classifies loopback RPC URLs as local-fork-rpc without retaining URLs", () => {
    assert.equal(endpointKindFor("http://127.0.0.1:8899"), "local-fork-rpc");
    assert.equal(endpointKindFor("http://localhost:8899"), "local-fork-rpc");
    assert.equal(endpointKindFor("http://[::1]:8899"), "local-fork-rpc");
    assert.equal(endpointKindFor("https://api.mainnet-beta.solana.com"), "public-rpc");
    assert.equal(endpointKindFor("https://my-private-rpc.example.com/?key=abc"), "private-rpc");
  });

  it("builds and parses an EvidenceBundle targeting local-mainnet-fork from mainnet-beta derivation", async () => {
    const amm = new PublicKey("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
    const pool = (await Keypair.generate()).publicKey;
    const baseMint = (await Keypair.generate()).publicKey;
    const quoteMint = new PublicKey("So11111111111111111111111111111111111111112");
    const lpMint = (await Keypair.generate()).publicKey;
    const coinVault = (await Keypair.generate()).publicKey;
    const pcVault = (await Keypair.generate()).publicKey;

    const oracle = await generateDisposableOracleSigner();
    const slotHash = new Uint8Array(32).fill(0xab);
    const issuedSlot = 123456;
    const lastSwapUnixTs = 1_700_000_000;

    const msg = buildEvidenceMessage({
      ammProgramId: amm,
      poolAddress: pool,
      lastSwapUnixTs,
      issuedSlot,
      slotHash,
    });
    const signature = signAttestationMessage(oracle, msg);

    const bundle = buildEvidenceBundle({
      destination: {
        cluster: "local-mainnet-fork",
        scannerProgramId: DEVNET_SCANNER_PROGRAM_ID,
        protocolConfigPda: scannerProtocolConfigPda(DEVNET_SCANNER_PROGRAM_ID),
      },
      poolIdentity: {
        ammProgramId: amm.toBase58(),
        poolAddress: pool.toBase58(),
        baseMint: baseMint.toBase58(),
        quoteMint: quoteMint.toBase58(),
        lpMint: lpMint.toBase58(),
        coinVault: coinVault.toBase58(),
        pcVault: pcVault.toBase58(),
      },
      activity: {
        lastSwapUnixTs,
        lastSwapSlot: 250_000_000,
        lastSwapSignature: "5".repeat(88),
        derivationCluster: "mainnet-beta",
      },
      issuance: {
        issuedSlot,
        slotHash,
        issuedAtUnixMs: Date.now(),
      },
      signature,
      oraclePublicKey: oracle.publicKey,
    });

    const parsed = parseEvidenceBundle(JSON.parse(JSON.stringify(bundle)));
    assert.equal(parsed.destination.cluster, "local-mainnet-fork");
    assert.equal(parsed.activity.derivationCluster, "mainnet-beta");

    // derivationCluster must never be local-mainnet-fork
    const bad = JSON.parse(JSON.stringify(bundle));
    bad.activity.derivationCluster = "local-mainnet-fork";
    assert.throws(() => parseEvidenceBundle(bad), MalformedEvidenceError);
  });

  it("loadPipelineConfig enforces loopback verification RPC when DESTINATION_CLUSTER=local-mainnet-fork", () => {
    const prevDest = process.env.DESTINATION_CLUSTER;
    const prevVer = process.env.VERIFICATION_RPC_URL;
    const prevDev = process.env.DEVNET_RPC_URL;
    try {
      process.env.DESTINATION_CLUSTER = "local-mainnet-fork";
      delete process.env.VERIFICATION_RPC_URL;
      delete process.env.DEVNET_RPC_URL;
      const cfg = loadPipelineConfig();
      assert.equal(cfg.destinationCluster, "local-mainnet-fork");
      assert.equal(cfg.verificationRpcUrl, "http://127.0.0.1:8899");

      process.env.VERIFICATION_RPC_URL = "https://api.mainnet-beta.solana.com";
      assert.throws(() => loadPipelineConfig(), /refuses non-loopback verification RPC URL/);
    } finally {
      if (prevDest === undefined) delete process.env.DESTINATION_CLUSTER;
      else process.env.DESTINATION_CLUSTER = prevDest;
      if (prevVer === undefined) delete process.env.VERIFICATION_RPC_URL;
      else process.env.VERIFICATION_RPC_URL = prevVer;
      if (prevDev === undefined) delete process.env.DEVNET_RPC_URL;
      else process.env.DEVNET_RPC_URL = prevDev;
    }
  });
});

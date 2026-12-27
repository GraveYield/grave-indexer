// SPDX-License-Identifier: Apache-2.0
//
// Track 3B unit tests — M1 §7.8 `local-mainnet-fork` destination cluster
// support in `grave-indexer` (keeps `derivationCluster` strictly mainnet-beta|devnet).

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Keypair, PublicKey, SYSVAR_SLOT_HASHES_PUBKEY, type Connection } from "@solana/web3.js";
import { AccountDisc, scannerProtocolConfigPda, vaultProtocolConfigPda } from "@graveyield/sdk";

import {
  loadPipelineConfig,
  DEVNET_SCANNER_PROGRAM_ID,
  DEVNET_VAULT_PROGRAM_ID,
  TESTNET_SCANNER_PROGRAM_ID,
  TESTNET_VAULT_PROGRAM_ID,
  TESTNET_RPC_URL,
} from "../src/config.js";
import {
  buildEvidenceBundle,
  buildEvidenceMessage,
  MalformedEvidenceError,
  parseEvidenceBundle,
} from "../src/evidence.js";
import { runEvidencePathVerification } from "../src/evidencePath.js";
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

  it("runEvidencePathVerification supports local-mainnet-fork while keeping derivationCluster mainnet-beta", async () => {
    const oracle = await generateDisposableOracleSigner();
    const governance = (await Keypair.generate()).publicKey;
    const scannerConfigPda = scannerProtocolConfigPda(DEVNET_SCANNER_PROGRAM_ID);
    const vaultConfigPda = vaultProtocolConfigPda(DEVNET_VAULT_PROGRAM_ID);

    const scannerCfg = Buffer.alloc(252);
    Buffer.from(AccountDisc.ProtocolConfig).copy(scannerCfg, 0);
    Buffer.from(governance.toBytes()).copy(scannerCfg, 8);
    Buffer.from(governance.toBytes()).copy(scannerCfg, 40);
    scannerCfg.writeBigUInt64LE(7_776_000n, 80);
    scannerCfg.writeUInt16LE(9_900, 88);
    scannerCfg.writeBigUInt64LE(500_000_000n, 90);
    scannerCfg.writeBigUInt64LE(1_209_600n, 98);
    scannerCfg.writeBigUInt64LE(1_000n, 106);
    scannerCfg.writeBigInt64LE(3_600n, 114);
    Buffer.from(oracle.publicKey.toBytes()).copy(scannerCfg, 123);
    Buffer.from(oracle.publicKey.toBytes()).copy(scannerCfg, 155);
    scannerCfg.writeUInt8(255, 187);
    scannerCfg.writeBigInt64LE(259_200n, 188);

    const vaultCfg = Buffer.alloc(210);
    Buffer.from(AccountDisc.ProtocolConfig).copy(vaultCfg, 0);
    Buffer.from(governance.toBytes()).copy(vaultCfg, 8);
    Buffer.from(governance.toBytes()).copy(vaultCfg, 40);
    vaultCfg.writeUInt16LE(4_000, 80);
    vaultCfg.writeUInt16LE(4_000, 82);
    vaultCfg.writeUInt16LE(2_000, 84);
    vaultCfg.writeBigUInt64LE(1_000_000_000n, 86);
    vaultCfg.writeUInt16LE(300, 94);
    vaultCfg.writeBigUInt64LE(666_666n, 96);
    vaultCfg.writeBigInt64LE(259_200n, 104);
    vaultCfg.writeUInt8(255, 113);
    Buffer.from(oracle.publicKey.toBytes()).copy(vaultCfg, 114);
    vaultCfg.writeUInt16LE(100, 146);

    const slotHashes = Buffer.alloc(8 + 40);
    slotHashes.writeBigUInt64LE(1n, 0);
    slotHashes.writeBigUInt64LE(300_000_000n, 8);
    Buffer.alloc(32, 0xcd).copy(slotHashes, 16);

    const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
    const accounts = new Map<string, { owner: PublicKey; executable: boolean; data: Buffer }>([
      [DEVNET_SCANNER_PROGRAM_ID.toBase58(), { owner: loader, executable: true, data: Buffer.alloc(64) }],
      [DEVNET_VAULT_PROGRAM_ID.toBase58(), { owner: loader, executable: true, data: Buffer.alloc(64) }],
      [scannerConfigPda.toBase58(), { owner: DEVNET_SCANNER_PROGRAM_ID, executable: false, data: scannerCfg }],
      [vaultConfigPda.toBase58(), { owner: DEVNET_VAULT_PROGRAM_ID, executable: false, data: vaultCfg }],
      [SYSVAR_SLOT_HASHES_PUBKEY.toBase58(), { owner: new PublicKey("Sysvar1111111111111111111111111111111111111"), executable: false, data: slotHashes }],
    ]);

    const conn = {
      getSlot: async () => 300_000_005,
      getAccountInfo: async (pk: PublicKey) => {
        const hit = accounts.get(pk.toBase58());
        return hit ? { owner: hit.owner, executable: hit.executable, data: hit.data, lamports: 1_000_000_000 } : null;
      },
    } as unknown as Connection;

    const report = await runEvidencePathVerification({
      connection: conn,
      cluster: "local-mainnet-fork",
      scannerProgramId: DEVNET_SCANNER_PROGRAM_ID,
      vaultProgramId: DEVNET_VAULT_PROGRAM_ID,
      oracle,
      allowSimulation: false,
      nowUnixSeconds: 1_760_000_000,
    });
    assert.equal(report.cluster, "local-mainnet-fork");
    assert.equal(report.allPass, true);
    const verifierCases = report.cases.filter((c) => c.layer === "verifier-live");
    assert.ok(verifierCases.length >= 6);
    assert.ok(verifierCases.every((c) => c.pass && !c.skipped));
  });
});

describe("DR-018 / P4.5.4 Solana Testnet destination cluster support", () => {
  it("classifies api.testnet.solana.com as public-rpc and resolves Testnet Scope A defaults", () => {
    assert.equal(endpointKindFor(TESTNET_RPC_URL), "public-rpc");
    const prevDest = process.env.DESTINATION_CLUSTER;
    const prevVer = process.env.VERIFICATION_RPC_URL;
    const prevDev = process.env.DEVNET_RPC_URL;
    const prevScan = process.env.SCANNER_PROGRAM_ID;
    const prevVault = process.env.VAULT_PROGRAM_ID;
    try {
      process.env.DESTINATION_CLUSTER = "testnet";
      delete process.env.VERIFICATION_RPC_URL;
      delete process.env.DEVNET_RPC_URL;
      delete process.env.SCANNER_PROGRAM_ID;
      delete process.env.VAULT_PROGRAM_ID;
      const cfg = loadPipelineConfig();
      assert.equal(cfg.destinationCluster, "testnet");
      assert.equal(cfg.verificationRpcUrl, TESTNET_RPC_URL);
      assert.equal(cfg.scannerProgramId.toBase58(), TESTNET_SCANNER_PROGRAM_ID.toBase58());
      assert.equal(cfg.vaultProgramId.toBase58(), TESTNET_VAULT_PROGRAM_ID.toBase58());
    } finally {
      if (prevDest === undefined) delete process.env.DESTINATION_CLUSTER;
      else process.env.DESTINATION_CLUSTER = prevDest;
      if (prevVer === undefined) delete process.env.VERIFICATION_RPC_URL;
      else process.env.VERIFICATION_RPC_URL = prevVer;
      if (prevDev === undefined) delete process.env.DEVNET_RPC_URL;
      else process.env.DEVNET_RPC_URL = prevDev;
      if (prevScan === undefined) delete process.env.SCANNER_PROGRAM_ID;
      else process.env.SCANNER_PROGRAM_ID = prevScan;
      if (prevVault === undefined) delete process.env.VAULT_PROGRAM_ID;
      else process.env.VAULT_PROGRAM_ID = prevVault;
    }
  });
});

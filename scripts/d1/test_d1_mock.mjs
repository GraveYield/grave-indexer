// SPDX-License-Identifier: Apache-2.0
//
// Local-only 127.0.0.1 mock Solana JSON-RPC server for testing
// `scripts/d1/d1_fishin_ro_001.mjs` completely offline.
// Never contacts any external network or public RPC endpoint.

import http from "node:http";
import { PublicKey } from "@solana/web3.js";
import { D1_CONSTANTS, findProgramAddressSync } from "./d1_fishin_ro_001.mjs";

export const MOCK_COIN_VAULT = "GTkxP3TagPmLbk199xySbuMedD6cpiYwVkWZzSp1oACW";
export const MOCK_PC_VAULT = "EV1JQ4AdcZ5qWZmqNc3RCgVyQbnUM9c5nmBJhZrxD4dC";
export const MOCK_HOLDER_1_OWNER = "8G6nsmrAG3JnQYoPcQzjYpfRgJ2PJJX5AgNPcaodcP6L";
export const MOCK_HOLDER_1_ATA = "4QxxfBRVtUTiHCpNRvBJoQhoqmshEu9yAsNtmqTVBhEV";
export const MOCK_HOLDER_2_OWNER = "BMnrpx9mSZDzCmM8aJipnzgfLzfxa5tfFgWi3ZvBUwf5";
export const MOCK_HOLDER_2_ATA = "9BCq7kuyd5JCqsbEqPeyYry8a5KkvzFhMNaANe87wrEu";

/** Build a canonical 752-byte Raydium V4 AmmInfo base64 payload. */
export function buildMockAmmInfoBase64({
  size = D1_CONSTANTS.AMM_INFO_SIZE,
  coinVault = MOCK_COIN_VAULT,
  pcVault = MOCK_PC_VAULT,
  coinMint = D1_CONSTANTS.EXPECTED_BASE_MINT,
  pcMint = D1_CONSTANTS.EXPECTED_QUOTE_MINT,
  lpMint = D1_CONSTANTS.EXPECTED_LP_MINT,
} = {}) {
  const buf = Buffer.alloc(size);
  if (size >= 496) {
    Buffer.from(new PublicKey(coinVault).toBytes()).copy(buf, D1_CONSTANTS.AMM_OFFSETS.COIN_VAULT);
    Buffer.from(new PublicKey(pcVault).toBytes()).copy(buf, D1_CONSTANTS.AMM_OFFSETS.PC_VAULT);
    Buffer.from(new PublicKey(coinMint).toBytes()).copy(buf, D1_CONSTANTS.AMM_OFFSETS.COIN_VAULT_MINT);
    Buffer.from(new PublicKey(pcMint).toBytes()).copy(buf, D1_CONSTANTS.AMM_OFFSETS.PC_VAULT_MINT);
    Buffer.from(new PublicKey(lpMint).toBytes()).copy(buf, D1_CONSTANTS.AMM_OFFSETS.LP_MINT);
  }
  return buf.toString("base64");
}

/** Build a canonical 146-byte UNCX TokenLock base64 payload + derived PDA. */
export async function buildMockUncxLock({
  lockGlobalId = 42n,
  ammId = D1_CONSTANTS.POOL_ADDRESS,
  lpMint = D1_CONSTANTS.EXPECTED_LP_MINT,
  currentLockedAmount = 1_000_000_000n,
  lockOwner = MOCK_HOLDER_1_OWNER,
  corruptDiscriminator = false,
  overridePubkey = null,
} = {}) {
  const buf = Buffer.alloc(D1_CONSTANTS.UNCX_TOKEN_LOCK_SIZE);
  const disc = Buffer.from(D1_CONSTANTS.UNCX_TOKEN_LOCK_DISC);
  if (corruptDiscriminator) disc[0] ^= 0xff;
  disc.copy(buf, 0);
  Buffer.from(new PublicKey(ammId).toBytes()).copy(buf, D1_CONSTANTS.UNCX_OFFSETS.AMM_ID);
  Buffer.from(new PublicKey(lpMint).toBytes()).copy(buf, D1_CONSTANTS.UNCX_OFFSETS.LP_MINT);
  buf.writeBigUInt64LE(lockGlobalId, D1_CONSTANTS.UNCX_OFFSETS.LOCK_GLOBAL_ID);
  buf.writeBigUInt64LE(currentLockedAmount, D1_CONSTANTS.UNCX_OFFSETS.CURRENT_LOCKED_AMOUNT);
  Buffer.from(new PublicKey(lockOwner).toBytes()).copy(buf, D1_CONSTANTS.UNCX_OFFSETS.LOCK_OWNER);

  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64LE(lockGlobalId);
  const [derivedPda] = findProgramAddressSync(
    [Buffer.from(D1_CONSTANTS.UNCX_TOKEN_LOCK_SEED, "utf8"), idBuf],
    new PublicKey(D1_CONSTANTS.UNCX_PROGRAM_ID)
  );
  return {
    pubkey: overridePubkey ?? derivedPda.toBase58(),
    account: {
      owner: D1_CONSTANTS.UNCX_PROGRAM_ID,
      executable: false,
      lamports: 2_000_000,
      data: [buf.toString("base64"), "base64"],
    },
  };
}

/** Build a parsed SPL token account fixture. */
export function buildMockTokenAccount({
  pubkey,
  ownerProgram = D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
  authority,
  mint,
  amount,
  decimals = 9,
  state = "initialized",
}) {
  return {
    pubkey,
    account: {
      owner: ownerProgram,
      executable: false,
      lamports: 2_039_280,
      data: {
        program: "spl-token",
        parsed: {
          type: "account",
          info: {
            mint,
            owner: authority,
            state,
            tokenAmount: { amount: String(amount), decimals },
          },
        },
      },
    },
  };
}

/** Build a mock Raydium V4 swap or non-swap transaction (supports versioned ALT loadedAddresses). */
export function buildMockTx({
  blockTime,
  err = null,
  invokeRaydium = true,
  preCoin = "610141974283452",
  postCoin = "610241974283452",
  prePc = "58607658103",
  postPc = "58507658103",
  useLoadedAddresses = false,
  omitBalances = false,
}) {
  const staticKeys = useLoadedAddresses
    ? [D1_CONSTANTS.POOL_ADDRESS, D1_CONSTANTS.RAYDIUM_V4_PROGRAM_ID]
    : [D1_CONSTANTS.POOL_ADDRESS, D1_CONSTANTS.RAYDIUM_V4_PROGRAM_ID, MOCK_COIN_VAULT, MOCK_PC_VAULT];
  const loadedWritable = useLoadedAddresses ? [MOCK_COIN_VAULT, MOCK_PC_VAULT] : [];
  const coinIdx = 2;
  const pcIdx = 3;
  const instructions = invokeRaydium
    ? [{ programId: D1_CONSTANTS.RAYDIUM_V4_PROGRAM_ID, accounts: [D1_CONSTANTS.POOL_ADDRESS, MOCK_COIN_VAULT, MOCK_PC_VAULT] }]
    : [{ programId: D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID, accounts: [MOCK_COIN_VAULT, MOCK_PC_VAULT] }];

  return {
    blockTime,
    transaction: { message: { accountKeys: staticKeys, instructions } },
    meta: {
      err,
      loadedAddresses: { writable: loadedWritable, readonly: [] },
      preTokenBalances: omitBalances
        ? []
        : [
            { accountIndex: coinIdx, uiTokenAmount: { amount: String(preCoin), decimals: 9 } },
            { accountIndex: pcIdx, uiTokenAmount: { amount: String(prePc), decimals: 9 } },
          ],
      postTokenBalances: omitBalances
        ? []
        : [
            { accountIndex: coinIdx, uiTokenAmount: { amount: String(postCoin), decimals: 9 } },
            { accountIndex: pcIdx, uiTokenAmount: { amount: String(postPc), decimals: 9 } },
          ],
    },
  };
}

/** Create default healthy mock RPC state (all deterministic, 127.0.0.1 only). */
export function createDefaultMockState(nowSec = 1_796_732_800) {
  const swapTime = nowSec - 8_500_000; // > 7,776,000s (90d)
  const lpSupply = "5812953404769";
  const holder1Bal = "5000000000000";
  const holder2Bal = "812953404769";

  return {
    genesisHash: D1_CONSTANTS.MAINNET_GENESIS_HASH,
    contextSlot: 380_000_000,
    poolAccount: {
      owner: D1_CONSTANTS.RAYDIUM_V4_PROGRAM_ID,
      executable: false,
      lamports: 6_124_800,
      data: [buildMockAmmInfoBase64(), "base64"],
    },
    coinVaultAcct: buildMockTokenAccount({
      pubkey: MOCK_COIN_VAULT,
      authority: D1_CONSTANTS.RAYDIUM_V4_AMM_AUTHORITY,
      mint: D1_CONSTANTS.EXPECTED_BASE_MINT,
      amount: "610141974283452",
    }).account,
    coinVaultBal: { amount: "610141974283452", decimals: 9 },
    pcVaultAcct: buildMockTokenAccount({
      pubkey: MOCK_PC_VAULT,
      authority: D1_CONSTANTS.RAYDIUM_V4_AMM_AUTHORITY,
      mint: D1_CONSTANTS.EXPECTED_QUOTE_MINT,
      amount: "58607658103",
    }).account,
    pcVaultBal: { amount: "58607658103", decimals: 9 },
    lpMintAcct: {
      owner: D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID,
      executable: false,
      lamports: 1_461_600,
      data: { program: "spl-token", parsed: { type: "mint", info: { decimals: 9, supply: lpSupply, isInitialized: true } } },
    },
    lpSupply: { amount: lpSupply, decimals: 9 },
    lpHolders: [
      buildMockTokenAccount({ pubkey: MOCK_HOLDER_1_ATA, authority: MOCK_HOLDER_1_OWNER, mint: D1_CONSTANTS.EXPECTED_LP_MINT, amount: holder1Bal }),
      buildMockTokenAccount({ pubkey: MOCK_HOLDER_2_ATA, authority: MOCK_HOLDER_2_OWNER, mint: D1_CONSTANTS.EXPECTED_LP_MINT, amount: holder2Bal }),
    ],
    signatures: [
      { signature: "sig_failed_1", slot: 379_000_003, blockTime: nowSec - 1000, err: { InstructionError: [0, "Custom"] } },
      { signature: "sig_nonswap_liq_2", slot: 379_000_002, blockTime: nowSec - 2000, err: null },
      { signature: "sig_swap_3", slot: 360_000_001, blockTime: swapTime, err: null },
    ],
    transactions: {
      sig_nonswap_liq_2: buildMockTx({
        blockTime: nowSec - 2000,
        preCoin: "610000000000000",
        postCoin: "610141974283452",
        prePc: "58000000000",
        postPc: "58607658103", // same-sign increase = liquidity add, NOT swap
      }),
      sig_swap_3: buildMockTx({
        blockTime: swapTime,
        preCoin: "610000000000000",
        postCoin: "610141974283452",
        prePc: "58700000000",
        postPc: "58607658103", // opposite-sign = qualifying swap
        useLoadedAddresses: true,
      }),
    },
    blockTimes: {},
    uncxTrackerAcct: null,
    uncxLocks: [],
    // Optional fault injection: map method -> array of { httpStatus?, jsonRpcError? } popped per call
    faults: {},
  };
}

/** Start a loopback-only 127.0.0.1 mock Solana JSON-RPC server. */
export async function startMockRpcServer(state) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const payload = JSON.parse(raw);
      const { id, method, params = [] } = payload;
      calls.push({ method, params });

      const faultQueue = state.faults?.[method];
      if (Array.isArray(faultQueue) && faultQueue.length > 0) {
        const fault = faultQueue.shift();
        const status = fault.httpStatus ?? 200;
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id, error: fault.jsonRpcError ?? { code: -32005, message: "injected fault" } }));
        return;
      }

      const ok = (result) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
      };
      const ctx = (value) => ({ context: { slot: state.contextSlot }, value });

      switch (method) {
        case "getGenesisHash":
          return ok(state.genesisHash);
        case "getAccountInfo": {
          const addr = params[0];
          if (addr === D1_CONSTANTS.POOL_ADDRESS) return ok(ctx(state.poolAccount));
          if (addr === MOCK_COIN_VAULT) return ok(ctx(state.coinVaultAcct));
          if (addr === MOCK_PC_VAULT) return ok(ctx(state.pcVaultAcct));
          if (addr === D1_CONSTANTS.EXPECTED_LP_MINT) return ok(ctx(state.lpMintAcct));
          return ok(ctx(state.uncxTrackerAcct));
        }
        case "getTokenAccountBalance": {
          const addr = params[0];
          if (addr === MOCK_COIN_VAULT) return ok(ctx(state.coinVaultBal));
          if (addr === MOCK_PC_VAULT) return ok(ctx(state.pcVaultBal));
          return ok(ctx(null));
        }
        case "getTokenSupply":
          return ok(ctx(state.lpSupply));
        case "getProgramAccounts": {
          const prog = params[0];
          if (prog === D1_CONSTANTS.SPL_TOKEN_PROGRAM_ID) return ok(state.lpHolders);
          if (prog === D1_CONSTANTS.UNCX_PROGRAM_ID) return ok(state.uncxLocks);
          return ok([]);
        }
        case "getSignaturesForAddress": {
          const opts = params[1] ?? {};
          const limit = opts.limit ?? 1000;
          let start = 0;
          if (opts.before) {
            const idx = state.signatures.findIndex((s) => s.signature === opts.before);
            start = idx >= 0 ? idx + 1 : state.signatures.length;
          }
          return ok(state.signatures.slice(start, start + limit));
        }
        case "getTransaction":
          return ok(state.transactions[params[0]] ?? null);
        case "getBlockTime":
          return ok(state.blockTimes[params[0]] ?? null);
        default:
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } }));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    close: () => { server.closeAllConnections?.(); return new Promise((resolve) => server.close(resolve)); },
  };
}

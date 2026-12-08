# D-1-FISHIN-RO-001 Read-Only Verification Harness

> **GOVERNANCE NOTICE — EXECUTION BLOCKED PENDING OWNER APPROVAL**
>
> `D-1-FISHIN-RO-001` remains **PENDING** formal owner approval. Merging this PR, setting environment variables, or passing local mock tests **never** constitutes owner approval and does **not** authorize Mainnet-Beta RPC execution, OD-4 selection, OD-3 approval, D5 producer dispatch (`OD-5`), publication (`OD-6`), acceptance (`OD-7`), or salvage.
>
> Environment variables (`D1_AUTH_ID`, `D1_OWNER_APPROVAL`, `D1_APPROVAL_TIMESTAMP_UTC`) are **operator assertions only**, not independent cryptographic proof of owner approval.

## Scope

Strictly read-only Solana Mainnet-Beta verification harness for the provisional `FISHIN/WSOL` Raydium AMM V4 candidate:

- **Pool (`AmmInfo`):** `B8XWXwV9gdt1VtCKEHW8TiwcVr6484z85dAajHUN28tP`
- **Raydium AMM V4 Program:** `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`
- **Base Mint (`FISHIN`):** `CwoUyDERehjuMVuPQdWFLrYKXahFWDxeoJC2gxNjtW1Z`
- **Quote Mint (`WSOL`):** `So11111111111111111111111111111111111111112`
- **LP Mint:** `CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB`

Zero transactions, zero signing, zero simulations, zero state mutations, and zero credential/URL logging.

## Source Traceability (`GraveYield/graveyield-protocol`)

All pinned layouts, offsets, discriminators, and seeds in `d1_fishin_ro_001.mjs` are traced directly to repository source (pinned submodule `vendor/protocol` / `GraveYield/graveyield-protocol@997db398cb6f0c9edcf3b743c3512c74f291c840`):

| Constant / Layout | Value | Source Reference |
| --- | --- | --- |
| Mainnet-Beta genesis hash | `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d` | `scripts/devnet/test/deploy_gate.test.mjs:1093` |
| Raydium V4 program ID & authority | `675kPX9...`, `5Q544fK...` | `programs/grave-vault/src/constants.rs:87, 92–93` |
| Raydium V4 `AmmInfo` size & offsets | `752` B; `coin_vault@336`, `pc_vault@368`, `coin_mint@400`, `pc_mint@432`, `lp_mint@464` | `programs/grave-scanner/src/adapters/raydium_v4.rs:43, 55–61` & `grave-indexer/src/m1SourcingFilter.ts:59–64` |
| Other `AmmInfo` fields (`open_orders`, `market_id`, `pool_open_time`, `lp_reserve`) | **Not decoded from raw bytes** | Not pinned in `graveyield-protocol` source; omitted deliberately to avoid unverified offsets |
| SPL Token account size & mint filter | `165` B, `mint@0`, SPL Token `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` | `programs/grave-scanner/src/adapters/raydium_v4.rs:39, 46, 65` |
| UNCX locker program, discriminator, size, seeds & offsets | `GsSCS3vPWrtJ5Y9aEVVT65fmrex5P5RGHXdZvsdbWgfo`; disc `49e490f19a2c5dee`; size `146`; seeds `"uncx_locker"` & `"global_lp_tracker"`; `amm_id@9`, `lp_mint@41`, `lock_global_id@73`, `current_locked_amount@106`, `lock_owner@114` | `programs/grave-scanner/src/adapters/locker.rs:75–115` & `snapshotter/src/locked.rs:42–83` |
| ORACLE-001 vs. Pyth discrepancy | Zero Pyth integration in code; on-chain C2 uses 168-byte Ed25519 launch-price attestation (`LaunchPrice` PDA) | `programs/grave-scanner/src/instructions/record_launch_price.rs:6–14` & `docs/ops/pyth-oracle-integration.md` |
| C4 LP burn dust threshold | `lp_supply > lp_burn_dust_threshold` (strict `>`, default `1_000` raw, governance-configurable) | `docs/PROTOCOL_SPEC.md:362–364`, `docs/M1_EXECUTION_SPEC.md:64`, `programs/grave-scanner/src/constants.rs:29–34`, `programs/grave-scanner/src/criteria.rs:144–148, 522–537` |
| `gy.sink-ledger.v1` schema & D-04-D boundary | Exact fields (`schema_version=1`, `ledger_id`, `pool_address`, `amm_program_id`, `lp_mint`, `entries[]`); empty ledger valid only with enumeration + screening; approval authenticity is external | `snapshotter/src/sink_ledger.rs:24–235` & `snapshotter/src/builder.rs:205–301` |


## Architectural Boundary

This harness is **strictly scoped** to one candidate (`FISHIN/WSOL`), one chain (`solana:mainnet-beta`), one protocol adapter (`raydium-amm-v4`), one locker adapter (`uncx-raydium-v4`), and one eligibility policy profile (`solana-m1-v1`). Constants are explicitly separated into `SOLANA_MAINNET_CHAIN`, `RAYDIUM_V4_PROTOCOL`, `UNCX_RAYDIUM_V4_LOCKER`, `SOLANA_M1_POLICY_PROFILE`, and `FISHIN_WSOL_CANDIDATE`, and `00_summary.json` records these identifiers under `architecture`. Unsupported Solana protocols/versions (Raydium V1/V2/V3/CLMM/CPMM, Orca, Meteora, PumpSwap) fail closed at the pool-owner and layout gate and are never interpreted as Raydium AMM V4.

## Local Offline Testing (Zero Mainnet RPC)

```bash
pnpm run test:d1
```

All tests bind exclusively to a local `127.0.0.1` mock JSON-RPC server (`scripts/d1/test_d1_mock.mjs`) and require zero credentials or internet access.

## Evidence Output & Offline Manifest Verification

A completed run writes 9 deterministic JSON files (`00_summary.json` through `08_rpc_log.json`) plus a detached `SHA256SUMS.txt` covering all 9 files (excluding itself):

```bash
cd <evidence-dir> && sha256sum -c SHA256SUMS.txt
```

## Known Limitations

- **C2 cannot be certified by this harness:** `GraveScanner` is not deployed on Mainnet-Beta, so no Mainnet `LaunchPrice` PDA or ORACLE-001 Ed25519 attestation exists. Reserve-ratio reconstruction is exploratory only.
- **C5 cannot be certified by UNCX query alone:** UNCX Raydium AMM V4 is the only query-authoritative locker in the ratified inventory. An absent `global_lp_tracker` and zero `TokenLock` records still report `C5: UNVERIFIED` pending full `GY-OPS-RB-05` screening.
- **C6 is always `NOT EXECUTED`** on Mainnet-Beta until `GraveScanner` is deployed and genuine Phase-1 → ≥2 Solana epochs → Phase-2 execution occurs.
- **OD-3 output (`07_od3_sink_ledger_draft.json`) is strictly DRAFT ONLY:** never submit it to `claims-snapshot.yml` without owner approval and independent review.

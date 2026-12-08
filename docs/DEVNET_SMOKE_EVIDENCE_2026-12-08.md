# Devnet Smoke Test Evidence — 2026-12-08

**Result:** PASS
**Environment:** Termux, Node.js v24.23.0, pnpm 10.34.9
**Execution commit:** fbe3c7cfa4b53214d6bd62e45a5c4401460ebeac
**Protocol submodule:** c08ccae633fbb9e55f6969c20dc4414cc43a5de9

## Scope
One authorized run of `pnpm run smoke:devnet` against Solana Devnet.
Dedicated funded payer resolved successfully. Faucet disabled.
No transactions were submitted.

## Deployment and configuration
- Deployment classification: ready
- Deployment state coherence: PASS
- GraveScanner ProtocolConfig: matches NS-3 derivation
- Derived bump: 255

## Verifier-level cases
All six passed:
- canonical-bundle-verifier
- tampered-binding
- future-timestamp
- stale-slot
- slot-hash-mismatch
- replayed-evidence

## Program-level simulation cases
All seven passed:
- missing-precompile
- tampered-signature
- non-canonical-offsets
- unauthorized-signer
- malformed-msg-length
- canonical-bundle-program
- phase1-precondition

These were simulations, not on-chain transactions.

## Test summary
- Tests: 3
- Passed: 3
- Failed: 0
- Skipped: 0
- Duration: 6415.205539 ms

The bigint native-binding warning was non-fatal.

## Limitations
This result does not establish a completed on-chain lifecycle, D5 operational acceptance, Testnet state-changing authorization, or Mainnet readiness.

**Disposition:** DEVNET EVIDENCE-PATH + PROGRAM-LEVEL SIMULATION MATRIX — PASS

# Revalidation RPC Provider Allocation (D5 Track B)

- **Record:** `GY-D5-TRACK-B-001` (indexer-side companion)
- **Status:** allocation OWNER-CONFIRMED; provider-infrastructure independence **UNVERIFIED**
- **Authoritative full record:** `graveyield-protocol/docs/ops/d5-run-preparation/rpc-provider-allocation.md`
  (provider identity assessment, RPC configuration specification, and
  credential-free endpoint-identity recording method). This document records
  only what binds in THIS repository.

## 1. Confirmed mapping

| Role | Provider | Configuration | Status |
|----|----------|---------------|--------|
| Independent state revalidation of producer claims artifacts (D5 gate 3) | **Alchemy** | Actions secret `GY_REVALIDATION_RPC_URL` (forwarded by `.github/workflows/publish-claims-artifact.yml`) | Selection owner-confirmed; secret provisioning NOT verified (no readback); infrastructure independence NOT verified |

- The revalidation endpoint is **fail-closed when absent** — there is no skip
  path (`src/claimsRevalidationCli.ts`, `src/claimsPublishCli.ts`).
- The URL is **never printed, logged, or written to evidence**; only the safe
  endpoint KIND (`public-rpc` | `private-rpc`) is recorded
  (`src/provenance.ts` `endpointKindFor` — an Alchemy endpoint classifies as
  `private-rpc`).
- Alchemy is a DIFFERENT provider than the producer's Helius endpoint, and
  a different endpoint than the producer's `SNAPSHOTTER_RPC_URL`. As of this
  record, the CLIs additionally **fail closed** if the environment carries
  `SNAPSHOTTER_RPC_URL` and the revalidation URL resolves to the SAME endpoint
  identity (the same HOSTNAME; scheme, port, path, and credential differences
  are not escapes) — `assertRevalidationEndpointIndependence` in
  `src/claimsRevalidation.ts`, wired into both CLIs. This is defense in depth:
  it cannot prove that two DIFFERENT hosts are independent infrastructure;
  that remains the owner's written attestation (BL-02), currently **UNVERIFIED**.

## 2. What the revalidation endpoint must satisfy (unchanged requirements)

- **Network:** Solana mainnet-beta (the governed pool/AMM/LP-mint inputs and
  pinned program IDs are mainnet identities; anything else fails closed at
  the read level).
- **Commitment:** taken from the artifact's `provenance.lock_evidence.commitment`
  and re-validated against `{confirmed, finalized}` before any RPC call; sent
  as the STRING config value, never nested, never defaulted.
- **Consistency:** `withContext: true` on every `getProgramAccounts` (a plain
  array is rejected); every read after the anchor carries
  `minContextSlot = independent_anchor`; served slots older than the anchor
  fail closed (`stale-state`); supply drift fails closed (`supply-drift`).
- **Anchor freshness (Roadmap v1.4 rule, unchanged):**
  `independent_anchor_slot >= artifact.snapshot_slot`; older or malformed
  anchors fail closed with machine-readable `anchor-behind-snapshot` /
  `state-anchor-missing`.
- **Transport:** governed bounded-retry transport (`src/rpcTransport.ts`) —
  finite retry budget over the retryable class, honored `Retry-After`,
  absolute deadline, typed exhaustion; failures are surfaced as `rpc-error`,
  never converted into PASS.
- **History:** current state at the configured commitment only — no archive or
  historical transaction access is required by the revalidator.

## 3. Unresolved owner decisions

1. Written provider-independence attestation for Helius (producer) / Alchemy
   (revalidation) — blocks D5 gate 3. Status: **UNVERIFIED**.
2. Secret provisioning of `GY_REVALIDATION_RPC_URL` (presence demonstrated via
   the fail-closed gates only). Status: **UNVERIFIED**.
3. Live demonstration of gPA response behavior for the real holder population
   on the selected endpoint. Status: pending the authorized run window.

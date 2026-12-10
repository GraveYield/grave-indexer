# D-1-FISHIN-RO-001 — RPC Endpoint Verification Record

**Date:** 2026-12-10  
**Timezone:** PHT (UTC+8)  
**Category:** B-RO — Mainnet-Beta read-only  
**Commitment:** finalized  
**Status:** PARTIALLY VERIFIED  
**Scope:** FISHIN/WSOL LP-holder and custody investigation

## 1. Purpose

This record preserves the results of the bounded, read-only RPC endpoint
verification performed using the existing GraveYield provider allocation.

The verification covered:
- Endpoint hostname classification.
- Mainnet-Beta genesis identity.
- Basic account and token-supply RPC methods.
- Initial SPL Token and Token-2022 account-enumeration capability checks.
- Helius paginated account-query capability.

This record does not certify a complete LP-holder inventory or pool eligibility.

## 2. Endpoint allocation

| Role | Environment variable | Expected provider |
|---|---|---|
| Primary | SNAPSHOTTER_RPC_URL | Helius |
| Secondary | GY_REVALIDATION_RPC_URL | Alchemy |

The endpoint hostnames were classified locally without printing or recording
endpoint URLs, API keys, query strings, or credentials.

Observed hostname classification matched the expected provider for both
endpoints.

This is hostname-based classification, not independent cryptographic
attestation of provider ownership.

## 3. Mainnet-Beta cluster verification

Both endpoints returned a genesis hash matching the expected Solana
Mainnet-Beta genesis hash:

`5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`

| Check | Helius | Alchemy |
|---|---|---|
| getGenesisHash | PASS | PASS |
| Expected genesis hash matched | YES | YES |

## 4. Basic RPC method results

All requests used finalized commitment.

| Method | Helius | Alchemy |
|---|---|---|
| getAccountInfo — pool | PASS | PASS |
| getAccountInfo — LP mint | PASS | PASS |
| getMultipleAccounts | PASS | PASS |
| getTokenSupply — LP mint | PASS | PASS |

Observed context slots from the initial verification:

| Request | Helius | Alchemy |
|---|---:|---:|
| getAccountInfo — pool | 479670022 | 479670028 |
| getAccountInfo — LP mint | 479670023 | 479670030 |
| getMultipleAccounts | 479670023 | 479670030 |
| getTokenSupply | 479670023 | 479670031 |

These are separate observations. They do not establish an atomic,
same-slot snapshot across providers.

## 5. Account enumeration results

### 5.1 Initial capability test

The initial `getProgramAccounts` tests used:
- The SPL Token program and Token-2022 program IDs.
- LP mint memcmp filter at offset 0.
- Finalized commitment.
- `withContext: true`.
- `minContextSlot` derived from the preceding token-supply response.
- No fixed token-account data-size filter.

Observed results:

| Endpoint | SPL Token | Token-2022 |
|---|---|---|
| Helius | FAIL — -32600 | PASS |
| Alchemy | FAIL — HTTP 429 | FAIL — HTTP 429 |

The initial Helius SPL failure was subsequently investigated separately.
The detailed response was:

`Too many accounts requested (Large number of pubkeys), Please use getProgramAccountsV2 with pagination to handle large datasets.`

The initial test's error wrapper did not preserve that detailed message
in the JSON report.

### 5.2 Helius standard SPL query follow-up

A second filtered SPL Token query was performed using a one-byte data slice.

The preceding finalized getTokenSupply request succeeded at context slot:

`479672209`

The subsequent getProgramAccounts request returned HTTP 200 with RPC error
code `-32600` and a provider message recommending
`getProgramAccountsV2` with pagination.

This establishes a provider query-limit response for that request.
It does not establish that the standard method is unsupported.

### 5.3 Helius V2 capability probe

A separate read-only request to:

`getProgramAccountsV2`

was accepted by Helius.

The response exposed these top-level fields:

- `accounts`
- `paginationKey`
- `count`

The probe used a one-account limit.

It did not:
- Retrieve every matching account.
- Validate subsequent cursor requests.
- Validate full-page continuation and termination.
- Verify `withContext` and `minContextSlot` behavior on V2.
- Establish a complete or reconciled holder inventory.

The V2 probe is therefore a capability observation only.

Further V2 calls require the applicable authorization scope to be confirmed
before execution.

### 5.4 Alchemy follow-up

A later filtered SPL Token request was attempted after a cooldown.

The preceding getTokenSupply request succeeded at context slot:

`479672899`

The subsequent getProgramAccounts request returned:

- HTTP status: 429
- RPC error code: 429
- Message: application exceeded compute units per second capacity.

This is a throughput/rate-limit response. It does not establish that
getProgramAccounts is unsupported by Alchemy.

Alchemy SPL Token and Token-2022 enumeration remain unresolved.

No subscription upgrade or provider change was made.

## 6. Current verification assessment

| Verification item | Status |
|---|---|
| Helius hostname classification | VERIFIED — hostname-based |
| Alchemy hostname classification | VERIFIED — hostname-based |
| Helius Mainnet-Beta genesis | VERIFIED |
| Alchemy Mainnet-Beta genesis | VERIFIED |
| Basic account and supply methods | VERIFIED on both |
| Helius standard SPL enumeration | QUERY LIMIT RESPONSE |
| Helius Token-2022 initial capability | PASS |
| Helius V2 method response | PASS — limited probe only |
| Helius V2 pagination completeness | NOT VERIFIED |
| Alchemy SPL enumeration | RATE-LIMITED / UNVERIFIED |
| Alchemy Token-2022 enumeration | RATE-LIMITED / UNVERIFIED |

## 7. Outstanding work

The following work remains open:

1. Confirm the authorization scope for further Helius V2 requests.
2. Validate Helius V2 cursor pagination, including continuation and
   termination behavior.
3. Validate required context and minContextSlot behavior on V2.
4. Resolve Alchemy enumeration throughput limitations and repeat the
   SPL Token and Token-2022 checks.
5. Capture the complete LP-token account inventory.
6. Reconcile enumerated balances against LP mint supply.
7. Investigate all relevant custody accounts and locker evidence.
8. Complete independent review and any required owner approval.

## 8. Explicit limitations

This verification does not establish:

- Complete LP-holder enumeration.
- Complete custody or locker coverage.
- A certified empty sink ledger.
- C4, C5, or overall pool eligibility.
- Supply reconciliation.
- D5 operational acceptance.

The UNCX locker inventory remains subject to its documented coverage
limitations. Unknown lockers or custodians must not be treated as verified
absence of custody.

The treasury wallet is not interchangeable with the LP sink ledger.

## 9. Security and authorization boundaries

No endpoint URLs, API keys, credentials, or secret values are included
in this record.

The work recorded here was read-only. No transactions, signing,
simulation, deployment, account creation, token transfers, burns,
withdrawals, claims, salvage execution, or state changes were performed.

No repository or program behavior changes are included in this evidence.

The documentation PR preserves the observed results only. It does not
authorize additional RPC methods, D5 dispatch, publication, D5 acceptance,
Testnet activity, or salvage execution.

Any further operational action remains subject to its applicable
owner authorization.

## 10. Evidence provenance

Results were obtained from local Node.js RPC requests executed in Termux
on Android ARM64 using the existing environment variables:

- `SNAPSHOTTER_RPC_URL`
- `GY_REVALIDATION_RPC_URL`

The local verification report was generated as
`verification-report.json`.

The report and this document must be reviewed for accidental sensitive
information before any publication. Raw endpoint URLs and credentials
must never be committed.

The exact wall-clock execution timestamps were not preserved in this
record. The recorded date is 2026-12-10 PHT.


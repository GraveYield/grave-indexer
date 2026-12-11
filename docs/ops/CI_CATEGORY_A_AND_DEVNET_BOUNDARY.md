# Category A Pull-Request CI and Public-RPC Workflow Boundary Policy

**Repository:** `GraveYield/grave-indexer`  
**Effective Date:** 2026-12-11  
**Governing Owner Decision:** Ordinary pull-request and `main`-push CI must remain strictly local (Category A). Automatic public-cluster RPC access in ordinary CI or via unapproved scheduled triggers is **not authorized**.

---

## 1. Category A CI Boundary

- **Category A definition:** Strictly local engineering and CI activity with **zero public-cluster interactions**, including read-only RPC requests.
- **Ordinary CI (`.github/workflows/ci.yml`):** Runs `build-and-test` on `pull_request` and `push` to `main`. It executes local build, TypeScript typechecking, and offline unit/regression tests only (`pnpm run test:offline` with no `DEVNET_RPC_URL` set). It contains no public Solana RPC endpoints, no secrets, and no Devnet smoke job.
- **Non-equivalence:** A successful Category A local CI run does **not** establish Devnet operational readiness, Testnet readiness, Mainnet readiness, or D5 operational acceptance.

---

## 2. Separate Manual-Only Devnet Smoke Workflow

- **Workflow file:** `.github/workflows/devnet-evidence-smoke.yml`
- **Trigger:** `workflow_dispatch` **only**. No `pull_request`, `push`, `schedule`, or `repository_dispatch` trigger is permitted. Opening, updating, or merging a pull request cannot trigger this workflow.
- **Authorization gate:**
  - The workflow requires an explicit operator acknowledgement string (`confirm_devnet_read_only`) before checkout or RPC execution.
  - **Operator acknowledgement does not establish owner authorization.** A workflow dispatch must not be performed unless separate, explicit protocol-owner authorization for that Devnet read-only run exists.
  - Devnet authorization does **not** imply Testnet or Mainnet authorization, nor does it authorize D5 producer dispatch, publication, or acceptance.
- **Strictly read-only scope:**
  - The workflow executes `pnpm run smoke:devnet:readonly` with `DEVNET_SMOKE_READ_ONLY=1`, which enforces `allowSimulation: false` and `allowFaucet: false` in `runEvidencePathVerification`.
  - Reachable RPC methods are strictly read-only (`getAccountInfo` and `getSlot`).
  - **Excluded:** `simulateTransaction`, `getLatestBlockhash`, `getBalance` (payer check), `requestAirdrop`/faucets, signing, transaction submission, deployment, initialization, payer secrets, and any Testnet or Mainnet endpoint.

---

## 3. Remediated Evidence & Discovery Smoke Workflow (`scheduled-evidence-smoke.yml`)

- **Workflow file:** `.github/workflows/scheduled-evidence-smoke.yml` (filename retained for continuity with existing workflow history and DEF-6 pipeline tests).
- **Final trigger policy:** `workflow_dispatch` **only**. The historical daily `schedule:` trigger (`cron: "11 6 * * *"`) has been removed. No `schedule`, `pull_request`, `push`, or `repository_dispatch` trigger is permitted.
- **Fail-closed manual controls:**
  - Both jobs (`devnet-evidence-path` and `mainnet-discovery`) are gated behind explicit boolean opt-in inputs (`run_devnet_smoke` and `run_mainnet_discovery`), both defaulting to `false`. Dispatching with default inputs executes zero public-cluster RPC calls.
  - Both jobs require an exact operator acknowledgement string (`confirm_authorized_smoke`: `"I acknowledge separately authorized public-RPC smoke"`) verified in a pre-checkout guard step before any checkout, build, or RPC step executes.
  - **Operator acknowledgement is not owner authorization:** Typing the confirmation phrase or dispatching the workflow does **not** grant or substitute for separate, explicit protocol-owner authorization.
  - Merging CI or documentation changes does **not** authorize public-cluster execution. Devnet authorization does **not** imply Testnet or Mainnet authorization.
- **Cluster & capability notes:**
  - `devnet-evidence-path` invokes `src/cli.ts verify-path` against `secrets.DEVNET_RPC_URL` (no `PAYER_KEY_FILE` is configured and `allowFaucet` defaults to `false`, so `program-level-batch` simulation is skipped unless a funded payer were configured). For strictly read-only Devnet verification without secrets or simulation capability, use `.github/workflows/devnet-evidence-smoke.yml` (subject to separate owner authorization).
  - `mainnet-discovery` invokes `src/cli.ts discover` (`MAX_POOLS_PER_SCAN: 400`) against `secrets.MAINNET_RPC_URL`. It must not be opted into or dispatched without separate, explicit protocol-owner authorization for Mainnet discovery.
  - Existing DEF-6 `shell: bash` + `set -o pipefail` failure propagation on both `| tee` pipeline steps and `permissions: contents: read` are preserved without weakening.

---

## 4. Historical Record — PR #39 Devnet CI Activity (2026-12-10)

Prior to PR #40, `.github/workflows/ci.yml` included a `devnet-smoke` job that fired automatically on `pull_request` events. During documentation-only PR #39 (`docs/ext01-execution-runbook`, head SHA `64714059426546e3f0e6c648a472e2fa3cafbe66`):

- **Workflow run:** `ci` Run `#48630956548` (`pull_request`, `2026-12-10T19:40:40Z` – `2026-12-10T19:42:18Z`)
- **Devnet job:** `devnet evidence-path smoke (read-only + simulation)` Job `#149455253715` (`success`)
- **Observed runtime behavior:**
  - The job made public read-only Devnet RPC calls against `https://api.devnet.solana.com` (`getAccountInfo`, `getSlot`, `getBalance`).
  - On-chain NS-3 deployment state was classified as `ready`.
  - All six verifier-level cases passed; `program-level-batch` was `SKIPPED` because the ephemeral payer was unfunded (`funded: false`) and `allowFaucet` was `false`.
  - No `simulateTransaction`, transaction submission, airdrop, or deployment occurred in that historical run.
- **Classification & governance note:**
  - Because the job initiated live public Devnet RPC requests, that historical run was **public Devnet read-only activity**, **not Category A**.
  - Automatic pull-request Devnet authorization was **not demonstrated** in repository governance records.
  - PR #40 removed `devnet-smoke` from `.github/workflows/ci.yml` and enforced the owner's decision that ordinary pull-request CI remains strictly local.

---

## 5. Historical Record — Scheduled Evidence & Discovery Smoke Runs

Prior to removing the `schedule:` trigger from `.github/workflows/scheduled-evidence-smoke.yml`, GitHub Actions executed **45** scheduled runs (`event=schedule`, daily cron `"11 6 * * *"`). Inspection of the eight most recent runs (`#38`–`#45`) established the following:

| Run # | Run ID | Event | Timestamp (UTC) | Head SHA | `devnet-evidence-path` | `mainnet-discovery` | Notes |
|---|---|---|---|---|---|---|---|
| `#45` | `48662929487` | `schedule` | `2026-12-10T22:29:42Z` – `22:30:17Z` | `e5b0f40f28` | `success` (Job `149568370295`) | `success` (Job `149568370957`) | Latest scheduled run; both secrets populated; live Devnet + Mainnet read-only RPC confirmed in job logs |
| `#44` | `48401115845` | `schedule` | `2026-12-09T20:44:28Z` – `20:44:52Z` | `e557681c67` | `success` | `success` | Both `No-op` steps skipped (secrets present) |
| `#43` | `48127028825` | `schedule` | `2026-12-08T18:10:31Z` – `18:11:19Z` | `0154b2f053` | `success` | `success` | Both `No-op` steps skipped (secrets present) |
| `#42` | `47898365579` | `schedule` | `2026-12-07T19:05:59Z` – `19:06:26Z` | `fbe3c7cfa4` | `success` | `success` | Both `No-op` steps skipped (secrets present) |
| `#41` | `47667731853` | `schedule` | `2026-12-06T15:34:18Z` – `15:34:43Z` | `536a551c09` | `success` | `success` | Both `No-op` steps skipped (secrets present) |
| `#40` | `47536678009` | `schedule` | `2026-12-05` | — | `success` | `failure` | Historical DEF-6 HTTP 429 failure on Mainnet discovery |
| `#39` | `47356859895` | `schedule` | `2026-12-04` | — | `success` | `failure` | Historical DEF-6 HTTP 429 failure on Mainnet discovery |
| `#38` | `47054740894` | `schedule` | `2026-12-03` | — | `success` | `failure` | Historical DEF-6 HTTP 429 failure on Mainnet discovery |

### Log-Verified Evidence from Latest Scheduled Run (`#45`, `48662929487`)

- **Job `149568370295` (`devnet evidence-path matrix (read-only)`, `22:29:44Z` – `22:30:16Z`):**
  - `DEVNET_RPC_URL` secret was populated (`No-op` step `skipped`); `node --import tsx/esm src/cli.ts verify-path` executed.
  - Log output confirmed `verify-path: cluster=devnet scanner=EFJpKtWx5gDnc4Hh6GEEgPLUrPh377E4Nfic8jsJAQJL`, `read-only faucet policy — no airdrop will be requested`, `[PASS] stale-slot`, `[PASS] slot-hash-mismatch`, and `[SKIPPED] program-level-batch` (`all-pass: true (program-level batch skipped — unfunded payer; rerun with --allow-faucet or PAYER_KEY_FILE)`).
  - Confirmed live public Devnet read-only RPC execution; no simulation, airdrop, or transaction submission occurred.
- **Job `149568370957` (`mainnet discovery smoke (read-only)`, `22:29:45Z` – `22:30:12Z`):**
  - `MAINNET_RPC_URL` secret was populated (`No-op` step `skipped`); `node --import tsx/esm src/cli.ts discover` executed with `MAX_POOLS_PER_SCAN: 400`.
  - Log output confirmed `discovery: 400 pools parsed (0 malformed skipped, 13 unsupported pairs)` and artifacts `data/ingest-ledger.jsonl`, `data/discovery-summary.json`.
  - Confirmed live public Mainnet read-only RPC discovery execution triggered automatically by `schedule`.
- **Evidence limitations:**
  - Full job logs were inspected for Run `#45` (`48662929487`). For Runs `#38`–`#44`, job/step metadata was inspected via the GitHub Actions API (`No-op` steps skipped confirms secrets were present and CLI steps executed, without re-downloading full log archives for every older run).
  - Repository secrets (`DEVNET_RPC_URL`, `MAINNET_RPC_URL`) are masked (`***`) in GitHub Actions logs; their underlying endpoints are not disclosed or inferred.
  - Run `#45` (`2026-12-10T22:29:42Z`) occurred after PR #39's Devnet CI run (`2026-12-10T19:40:40Z`) and before PR #40 was opened/merged. Removing `schedule:` prevents future automatic runs.

# Category A Pull-Request CI and Devnet Smoke Boundary Policy

**Repository:** `GraveYield/grave-indexer`  
**Effective Date:** 2026-12-11  
**Governing Owner Decision:** Automatic public Devnet RPC access in pull-request CI is **not authorized**.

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

## 3. Historical Record — PR #39 Devnet CI Activity (2026-12-10)

Prior to this separation, `.github/workflows/ci.yml` included a `devnet-smoke` job that fired automatically on `pull_request` events. During documentation-only PR #39 (`docs/ext01-execution-runbook`, head SHA `64714059426546e3f0e6c648a472e2fa3cafbe66`):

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
  - This separation removes `devnet-smoke` from `.github/workflows/ci.yml` and enforces the owner's decision that ordinary pull-request CI remains strictly local.

# RC-0.3 Read-Only Secret Preflight (Indexer)

- **Workflow:** `.github/workflows/rc03-secret-preflight.yml`
- **Trigger & permissions:** `workflow_dispatch` only (no inputs), `permissions: {}`.
- **Secrets checked:**
  - `SNAPSHOTTER_RPC_URL` (presence, non-whitespace, `http(s)://` URL syntax, non-empty hostname)
  - `GY_REVALIDATION_RPC_URL` (presence, non-whitespace, `http(s)://` URL syntax, non-empty hostname)
  - `GY_CLAIMS_PRODUCER_TOKEN` (presence, non-whitespace)
- **Endpoint independence check:** Normalizes both RPC hostnames (lowercased, trailing FQDN dots stripped, scheme/port/path/userinfo/query ignored — matching `revalidationEndpointIdentityKey` in `src/claimsRevalidation.ts`) and fails closed if they are equal.
- **Note on `GY_CLAIMS_GITHUB_TOKEN`:** Not a repository secret requirement; `publish-claims-artifact.yml` uses the automatic `GITHUB_TOKEN` with `permissions: contents: write`.

## Limitations

1. **No cross-repository equality check:** GitHub Actions secrets are repository-scoped. This workflow cannot verify that `SNAPSHOTTER_RPC_URL` in `GraveYield/grave-indexer` is byte-for-byte identical to `SNAPSHOTTER_RPC_URL` in `GraveYield/graveyield-protocol`. Cross-repository equality requires a separate owner-side configuration check or explicit owner attestation.
2. **No token validity or scope check:** Presence of `GY_CLAIMS_PRODUCER_TOKEN` does not prove it is valid or scoped solely to `actions:read` on `GraveYield/graveyield-protocol` (the workflow makes no GitHub API calls).
3. **No reachability or cluster check:** URL syntax validation does not prove either endpoint is reachable or serves Solana Mainnet-Beta (`getGenesisHash` is not called).
4. **No infrastructure-independence check:** Different hostnames do not prove provider infrastructure independence (`OD-2` / `BL-02`).
5. **No gate closure:** Passing this preflight does not close `RC-0.3` or authorize D5 publication (`OD-6`).

# D-1-FISHIN-RO-001-EXT-01 — Evidence Handling & Preservation Instructions

## 1. Local Preservation Rules (Termux Workspace)

1. **Isolated directory:** Store all run outputs outside any git repository working tree (e.g. `~/ext01-evidence/2026-12-14-run/{raw,logs,reports,hashes}`). Never commit raw Mainnet evidence or run logs into `GraveYield/grave-indexer` or `GraveYield/graveyield-protocol`.
2. **Mandatory redaction before disk write:** Strip all endpoint URLs, API keys, query strings, bearer tokens, and authorization headers from every raw request/response file, log, and report. Identify the endpoint solely by its secret reference name `SNAPSHOTTER_RPC_URL`.
3. **Anchor provenance & per-page request preservation:** Ensure `reports/bundle.json` and `reports/manifest.json` record the standardized `anchor_provenance` (`method: "getTokenSupply"`, `commitment: "finalized"`, `lp_mint: "CcvFqe6zmj7FbESrLkcgFkqbhRyXLPpfzGVdyGp7SaVB"`, `response_context_slot`, and `timestamp_utc`) derived solely from `initial_supply.result.context.slot`, and preserve redacted `request` metadata objects for `initial_supply`, every `getProgramAccountsV2` page (including `paginationKey`), and `final_supply` (including `minContextSlot`) inside `reports/bundle.json` for offline validation.
4. **Zero-secret verification:** Before sharing any summary or manifest for review, run a local scan confirming no `https://`, `api-key`, `token=`, or credential strings appear in any file:
   ```bash
   grep -rnE "https?://|api[-_]?key|token=|bearer " ~/ext01-evidence/2026-12-14-run/ || echo "REDACTION_CLEAN"
   ```
5. **Detached SHA-256 digests:** Generate `hashes/SHA256SUMS` covering every file in `raw/`, `logs/`, and `reports/` (excluding `SHA256SUMS` itself), and verify locally:
   ```bash
   cd ~/ext01-evidence/2026-12-14-run && sha256sum raw/* logs/* reports/* > hashes/SHA256SUMS && sha256sum -c hashes/SHA256SUMS
   ```

## 2. Owner-Controlled Archiving (Post-Window, Separately Authorized)

- **Local generation is not archival:** Generating files in Termux does **not** constitute archiving in `GraveYield / D5 / Evidence Archive` (OD-1).
- **No automatic upload:** Do not upload evidence to Google Drive, GitHub Releases, or any external store during EXT-01 execution.
- **Later archival steps (owner-controlled only):**
  1. After `sethoshi18` completes the run and runs `node scripts/d1/ext01_offline_validator.mjs --input ~/ext01-evidence/2026-12-14-run/reports/bundle.json` from the `GraveYield/grave-indexer` repository root to produce the final classification (`PARTIALLY VERIFIED` or `BLOCKED`), verify `SHA256SUMS` and `manifest.json` locally.
  2. When the owner initiates OD-1 archival, place the frozen bundle inside a dated run folder in `GraveYield / D5 / Evidence Archive`, preserve the SHA-256 manifest, and maintain the separate encrypted backup per OD-1.
  3. Record explicitly in the archive note that EXT-01 is an uncertified LP-account inventory input only (capped at `PARTIALLY VERIFIED`), separate from `GY-OPS-RB-05` UNCX screening, `OD-3` sink-ledger approval, and D5 acceptance (`0/9`).

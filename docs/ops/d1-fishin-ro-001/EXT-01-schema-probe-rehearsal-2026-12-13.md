# EXT-01 Supplemental Schema Probe — Dec 13 Rehearsal Evidence

**Status:** BLOCKED — LOCAL PREFLIGHT INCOMPLETE; NO RPC EXECUTED
**Decision:** `D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01`
**Operator:** `sethoshi18`
**Date:** 2026-12-13
**Approved window:** 08:00–08:15 UTC / 16:00–16:15 PHT

## 1. Outcome

The Dec 13 supplemental schema-probe rehearsal did not reach the RPC stage. The operator stopped before the approved window closed because the local runtime/filesystem preflight and evidence metadata write had not been completed.

**No Mainnet JSON-RPC request was sent.** There is no provider response, schema sample, or pagination result from this rehearsal. This record does not establish schema acceptance, pagination correctness, or EXT-01 readiness.

## 2. Evidence directory

The operator created the following fresh local evidence directory at approximately 08:02:03 UTC:

`$HOME/ext01-evidence/D-1-FISHIN-RO-001-EXT-01-SCHEMA-PROBE-01-20261213T080203Z`

The operator later confirmed that the directory existed and contained the `raw/`, `logs/`, and `hashes/` subdirectories.

At the last inspection:
- The one-shot guard file was absent.
- `logs/env-versions.txt` was absent.
- No raw RPC response or hash artifact had been recorded.

The absence of the guard is consistent with the probe not entering the RPC stage; it is not proof of provider-side activity or inactivity.

## 3. Repository and validator checks

The operator-provided Termux output recorded:

- Repository path: `$HOME/grave-indexer`
- Origin: `https://github.com/GraveYield/grave-indexer.git`
- Repository HEAD during the checks: `deafeb2f67efece97b5042e2e660b153aa6d0bbd`
- Node.js: `v26.14.0`
- Pinned validator commit: `6c71621e3423293c2d2ff8c271aa42477e595a94`
- PR #44 merge commit: `deafeb2f67efece97b5042e2e660b153aa6d0bbd`
- Validator SHA-256: `5c42e43e826a352a417e1f36ffd3571d89a2075f4ed9a80e69798333de25339c`

The operator-provided output shows both expected commits passed the `merge-base --is-ancestor` checks, the pinned validator files had no differences against the pinned validator commit, and the computed validator hash matched the expected hash.

These are local repository/validator checks only.

## 4. Incomplete checks and interruption

The runtime/filesystem preflight was not demonstrated as passed. The attempted command invocation was followed by a fresh Termux welcome banner rather than captured preflight output. A subsequent diagnostic showed that the shell environment variables were unset, consistent with a new shell session.

The evidence directory was recovered by restoring its original path variables. The repository/validator checks were then completed successfully. However, the runtime capability checks, filesystem durability checks, and `env-versions.txt` creation were not completed.

## 5. Final classification

**BLOCKED — PRE-RPC LOCAL PREFLIGHT INCOMPLETE.**

- RPC requests dispatched: **0**
- Provider responses received: **0**
- Raw RPC artifacts: **none**
- Schema acceptance demonstrated: **no**
- Pagination behavior demonstrated: **no**
- EXT-01 readiness established: **no**

## 6. Required follow-up

1. Preserve the original local evidence directory and its contents.
2. Do not reset or delete the one-shot guard if one appears.
3. Obtain a new explicit authorization window before attempting the supplemental schema probe.
4. Repeat the complete local preflight and capture its output before any RPC request.
5. Keep the separately authorized Dec 14 full EXT-01 enumeration scope distinct from this rehearsal.

This record documents a stopped rehearsal only. It does not amend, extend, or replace any existing owner authorization.

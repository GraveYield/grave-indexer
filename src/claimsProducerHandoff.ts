// SPDX-License-Identifier: Apache-2.0
//
// D3→D4 claims-artifact handoff (review finding I-06) with the trusted
// producer identity boundary (P125-01, consolidated remediation).
//
// A GitHub Actions dispatch starts a FRESH runner: a bare artifact_path
// input cannot transfer the Rust producer's artifact to the publication
// runner, and an arbitrary local path is never proof of producer origin.
// This module implements the concrete, verifiable handoff:
//
//   1. resolve the PRODUCER RUN by explicit, validated run ID and bind it
//      to the EXPECTED PRODUCER IDENTITY (P125-01): the run must belong to
//      the PINNED producer repository (both `repository` and
//      `head_repository` — a fork fails closed), the PINNED trusted branch
//      (main), and the PINNED producer workflow — verified through the
//      run's immutable numeric `workflow_id` resolved via the workflows
//      API and the run's workflow `path` parsed STRICTLY as
//      `<file>@<ref>` (the real API representation, e.g.
//      `.github/workflows/claims-snapshot.yml@refs/heads/main`), never
//      from the mutable display name alone,
//   2. require the run to be completed+successful and its head_sha to
//      equal the publication's source commit (provenance binding),
//   3. retrieve the NAMED artifact from THAT EXACT run via the
//      authenticated Actions artifacts API, rejecting missing, expired,
//      ambiguous, OVERSIZED, or run-mismatched artifacts — the artifact
//      record's GitHub-authoritative `workflow_run` binding must name the
//      SAME run and the SAME head commit, and is required to EXIST
//      (absent binding metadata fails closed),
//   4. download the artifact zip (independently streamed under the size
//      cap), verify its byte length against the API record, unpack the
//      exact `claims-artifact.json` entry, and verify its CRC32,
//   5. run the full claims-grade byte verification (strict schema,
//      provenance digests, Merkle integrity, pool identity) BEFORE any
//      publication side effect.
//
// P125-01 trust-boundary note: a run's head SHA proves WHAT was built,
// not WHO built it — a fork or feature branch of the same commit is a
// different trust context. Every identity check below therefore reads
// GitHub-AUTHORITATIVE API response data only (never caller-supplied
// metadata alone), and WHERE THE API DOES NOT EXPOSE SUFFICIENT
// EVIDENCE the handoff FAILS CLOSED rather than assuming trust. Branch
// protection / rulesets on the producer repository remain OWNER-configured
// controls that code cannot enforce (see docs/CLAIMS_PUBLICATION.md).
//
// This module performs READ-ONLY GitHub API calls (GET only) and never
// logs or returns the token. Publication side effects (draft release,
// assets, tag objects, stable ref) happen ONLY after every check passes.
//
// Honest scope note (see docs/CLAIMS_PUBLICATION.md § D3→D4 handoff): the
// producer side of this handoff — the graveyield-protocol
// `claims-snapshot.yml` workflow added by protocol PR #125 — exists, but
// as of this remediation it has NEVER been dispatched and no
// claims-grade artifact exists yet. No simulated fixture substitutes for
// that missing dependency.

import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { verifyClaimsArtifactBytes } from "./claimsArtifact.js";

/** The single artifact file the Rust producer seals (claimed name). */
export const CLAIMS_PRODUCER_ARTIFACT_NAME = "claims-artifact.json";

/**
 * R4: the governed sink-ledger transport. When the claims artifact contains
 * governed sink exclusions, the EXACT ledger bytes the producer ran with
 * are retrieved from the SAME validated producer run under this artifact
 * name (uploaded by claims-snapshot.yml alongside the claims artifact) and
 * authenticated by a SHA-256 digest match against the artifact's provenance
 * `sink_ledger.input_sha256`. The production publication gate receives
 * exactly these bytes — there is no CLI flag or environment variable for
 * the ledger and therefore no bypass.
 */
export const CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME = "sink-ledger.json";

/** Governed sink-ledger bytes are bounded (a ledger is a small JSON doc). */
export const MAX_SINK_LEDGER_BYTES = 1024 * 1024;

/**
 * The TRUSTED PRODUCER REPOSITORY (P125-01). Enforced by the consumer:
 * a caller-supplied repo argument that disagrees is rejected before any
 * network call — the verifier never asks the caller which repo to trust.
 */
export const TRUSTED_CLAIMS_PRODUCER_REPO = "GraveYield/graveyield-protocol";

/** Kept for backwards compatibility of the CLI default; identical value. */
export const DEFAULT_CLAIMS_PRODUCER_REPO = TRUSTED_CLAIMS_PRODUCER_REPO;

/**
 * The TRUSTED PRODUCER BRANCH (P125-01). The producer run must have been
 * executed against this branch — taken from the run's GitHub-authoritative
 * `head_branch`, never from caller input.
 */
export const TRUSTED_CLAIMS_PRODUCER_BRANCH = "main";

/**
 * The TRUSTED PRODUCER WORKFLOW PATH (P125-01). Identity anchor: the run
 * is bound to this exact workflow FILE through its immutable numeric
 * `workflow_id` (resolved via the workflows API) and the file part of its
 * `path` field. A workflow display name is NOT identity — two workflows
 * can share one.
 */
export const TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH = ".github/workflows/claims-snapshot.yml";

/**
 * The display name the trusted workflow pins (`name:` in
 * claims-snapshot.yml). Kept in lock-step with the producer workflow by
 * tests on both sides; checked against the REGISTRY record's
 * GitHub-authoritative `name`, never against the run's caller-pinned
 * expectation alone.
 */
export const TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME = "grave-snapshotter-cli";

/**
 * The trusted workflow-run `path` REF representations (P125-01). GitHub
 * records a run's workflow file as `<file>@<ref>`; the trusted branch is
 * accepted ONLY in these exact ref forms — `refs/heads/main` (the
 * canonical API representation) or its exact `main` shorthand. Any other
 * ref (feature branch, tag, PR ref) fails closed.
 */
const TRUSTED_WORKFLOW_RUN_REFS = /* @__PURE__ */ new Set(["refs/heads/main", "main"]);

/** The producer identity every claims artifact must be published under. */
export const PINNED_CLAIMS_PRODUCER_IDENTITY = "grave-snapshotter-cli";

/** API JSON responses are bounded — a huge/lying body is rejected. */
export const MAX_HANDOFF_JSON_BYTES = 1024 * 1024;
/** Artifact zips are bounded at 64 MiB (the claims artifact is ~hundreds of KB). */
export const MAX_HANDOFF_ZIP_BYTES = 64 * 1024 * 1024;

export class ClaimsProducerHandoffError extends Error {
  constructor(message: string) {
    super(`claims handoff: ${message}`);
    this.name = "ClaimsProducerHandoffError";
  }
}

/**
 * Strict producer-run-ID parse: decimal digits only, ≥ 1, and a JS safe
 * integer. GitHub run IDs are u64; values beyond Number.MAX_SAFE_INTEGER
 * cannot be addressed by this module and are refused explicitly (the
 * caller must then resolve the run by another identifier).
 */
export function parseProducerRunId(text: string): number {
  if (!/^[0-9]+$/.test(text)) {
    throw new ClaimsProducerHandoffError(`producer run id must be a decimal run number (got ${JSON.stringify(text)})`);
  }
  const id = Number(text);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new ClaimsProducerHandoffError(
      `producer run id ${text} is not a representable run number (safe-integer subset enforced)`,
    );
  }
  return id;
}

/**
 * STRICT parse of the workflow-run API's `path` field (P125-01). The real
 * GitHub API represents it as `<file>@<ref>` — e.g.
 * `.github/workflows/claims-snapshot.yml@refs/heads/main` or, for some
 * event/record shapes, `...@main`. Parsing is exact: exactly one file
 * part and one ref part, both non-empty; no substring or prefix
 * matching. A bare file path without the `@ref` suffix returns
 * `{ file, ref: null }` so callers that accept bare REST paths can still
 * enforce `head_branch === "main"` independently. Returns null for any
 * malformed value (empty file/ref or multiple `@` separators).
 */
export function parseWorkflowRunPath(value: unknown): { file: string; ref: string | null } | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const at = value.indexOf("@");
  if (at < 0) return { file: value, ref: null };
  if (at === 0 || at === value.length - 1) return null;
  const file = value.slice(0, at);
  const ref = value.slice(at + 1);
  if (file.length === 0 || ref.length === 0 || file.includes("@") || ref.includes("@")) return null;
  return { file, ref };
}

/** The operator-pinned expectations a producer run must satisfy. */
export interface ClaimsProducerExpectations {
  /**
   * Repository owning the producer run. NOT trusted as-is: the consumer
   * enforces that this equals TRUSTED_CLAIMS_PRODUCER_REPO and rejects
   * any other value before any network call (P125-01).
   */
  producerRepo: string;
  /** The exact producer run ID (validated decimal, safe-integer subset). */
  producerRunId: number;
  /**
   * The expected producer workflow identity (workflow `name`). This is a
   * DECLARATION only — it must equal the consumer's pinned
   * TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME, and the ACTUAL identity check
   * is performed against GitHub-authoritative registry data (immutable
   * workflow ID + path), never against this string. A caller cannot
   * point the check at a different workflow by changing it.
   */
  producerWorkflowName: string;
  /** The exact artifact name to retrieve (default CLAIMS_PRODUCER_ARTIFACT_NAME). */
  artifactName: string;
  /** 40-hex commit the publication is for; must equal the run's head_sha. */
  sourceCommit: string;
  /**
   * The producer identity the publication will record; must equal the
   * pinned producer identity (an operator cannot publish under a
   * different identity than the pinned one).
   */
  producerIdentity: string;
  /** Optional pool identity the artifact must match (strict check). */
  expectedPool?: string | undefined;
  /** Optional lp mint the artifact must match (strict check). */
  expectedLpMint?: string | undefined;
  /** Optional AMM program id the artifact must match (strict check). */
  expectedAmmProgramId?: string | undefined;
}

/**
 * The GitHub-authoritative trusted-producer evidence the handoff
 * validated before accepting the artifact (P125-01): every value below
 * was read from GitHub API responses and bound to the pinned trust
 * anchors — it is the audit trail of WHO produced the artifact. The
 * publication path persists this evidence VERBATIM in the immutable
 * publication manifest — it must never be replaced by caller
 * declarations, environment variables, or any other untrusted source.
 */
export interface TrustedProducerEvidence {
  /** The pinned producer repository the run was bound to (run.repository.full_name). */
  repo: string;
  /** The GitHub-authoritative source (head) repository (run.head_repository.full_name) — fork context was rejected. */
  headRepo: string;
  /** The GitHub-authoritative head branch (=== the pinned trusted branch). */
  branch: string;
  /** The file part of the run's workflow path (=== the pinned path). */
  workflowPath: string;
  /** The validated ref part of the run's workflow path (main / refs/heads/main). */
  workflowRef: string;
  /** The immutable numeric workflow id (run.workflow_id === registry id). */
  workflowId: number;
  /** The GitHub-authoritative registry workflow name (=== the pinned name). */
  workflowName: string;
  /** The producer run id the artifact was bound to. */
  runId: number;
  /** The validated run head commit (=== expectations.sourceCommit). */
  sourceSha: string;
}

/**
 * The verified handoff result (I-06 + P125-01).
 *
 * P125-01 (R1-02): every instance returned by `fetchVerifiedClaimsArtifact()`
 * is a VERIFIER-ISSUED, SEALED result — the top-level object and the nested
 * `trustedProducer` provenance record are runtime-deep-frozen immediately
 * after successful GitHub-authoritative verification, and the exact object
 * is registered in a module-private verifier-issued identity set. Any other
 * object (a forged lookalike, a spread/structured clone, a
 * serialized/deserialized copy) is NOT verifier-issued and is refused at
 * the publication boundary by `assertVerifierIssuedClaimsHandoff()` — no
 * matter how faithfully its fields were copied.
 *
 * The `bytes` Uint8Array VIEW is deliberately not passed to Object.freeze()
 * (freezing a non-empty typed array throws in Node.js); its ownership
 * boundary is enforced by the frozen `artifactSha256Hex` digest plus the
 * byte re-verification inside `assertVerifierIssuedClaimsHandoff()`, and
 * the publication sequence snapshots its OWN defensive copy before any
 * validation or write — so no retained alias can diverge the published
 * bytes from the verified bytes.
 */
export interface ClaimsProducerHandoffResult {
  /** The verified artifact bytes (claims-grade, identity-checked). */
  bytes: Uint8Array;
  /** The producer run's head commit (=== expectations.sourceCommit). */
  runHeadSha: string;
  /** The Actions artifact database ID that the bytes were retrieved from. */
  artifactId: number;
  /** The artifact name (=== expectations.artifactName). */
  artifactName: string;
  /** The ACTUAL downloaded zip byte length (=== the API-recorded size). */
  artifactZipByteLength: number;
  /** sha256 of the verified bytes (hex). */
  artifactSha256Hex: string;
  /**
   * R4: the EXACT governed sink-ledger bytes retrieved from the SAME
   * validated producer run — present IFF the artifact contains governed
   * sink exclusions (provenance entry_count > 0), digest-bound to the
   * artifact's provenance input_sha256, and supplied to the mandatory
   * publication revalidation gate as-is. `null` for a no-sink artifact
   * (the explicit valid no-sink path).
   */
  sinkLedgerBytes: Uint8Array | null;
  /** sha256 of the ledger bytes (hex), when present; else null. */
  sinkLedgerSha256Hex: string | null;
  /** The trusted-producer identity evidence (P125-01) — see above. */
  trustedProducer: TrustedProducerEvidence;
}

async function readCapped(res: Response, cap: number, what: string): Promise<Uint8Array> {
  const headerLen = Number(res.headers.get("content-length") ?? "0");
  if (Number.isFinite(headerLen) && headerLen > cap) {
    throw new ClaimsProducerHandoffError(`${what} response too large (${headerLen} > ${cap} bytes cap)`);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new ClaimsProducerHandoffError(`${what} response has no body`);
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > cap) throw new ClaimsProducerHandoffError(`${what} response exceeded the ${cap}-byte cap`);
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

async function fetchJson<T>(fetchImpl: typeof fetch, url: string, token: string, what: string): Promise<T> {
  const res = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (res.status === 404) throw new ClaimsProducerHandoffError(`${what} not found (HTTP 404)`);
  if (!res.ok) throw new ClaimsProducerHandoffError(`${what} request failed (HTTP ${res.status})`);
  const bytes = await readCapped(res, MAX_HANDOFF_JSON_BYTES, what);
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    throw new ClaimsProducerHandoffError(`${what} response is not valid JSON`);
  }
  return parsed as T;
}

// ── minimal ZIP reader (no dependencies; stored + deflate entries only) ──

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const t = CRC32_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0;
    c = t ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function u16le(b: Uint8Array, off: number): number {
  return (b[off] ?? 0) | ((b[off + 1] ?? 0) << 8);
}
function u32le(b: Uint8Array, off: number): number {
  return ((b[off] ?? 0) | ((b[off + 1] ?? 0) << 8) | ((b[off + 2] ?? 0) << 16) | ((b[off + 3] ?? 0) << 24)) >>> 0;
}

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

/**
 * Minimal ZIP central-directory reader. Refuses entries beyond the cap,
 * unsupported compression methods, and CRC mismatches (artifact corruption).
 */
export function readZipEntry(zip: Uint8Array, entryName: string, capBytes: number): ZipEntry {
  // Locate the End-Of-Central-Directory record (scan the last 64 KiB).
  const minEocd = Math.max(0, zip.length - 65_536 - 22);
  let eocd = -1;
  for (let i = zip.length - 22; i >= minEocd; i--) {
    if (u32le(zip, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ClaimsProducerHandoffError("artifact download is not a valid zip archive (no EOCD record)");
  const entryCount = u16le(zip, eocd + 10);
  let cdOffset = u32le(zip, eocd + 16);
  const decoder = new TextDecoder();
  for (let i = 0; i < entryCount; i++) {
    if (cdOffset + 46 > zip.length || u32le(zip, cdOffset) !== 0x02014b50) {
      throw new ClaimsProducerHandoffError("artifact zip has a corrupt central directory");
    }
    const method = u16le(zip, cdOffset + 10);
    const crc = u32le(zip, cdOffset + 16);
    const compressedSize = u32le(zip, cdOffset + 20);
    const uncompressedSize = u32le(zip, cdOffset + 24);
    const nameLen = u16le(zip, cdOffset + 28);
    const extraLen = u16le(zip, cdOffset + 30);
    const commentLen = u16le(zip, cdOffset + 32);
    const localOffset = u32le(zip, cdOffset + 42);
    const name = decoder.decode(zip.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    const nextCd = cdOffset + 46 + nameLen + extraLen + commentLen;
    if (name === entryName || name.endsWith(`/${entryName}`)) {
      // Read the LOCAL header to find the data start.
      if (localOffset + 30 > zip.length || u32le(zip, localOffset) !== 0x04034b50) {
        throw new ClaimsProducerHandoffError("artifact zip has a corrupt local header");
      }
      const lNameLen = u16le(zip, localOffset + 26);
      const lExtraLen = u16le(zip, localOffset + 28);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      if (uncompressedSize > capBytes) {
        throw new ClaimsProducerHandoffError(`artifact entry declared size exceeds the ${capBytes}-byte cap`);
      }
      const data = zip.subarray(dataStart, dataStart + compressedSize);
      let bytes: Uint8Array;
      if (method === 0) {
        if (data.byteLength > capBytes) {
          throw new ClaimsProducerHandoffError(`artifact entry exceeds the ${capBytes}-byte cap`);
        }
        bytes = Uint8Array.from(data);
      } else if (method === 8) {
        // Bounded deflate-raw decompression: prevent zip-bomb memory exhaustion.
        try {
          bytes = Uint8Array.from(inflateRawSync(Buffer.from(data), { maxOutputLength: capBytes }));
        } catch (err) {
          const code = (err as NodeJS.ErrnoException | null)?.code;
          if (code === "ERR_BUFFER_TOO_LARGE") {
            throw new ClaimsProducerHandoffError(`artifact entry exceeds the ${capBytes}-byte cap`);
          }
          throw err;
        }
      } else {
        throw new ClaimsProducerHandoffError(`artifact zip entry uses unsupported compression method ${method}`);
      }
      if (bytes.byteLength > capBytes) {
        throw new ClaimsProducerHandoffError(`artifact entry exceeds the ${capBytes}-byte cap`);
      }
      if (crc32(bytes) !== crc) {
        throw new ClaimsProducerHandoffError("artifact zip entry failed its CRC32 check (corrupted or tampered download)");
      }
      return { name, bytes };
    }
    cdOffset = nextCd;
  }
  throw new ClaimsProducerHandoffError(`artifact zip does not contain the expected ${JSON.stringify(entryName)} entry`);
}

interface ActionsRun {
  name?: unknown;
  status?: unknown;
  conclusion?: unknown;
  head_sha?: unknown;
  /** GitHub-authoritative branch the run was executed against (P125-01). */
  head_branch?: unknown;
  /** Immutable numeric workflow identifier — binds the run to a definition. */
  workflow_id?: unknown;
  /**
   * Workflow file path GitHub recorded for the run, in the real API
   * representation `<file>@<ref>` (e.g.
   * `.github/workflows/claims-snapshot.yml@refs/heads/main`).
   */
  path?: unknown;
  /** The repo the run was built FROM (a fork here fails closed). */
  head_repository?: { full_name?: unknown } | null;
  /** The repo the run LIVES IN (must be the pinned producer repo). */
  repository?: { full_name?: unknown } | null;
}

/** The authoritative workflow-registry record behind a run's workflow_id. */
interface WorkflowRecord {
  id?: unknown;
  name?: unknown;
  path?: unknown;
  state?: unknown;
}

interface ActionsArtifact {
  id?: unknown;
  name?: unknown;
  expired?: unknown;
  size_in_bytes?: unknown;
  /**
   * GitHub-authoritative run binding for the artifact. A real artifact
   * record always carries it; its absence is treated as insufficient
   * identity evidence and rejected (fail closed).
   */
  workflow_run?: { id?: unknown; head_sha?: unknown; head_branch?: unknown; workflow_id?: unknown } | null;
}

// ── P125-01 (R1-02): verifier-issued handoff identity ─────────────────────────

/**
 * P125-01 (R1-02 closure; R1-03 isolation): the TRUSTED VERIFICATION FETCH
 * BINDING.
 *
 * Production verification is bound ONCE, at module load, to the runtime's
 * real GitHub-capable fetch implementation. The production verifier
 * (`fetchVerifiedClaimsArtifact` / `publishVerifiedProducerArtifact`) uses
 * THIS binding — never a caller-supplied transport, and never the current
 * value of `globalThis.fetch` (a later monkey-patch of the global cannot
 * redirect it). This is the trusted verification boundary: a
 * verifier-issued handoff (a `VERIFIER_ISSUED_CLAIMS_HANDOFFS` member) can
 * only be minted against REAL GitHub API responses.
 *
 * P125-01 (R1-03) — TEST VERIFICATION vs PRODUCTION AUTHENTICITY: the
 * former test-harness seam exports
 * (`fetchVerifiedClaimsArtifactViaTestHarness` /
 * `publishVerifiedProducerArtifactViaTestHarness`) are GONE from this
 * module and from the whole production surface. They were the one remaining
 * route by which a caller-controlled transport could mint a handoff into
 * THIS production authenticity registry — i.e. fabricated-but-internally-
 * consistent data could obtain production-grade authentication. The
 * verification engine is now exposed ONLY in its non-authenticating form
 * (`verifyClaimsArtifactAgainstControlledTransport`), which performs every
 * GitHub-authoritative check but NEVER registers its result: registration
 * into `VERIFIER_ISSUED_CLAIMS_HANDOFFS` happens in exactly two places in
 * this module — the REAL_GITHUB_FETCH-bound production verifier and the
 * REAL_GITHUB_FETCH-bound production composition — and nowhere else. The
 * offline test harness lives in `test/claimsHandoffTestHarness.ts`, outside
 * the production build (tsconfig `rootDir: src` — production code cannot
 * import it) and outside every production entry point.
 */
const REAL_GITHUB_FETCH: typeof fetch = fetch;

/**
 * The MODULE-PRIVATE registry of handoff results issued by THIS verifier.
 * `fetchVerifiedClaimsArtifact()` registers exactly the sealed object it
 * returns, immediately after deep-freezing it — and nothing else can ever
 * register: the set is module-private and NO registration API is exported
 * (there is no brand value, marker property, or exported constructor a
 * caller could abuse to mint authenticity).
 *
 * A handoff that was cloned, spread, structured-cloned, or
 * serialized/deserialized is a DIFFERENT object and is not in this set, so
 * it cannot pass `assertVerifierIssuedClaimsHandoff()`. A WeakSet is used
 * so issued results never leak.
 */
const VERIFIER_ISSUED_CLAIMS_HANDOFFS = new WeakSet<object>();

/**
 * P125-01 (R1-02): seal a freshly verified handoff result — deep-freeze the
 * plain-data identity (top-level scalars + nested `trustedProducer` record)
 * and register the exact object as verifier-issued. TypeScript `readonly`
 * declarations alone are NOT runtime immutability; Object.freeze() makes
 * any later property assignment throw in strict mode (ESM) and can never
 * change the recorded identity. The artifact `bytes` typed-array VIEW is
 * deliberately NOT frozen (Object.freeze on a non-empty typed array throws
 * in Node.js); its integrity is anchored by the FROZEN `artifactSha256Hex`
 * digest and re-verified at every publication boundary.
 */
function sealVerifiedClaimsHandoff(result: ClaimsProducerHandoffResult): ClaimsProducerHandoffResult {
  Object.freeze(result.trustedProducer);
  Object.freeze(result);
  VERIFIER_ISSUED_CLAIMS_HANDOFFS.add(result);
  return result;
}

/**
 * P125-01 (R1-02): the publication-boundary authenticity gate. Throws
 * unless `handoff` is the EXACT sealed, verifier-issued object returned by
 * `fetchVerifiedClaimsArtifact()`, still carrying its immutability
 * invariant, and whose exposed artifact bytes STILL hash to the digest
 * recorded at verification time (post-verification byte mutation through
 * any retained alias is refused here, before any publication side effect).
 *
 * This is enforced at runtime against a module-private verifier-issued
 * identity — NOT against a public marker, boolean flag, symbol, or nominal
 * type: callers cannot forge, clone, spread, structured-clone, or
 * deserialize their way past this gate.
 */
export function assertVerifierIssuedClaimsHandoff(handoff: unknown): void {
  if (typeof handoff !== "object" || handoff === null || Array.isArray(handoff)) {
    throw new ClaimsProducerHandoffError(
      "the publication input carries no verified handoff result — publication refuses without VERIFIED producer provenance (P125-01 R1-02)",
    );
  }
  if (!VERIFIER_ISSUED_CLAIMS_HANDOFFS.has(handoff)) {
    throw new ClaimsProducerHandoffError(
      "the verified handoff is NOT verifier-issued: only the exact object returned by fetchVerifiedClaimsArtifact() may enter the publication path — forged, hand-constructed, cloned, spread, structured-cloned, or serialized/deserialized handoff objects are refused (P125-01 R1-02)",
    );
  }
  const h = handoff as ClaimsProducerHandoffResult;
  if (!Object.isFrozen(h) || !Object.isFrozen(h.trustedProducer)) {
    throw new ClaimsProducerHandoffError(
      "the verifier-issued handoff is no longer sealed (immutability invariant violated) — refusing (P125-01 R1-02)",
    );
  }
  if (!(h.bytes instanceof Uint8Array)) {
    throw new ClaimsProducerHandoffError(
      "the verifier-issued handoff's artifact bytes are missing — refusing (P125-01 R1-02)",
    );
  }
  const hex = createHash("sha256").update(h.bytes).digest("hex");
  if (hex !== h.artifactSha256Hex) {
    throw new ClaimsProducerHandoffError(
      `the handoff's artifact bytes no longer match the digest recorded at verification time (sha256 ${hex} != verified ${h.artifactSha256Hex}) — post-verification byte mutation through a retained alias is refused (P125-01 R1-02)`,
    );
  }
  // R4: the same mutation guard applies to the governed sink-ledger bytes —
  // a ledger substituted or mutated after verification can never enter the
  // publication path.
  if (h.sinkLedgerBytes !== null) {
    if (!(h.sinkLedgerBytes instanceof Uint8Array) || h.sinkLedgerSha256Hex === null) {
      throw new ClaimsProducerHandoffError(
        "the verifier-issued handoff's governed sink-ledger bytes are missing or unbound — refusing (R4)",
      );
    }
    const ledgerHex = createHash("sha256").update(h.sinkLedgerBytes).digest("hex");
    if (ledgerHex !== h.sinkLedgerSha256Hex) {
      throw new ClaimsProducerHandoffError(
        `the handoff's governed sink-ledger bytes no longer match the digest recorded at verification time (sha256 ${ledgerHex} != verified ${h.sinkLedgerSha256Hex}) — post-verification ledger substitution is refused (R4)`,
      );
    }
  } else if (h.sinkLedgerSha256Hex !== null) {
    throw new ClaimsProducerHandoffError(
      "the verifier-issued handoff records a sink-ledger digest without ledger bytes — refusing (R4)",
    );
  }
}

// ── Run-artifact retrieval (shared by the claims artifact and the
// governed sink-ledger transport — R4) ────────────────────────────────────────

/**
 * Retrieve ONE named artifact from the ALREADY-VALIDATED producer run with
 * the full identity discipline: single name match, non-expired, size-capped
 * BEFORE download, GitHub-authoritative `workflow_run` binding to the exact
 * run (id + head commit; branch/workflow agreement where exposed), bounded
 * zip download matching the API-recorded size, CRC-checked entry unpack.
 * Used for the claims artifact AND (R4) for the governed sink-ledger bytes
 * — the ledger is authenticated by the SAME run-binding machinery plus a
 * digest match against the artifact's provenance (applied by the caller).
 */
async function retrieveRunArtifact(
  opts: {
    fetchImpl: typeof fetch;
    base: string;
    token: string;
    runId: number;
    runHeadSha: string;
    runWorkflowId: number;
    trustedBranch: string;
    what: string;
    artifactName: string;
    entryCapBytes: number;
  },
): Promise<{ artifactId: number; zipByteLength: number; entryBytes: Uint8Array }> {
  const { fetchImpl, base, token, what, artifactName, entryCapBytes } = opts;
  const list = await fetchJson<{ total_count?: unknown; artifacts?: ActionsArtifact[] }>(
    fetchImpl,
    `${base}/actions/runs/${opts.runId}/artifacts?per_page=100`,
    token,
    `${what} run artifacts`,
  );
  const artifacts: ActionsArtifact[] = Array.isArray(list.artifacts) ? list.artifacts : [];
  const matching = artifacts.filter((a) => a.name === artifactName);
  if (matching.length === 0) {
    throw new ClaimsProducerHandoffError(
      `producer run ${opts.runId} has NO artifact named ${JSON.stringify(artifactName)} — the producer side must upload it (missing artifact; see docs/CLAIMS_PUBLICATION.md)`,
    );
  }
  if (matching.length > 1) {
    throw new ClaimsProducerHandoffError(
      `producer run ${opts.runId} has ${matching.length} artifacts named ${JSON.stringify(artifactName)} — AMBIGUOUS, refusing`,
    );
  }
  const artifact: ActionsArtifact = matching[0] ?? {};
  const artifactId = typeof artifact.id === "number" && Number.isSafeInteger(artifact.id) && artifact.id > 0 ? artifact.id : null;
  if (artifactId === null) {
    throw new ClaimsProducerHandoffError(`${what} artifact record has no usable numeric id`);
  }
  if (artifact.expired === true) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} (${JSON.stringify(artifactName)}) is EXPIRED — re-run the producer; expired artifacts are never used`,
    );
  }
  const sizeInBytes = typeof artifact.size_in_bytes === "number" && Number.isSafeInteger(artifact.size_in_bytes) ? artifact.size_in_bytes : null;
  if (sizeInBytes === null || sizeInBytes <= 0) {
    throw new ClaimsProducerHandoffError(`producer artifact ${artifactId} has no usable size_in_bytes record`);
  }
  // Configured size limit: refuse BEFORE any download work (P125-01).
  if (sizeInBytes > MAX_HANDOFF_ZIP_BYTES) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} size ${sizeInBytes} exceeds the configured ${MAX_HANDOFF_ZIP_BYTES}-byte artifact size limit — refusing BEFORE download (P125-01)`,
    );
  }
  // The artifact must BELONG to the exact validated producer run
  // (GitHub-authoritative `workflow_run` binding; absence fails closed).
  if (typeof artifact.workflow_run?.id !== "number" || !Number.isSafeInteger(artifact.workflow_run.id)) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} record is missing its workflow_run run binding — missing artifact-to-run identity metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (artifact.workflow_run.id !== opts.runId) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} belongs to run ${artifact.workflow_run.id}, not the validated producer run ${opts.runId} — ARTIFACT/FROM-ANOTHER-RUN (P125-01)`,
    );
  }
  if (typeof artifact.workflow_run.head_sha !== "string" || artifact.workflow_run.head_sha.length === 0) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} record is missing its workflow_run head commit — missing artifact-to-run identity metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (artifact.workflow_run.head_sha !== opts.runHeadSha) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} run binding head commit ${JSON.stringify(artifact.workflow_run.head_sha)} differs from the validated producer run head commit ${JSON.stringify(opts.runHeadSha)} — ARTIFACT/FROM-ANOTHER-RUN (P125-01)`,
    );
  }
  if (typeof artifact.workflow_run.head_branch === "string" && artifact.workflow_run.head_branch !== opts.trustedBranch) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} run binding branch ${JSON.stringify(artifact.workflow_run.head_branch)} is not the trusted branch ${JSON.stringify(opts.trustedBranch)} — ARTIFACT/FROM-ANOTHER-RUN (P125-01)`,
    );
  }
  if (typeof artifact.workflow_run.workflow_id === "number" && artifact.workflow_run.workflow_id !== opts.runWorkflowId) {
    throw new ClaimsProducerHandoffError(
      `producer artifact ${artifactId} run binding workflow id ${artifact.workflow_run.workflow_id} differs from the validated producer workflow id ${opts.runWorkflowId} — ARTIFACT/FROM-ANOTHER-RUN (P125-01)`,
    );
  }

  // Bounded download (follows at most one redirect; the streamed read is
  // capped INDEPENDENTLY of the API-recorded size).
  const zipUrl = `${base}/actions/artifacts/${artifactId}/zip`;
  const zipRes = await fetchImpl(zipUrl, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    redirect: "manual",
  });
  let zipBytes: Uint8Array;
  if (zipRes.status >= 300 && zipRes.status < 400) {
    const loc = zipRes.headers.get("location");
    if (!loc) throw new ClaimsProducerHandoffError("artifact download redirect has no Location header");
    const dl = await fetchImpl(loc, { redirect: "follow" });
    if (!dl.ok) throw new ClaimsProducerHandoffError(`artifact download failed (HTTP ${dl.status})`);
    zipBytes = await readCapped(dl, Math.min(MAX_HANDOFF_ZIP_BYTES, sizeInBytes), `${what} zip`);
  } else if (zipRes.ok) {
    zipBytes = await readCapped(zipRes, Math.min(MAX_HANDOFF_ZIP_BYTES, sizeInBytes), `${what} zip`);
  } else {
    throw new ClaimsProducerHandoffError(`artifact download failed (HTTP ${zipRes.status}) — artifact may be unavailable`);
  }
  // Digest/byte-length check: the downloaded zip must match the API record.
  if (zipBytes.byteLength !== sizeInBytes) {
    throw new ClaimsProducerHandoffError(
      `artifact zip byte length ${zipBytes.byteLength} != producer-run record ${sizeInBytes} — DIGEST/BYTE-LENGTH MISMATCH, refusing`,
    );
  }
  // CRC-checked unpack of the exact expected entry.
  const entry = readZipEntry(zipBytes, artifactName, entryCapBytes);
  return { artifactId, zipByteLength: zipBytes.byteLength, entryBytes: entry.bytes };
}

/**
 * The verification engine (P125-01). Performs every GitHub-authoritative
 * check (READ-ONLY, GET requests only, fail-closed, token never logged)
 * against the transport it is given, and — only when every check passes —
 * returns the SEALED (deep-frozen metadata) result.
 *
 * P125-01 (R1-03): the engine NEVER registers its result in the
 * production authenticity registry. It is transport-parameterized, so any
 * caller-supplied transport — including a fabricated one — must be unable
 * to mint publication authenticity: registration happens ONLY in the
 * REAL_GITHUB_FETCH-bound production route below. The engine is reachable
 * from outside this module ONLY through
 * `verifyClaimsArtifactAgainstControlledTransport`, whose results are
 * therefore permanently non-authenticating (adversarially regression-
 * tested: refused by `assertVerifierIssuedClaimsHandoff()` and by
 * `runClaimsPublicationSequence()` with zero publication side effects).
 */
async function verifyClaimsArtifactWith(
  opts: { token: string; expectations: ClaimsProducerExpectations },
  fetchImpl: typeof fetch,
): Promise<ClaimsProducerHandoffResult> {
  const { token, expectations } = opts;
  const e = expectations;

  // ── local input validation (before ANY network call) ──
  if (typeof token !== "string" || token.length === 0) {
    throw new ClaimsProducerHandoffError("a GitHub token is required for the producer-run handoff");
  }
  if (!Number.isSafeInteger(e.producerRunId) || e.producerRunId < 1) {
    throw new ClaimsProducerHandoffError(`producer run id must be a positive safe integer (got ${String(e.producerRunId)})`);
  }
  // P125-01: the trusted producer repository is enforced by the consumer.
  // A caller-supplied repo that disagrees is rejected here — the verifier
  // never asks the caller which repository to trust.
  if (e.producerRepo !== TRUSTED_CLAIMS_PRODUCER_REPO) {
    throw new ClaimsProducerHandoffError(
      `producer repo ${JSON.stringify(e.producerRepo)} is not the trusted producer repository ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_REPO)} — refusing to verify a run outside the trusted producer (P125-01)`,
    );
  }
  if (typeof e.producerWorkflowName !== "string" || e.producerWorkflowName.length === 0) {
    throw new ClaimsProducerHandoffError("the expected producer workflow identity must be pinned (non-empty)");
  }
  // P125-01: the caller-declared workflow name is only a lock-step
  // declaration; it may not point the check at a different workflow.
  if (e.producerWorkflowName !== TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME) {
    throw new ClaimsProducerHandoffError(
      `declared producer workflow name ${JSON.stringify(e.producerWorkflowName)} does not match the consumer's pinned producer workflow ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_WORKFLOW_NAME)} (P125-01)`,
    );
  }
  if (typeof e.artifactName !== "string" || e.artifactName.length === 0) {
    throw new ClaimsProducerHandoffError("the expected artifact name must be non-empty");
  }
  if (!/^[0-9a-f]{40}$/.test(e.sourceCommit)) {
    throw new ClaimsProducerHandoffError(`sourceCommit must be a 40-hex Git commit SHA (got ${JSON.stringify(e.sourceCommit)})`);
  }
  if (typeof e.producerIdentity !== "string" || e.producerIdentity.length === 0) {
    throw new ClaimsProducerHandoffError("producerIdentity must be a non-empty string");
  }
  if (e.producerIdentity !== PINNED_CLAIMS_PRODUCER_IDENTITY) {
    // Producer identity mismatch: the publication may not run under an
    // identity other than the pinned Rust producer.
    throw new ClaimsProducerHandoffError(
      `producer identity ${JSON.stringify(e.producerIdentity)} does not match the pinned producer identity ${JSON.stringify(PINNED_CLAIMS_PRODUCER_IDENTITY)} — refusing publication`,
    );
  }

  const base = `https://api.github.com/repos/${TRUSTED_CLAIMS_PRODUCER_REPO}`;

  // ── 1. resolve + validate the producer run (P125-01 identity) ──
  const run = await fetchJson<ActionsRun>(fetchImpl, `${base}/actions/runs/${e.producerRunId}`, token, "producer run");
  if (run.status !== "completed") {
    throw new ClaimsProducerHandoffError(`producer run ${e.producerRunId} is not completed (status ${JSON.stringify(String(run.status))})`);
  }
  if (run.conclusion !== "success") {
    throw new ClaimsProducerHandoffError(`producer run ${e.producerRunId} did not succeed (conclusion ${JSON.stringify(String(run.conclusion))})`);
  }
  if (typeof run.head_sha !== "string" || run.head_sha !== e.sourceCommit) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} head commit ${JSON.stringify(String(run.head_sha))} does not match the publication source commit ${JSON.stringify(e.sourceCommit)} — provenance mismatch`,
    );
  }
  // P125-01: bind the run to the pinned producer workflow — immutable
  // numeric workflow ID first, then the workflow path GitHub recorded for
  // the run (STRICTLY parsed as `<file>@<ref>`). A run that shares the
  // display name but was produced by a different workflow file, a
  // different ref, or a fixture-shaped path without a ref is rejected.
  if (typeof run.workflow_id !== "number" || !Number.isSafeInteger(run.workflow_id) || run.workflow_id < 1) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} is missing its workflow_id — missing workflow identity metadata, refusing (fail closed) (P125-01)`,
    );
  }
  const runPath = parseWorkflowRunPath(run.path);
  if (runPath === null) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} has NO usable workflow path — GitHub-authoritative path metadata (real API form <file>@<ref>) is required; refusing (fail closed) (P125-01)`,
    );
  }
  if (runPath.file !== TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} was executed from workflow path ${JSON.stringify(runPath.file)}, not the trusted ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH)} — WRONG WORKFLOW IDENTITY (P125-01)`,
    );
  }
  if (runPath.ref !== null && !TRUSTED_WORKFLOW_RUN_REFS.has(runPath.ref)) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} was executed against workflow ref ${JSON.stringify(runPath.ref)}, not the trusted branch ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_BRANCH)} — UNTRUSTED WORKFLOW REF (P125-01)`,
    );
  }
  // P125-01: the run must belong to the TRUSTED BRANCH — GitHub's
  // authoritative head_branch, never a caller-supplied branch name.
  // (Independent of the path ref above: defense in depth.)
  if (typeof run.head_branch !== "string" || run.head_branch.length === 0) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} is missing its head_branch — missing branch/ref metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (run.head_branch !== TRUSTED_CLAIMS_PRODUCER_BRANCH) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} was executed against branch ${JSON.stringify(run.head_branch)}, not the trusted producer branch ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_BRANCH)} — UNTRUSTED BRANCH (P125-01)`,
    );
  }
  // P125-01: fork / untrusted-repository context. The run's own
  // repository AND the commit's source repository must BOTH be the
  // trusted producer repository; missing identity fails closed, a
  // fork-run (head_repository = fork) or a run whose commit came from
  // another repo is rejected.
  if (typeof run.repository?.full_name !== "string" || run.repository.full_name.length === 0) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} is missing its repository identity — missing repository metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (run.repository.full_name !== TRUSTED_CLAIMS_PRODUCER_REPO) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} belongs to repository ${JSON.stringify(String(run.repository.full_name))}, not the trusted producer repository ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_REPO)} (P125-01)`,
    );
  }
  if (typeof run.head_repository?.full_name !== "string" || run.head_repository.full_name.length === 0) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} is missing its head repository identity — missing repository metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (run.head_repository.full_name !== TRUSTED_CLAIMS_PRODUCER_REPO) {
    throw new ClaimsProducerHandoffError(
      `producer run ${e.producerRunId} was built from repository ${JSON.stringify(String(run.head_repository.full_name))}, not the trusted producer repository ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_REPO)} — FORK/UNTRUSTED CONTEXT (P125-01)`,
    );
  }

  // ── 1b. resolve the workflow REGISTRY record by the run's validated
  // NUMERIC workflow_id (P125-01; never by the `.github/workflows/...`
  // path as the REST endpoint parameter) and require it to agree with
  // the run — the registry record is GitHub-authoritative for what the
  // workflow DEFINITION is.
  const workflow = await fetchJson<WorkflowRecord>(
    fetchImpl,
    `${base}/actions/workflows/${run.workflow_id}`,
    token,
    "producer workflow registry record",
  );
  if (typeof workflow.id !== "number" || !Number.isSafeInteger(workflow.id) || workflow.id !== run.workflow_id) {
    throw new ClaimsProducerHandoffError(
      `the workflow registry record fetched for run ${e.producerRunId} (id ${JSON.stringify(String(workflow.id))}) does not match the run's immutable workflow_id ${run.workflow_id} — WORKFLOW IDENTITY MISMATCH, refusing (fail closed) (P125-01)`,
    );
  }
  if (workflow.state !== "active") {
    throw new ClaimsProducerHandoffError(
      `the producer workflow of run ${e.producerRunId} is not active in the trusted repository (state ${JSON.stringify(String(workflow.state))}) — refusing (fail closed) (P125-01)`,
    );
  }
  if (typeof workflow.path !== "string" || workflow.path.length === 0) {
    throw new ClaimsProducerHandoffError(
      `the producer workflow registry record of run ${e.producerRunId} is missing its path — missing workflow identity metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (workflow.path !== TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH) {
    throw new ClaimsProducerHandoffError(
      `the producer workflow registry path ${JSON.stringify(workflow.path)} does not match the pinned workflow path ${JSON.stringify(TRUSTED_CLAIMS_PRODUCER_WORKFLOW_PATH)} — WORKFLOW IDENTITY MISMATCH (P125-01)`,
    );
  }
  // The caller-declared name must agree with the GitHub-authoritative
  // registry name ("caller supplies expected workflow name but GitHub
  // reports another workflow" → reject).
  if (typeof workflow.name !== "string" || workflow.name.length === 0) {
    throw new ClaimsProducerHandoffError(
      `the producer workflow registry record of run ${e.producerRunId} is missing its name — missing workflow identity metadata, refusing (fail closed) (P125-01)`,
    );
  }
  if (workflow.name !== e.producerWorkflowName) {
    throw new ClaimsProducerHandoffError(
      `the producer workflow registry name ${JSON.stringify(workflow.name)} does not match the expected producer workflow ${JSON.stringify(e.producerWorkflowName)} — WRONG WORKFLOW IDENTITY (P125-01)`,
    );
  }

  // ── 2. retrieve the NAMED artifact from THAT EXACT run ──
  const retrieved = await retrieveRunArtifact({
    fetchImpl,
    base,
    token,
    runId: e.producerRunId,
    runHeadSha: run.head_sha,
    runWorkflowId: run.workflow_id,
    trustedBranch: TRUSTED_CLAIMS_PRODUCER_BRANCH,
    what: "claims artifact",
    artifactName: e.artifactName,
    entryCapBytes: MAX_HANDOFF_ZIP_BYTES,
  });
  const artifactId = retrieved.artifactId;
  const zipBytesByteLength = retrieved.zipByteLength;

  // ── 5. claims-grade byte verification + identity expectations ──
  const verified = verifyClaimsArtifactBytes(retrieved.entryBytes, {
    ...(e.expectedPool !== undefined ? { pool: e.expectedPool } : {}),
    ...(e.expectedLpMint !== undefined ? { lpMint: e.expectedLpMint } : {}),
    ...(e.expectedAmmProgramId !== undefined ? { ammProgramId: e.expectedAmmProgramId } : {}),
  });
  void verified;
  // (verifyClaimsArtifactBytes throws on schema/provenance/pool mismatch.)

  // ── 5b. R4: governed sink-ledger transport from the SAME run ──────────
  // When the artifact contains governed sink exclusions (provenance
  // entry_count > 0), the EXACT ledger bytes the producer ran with MUST be
  // transported across the handoff: they are retrieved from the same
  // validated run as a `sink-ledger.json` run artifact and authenticated by
  // a SHA-256 digest match against the artifact's provenance
  // input_sha256. Missing/mismatched ledger bytes fail closed HERE — the
  // publication gate can never be asked to validate a sink-bearing
  // artifact without them.
  const sinkProvenance = verified.artifact.provenance.sink_ledger;
  const needsSinkLedger = sinkProvenance !== null && sinkProvenance !== undefined && sinkProvenance.entry_count > 0n;
  let sinkLedgerBytes: Uint8Array | null = null;
  let sinkLedgerSha256Hex: string | null = null;
  if (needsSinkLedger) {
    const ledgerRetrieved = await retrieveRunArtifact({
      fetchImpl,
      base,
      token,
      runId: e.producerRunId,
      runHeadSha: run.head_sha,
      runWorkflowId: run.workflow_id,
      trustedBranch: TRUSTED_CLAIMS_PRODUCER_BRANCH,
      what: "governed sink ledger",
      artifactName: CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME,
      entryCapBytes: MAX_SINK_LEDGER_BYTES,
    });
    const ledgerDigest = createHash("sha256").update(ledgerRetrieved.entryBytes).digest("hex");
    if (ledgerDigest !== sinkProvenance.input_sha256) {
      throw new ClaimsProducerHandoffError(
        `the producer run's ${JSON.stringify(CLAIMS_PRODUCER_SINK_LEDGER_ARTIFACT_NAME)} artifact digest ${ledgerDigest} does not match the artifact's provenance sink_ledger.input_sha256 ${sinkProvenance.input_sha256} — GOVERNED LEDGER MISMATCH, refusing (R4)`,
      );
    }
    sinkLedgerBytes = ledgerRetrieved.entryBytes;
    sinkLedgerSha256Hex = ledgerDigest;
  }

  // P125-01 (R1-02): the result metadata is SEALED (deep-frozen) before it
  // is ever exposed to a caller — runtime immutability for EVERY result the
  // engine produces.
  // P125-01 (R1-03): the engine does NOT register the result in the
  // production authenticity registry. Registration is the production
  // route's exclusive act (see `verifyAndRegisterClaimsHandoff` below): a
  // result minted against any caller-controlled transport stays permanently
  // non-authenticating no matter how internally consistent it is.
  const result: ClaimsProducerHandoffResult = {
    bytes: retrieved.entryBytes,
    runHeadSha: run.head_sha,
    artifactId,
    artifactName: e.artifactName,
    artifactZipByteLength: zipBytesByteLength,
    artifactSha256Hex: createHash("sha256").update(retrieved.entryBytes).digest("hex"),
    sinkLedgerBytes,
    sinkLedgerSha256Hex,
    trustedProducer: {
      repo: TRUSTED_CLAIMS_PRODUCER_REPO,
      headRepo: run.head_repository.full_name,
      branch: run.head_branch,
      workflowPath: runPath.file,
      workflowRef: runPath.ref ?? `refs/heads/${run.head_branch}`,
      workflowId: run.workflow_id,
      workflowName: workflow.name,
      runId: e.producerRunId,
      sourceSha: run.head_sha,
    },
  };
  Object.freeze(result.trustedProducer);
  Object.freeze(result);
  return result;
}

/**
 * P125-01 (R1-03): the verification engine's OFFLINE, NON-AUTHENTICATING
 * form. Runs the FULL verification pipeline (run identity, workflow
 * registry, artifact run-binding, zip download, CRC, claims-grade byte
 * verification) against a CALLER-CONTROLLED transport and returns the
 * sealed result — but the result is NEVER registered in the production
 * authenticity registry, because the evidence it was verified against is
 * caller-controlled and can never stand in for the real GitHub API.
 *
 * SECURITY CONTRACT (enforced, not conventional):
 *   1. Registration into `VERIFIER_ISSUED_CLAIMS_HANDOFFS` happens ONLY in
 *      the REAL_GITHUB_FETCH-bound production route (see
 *      `verifyAndRegisterClaimsHandoff`) — never here, no matter what.
 *   2. A result returned by this function therefore ALWAYS fails
 *      `assertVerifierIssuedClaimsHandoff()` and is ALWAYS refused by
 *      `runClaimsPublicationSequence()` — with zero publication side
 *      effects — even when every field and byte is internally consistent.
 *   3. The intended caller is the TEST-ONLY harness module
 *      (`test/claimsHandoffTestHarness.ts`), which lives outside the
 *      production build (tsconfig `rootDir: src` — production code cannot
 *      import it) and outside every production entry point. Production
 *      publication code must never reference this export.
 */
export async function verifyClaimsArtifactAgainstControlledTransport(opts: {
  token: string;
  expectations: ClaimsProducerExpectations;
  transport: typeof fetch;
}): Promise<ClaimsProducerHandoffResult> {
  if (typeof opts.transport !== "function") {
    throw new ClaimsProducerHandoffError(
      "verifyClaimsArtifactAgainstControlledTransport requires a transport function — the controlled-transport verification is an offline tooling capability and never mints publication authenticity (P125-01 R1-03)",
    );
  }
  return verifyClaimsArtifactWith({ token: opts.token, expectations: opts.expectations }, opts.transport);
}

/**
 * Resolve + verify the producer artifact for one publication — READ-ONLY
 * (GET requests only), fail-closed, token never logged. Every check here
 * happens BEFORE any publication side effect. The returned result is
 * SEALED (deep-frozen) and verifier-issued (P125-01 R1-02) — see above.
 *
 * P125-01 (R1-02 closure) — TRUSTED VERIFICATION BOUNDARY: this production
 * verifier accepts NO transport option. It is hard-wired to
 * `REAL_GITHUB_FETCH` (the real GitHub-backed fetch captured at module
 * load), so a verifier-issued handoff can only be minted against REAL
 * GitHub API responses. A `fetchImpl` property anywhere in the options
 * object — including one injected through a type escape — is refused
 * before any check, any network call, and any registration.
 */
export async function fetchVerifiedClaimsArtifact(opts: {
  token: string;
  expectations: ClaimsProducerExpectations;
}): Promise<ClaimsProducerHandoffResult> {
  if ("fetchImpl" in opts) {
    throw new ClaimsProducerHandoffError(
      "fetchImpl is NOT an accepted option of fetchVerifiedClaimsArtifact: production verification is bound to the REAL GitHub API, and a caller-controlled transport can never mint a verifier-issued handoff (P125-01 R1-02 closure + R1-03 isolation)",
    );
  }
  return verifyAndRegisterClaimsHandoff(opts);
}

/**
 * P125-01 (R1-03): THE ONLY REGISTRATION ROUTE into the production
 * verifier-issued registry. Private to this module and called from exactly
 * two places — the production verifier and the production composition —
 * both of which pass `REAL_GITHUB_FETCH` unconditionally. A handoff becomes
 * publication-authentic IFF it was verified against the module-load-captured
 * real GitHub fetch; no other code path, export, or transport can register.
 */
async function verifyAndRegisterClaimsHandoff(opts: {
  token: string;
  expectations: ClaimsProducerExpectations;
}): Promise<ClaimsProducerHandoffResult> {
  return sealVerifiedClaimsHandoff(await verifyClaimsArtifactWith(opts, REAL_GITHUB_FETCH));
}

/**
 * The publication composition engine: handoff FIRST, then publish. The
 * publish callback runs ONLY when every handoff check has passed — invalid
 * artifacts cause ZERO publication side effects.
 *
 * P125-01 (R1-03): the composition is bound to the REAL GitHub fetch and
 * registers the handoff through the production route's exclusive
 * registration path (verifyAndRegisterClaimsHandoff) — a handoff minted
 * against any caller-controlled transport can never reach this boundary
 * as a registry member.
 *
 * P125-01 evidence propagation: the callback receives the TYPED handoff
 * result — the verified bytes AND the GitHub-authoritative trusted-producer
 * evidence — so the publication path can persist the provenance in its
 * immutable record. Passing only raw bytes (the pre-remediation behavior)
 * is a compile error: the evidence can no longer be silently discarded.
 */
async function publishVerifiedArtifactWith<T>(
  opts: {
    token: string;
    expectations: ClaimsProducerExpectations;
    publish: (handoff: ClaimsProducerHandoffResult) => Promise<T>;
  },
): Promise<T> {
  const handoff = await verifyAndRegisterClaimsHandoff(opts);
  // P125-01 (R1-02): the callback is invoked ONLY with the authentic,
  // sealed, verifier-issued result (defense in depth — the result came
  // straight from the verifier above, and the gate re-asserts the full
  // authenticity + immutability + byte-identity invariant before the
  // caller sees it).
  assertVerifierIssuedClaimsHandoff(handoff);
  return opts.publish(handoff);
}

/**
 * Composition boundary used by the publication CLI: handoff FIRST, then
 * publish.
 *
 * P125-01 (R1-02 closure) — TRUSTED VERIFICATION BOUNDARY: this production
 * composition accepts NO transport option. Verification is hard-wired to
 * `REAL_GITHUB_FETCH` (the real GitHub-backed fetch captured at module
 * load), so publication can only proceed from a handoff minted against
 * REAL GitHub API responses. A `fetchImpl` property anywhere in the
 * options object — including one injected through a type escape — is
 * refused before any check, any network call, any registration, and any
 * publish-callback invocation (zero publication side effects).
 */
export async function publishVerifiedProducerArtifact<T>(opts: {
  token: string;
  expectations: ClaimsProducerExpectations;
  publish: (handoff: ClaimsProducerHandoffResult) => Promise<T>;
}): Promise<T> {
  if ("fetchImpl" in opts) {
    throw new ClaimsProducerHandoffError(
      "fetchImpl is NOT an accepted option of publishVerifiedProducerArtifact: production publication verifies against the REAL GitHub API, and a caller-controlled transport can never mint the verifier-issued handoff this boundary accepts (P125-01 R1-02 closure + R1-03 isolation)",
    );
  }
  return publishVerifiedArtifactWith(opts);
}

// P125-01 (R1-03): the former composition-side test-harness seam export
// `publishVerifiedProducerArtifactViaTestHarness` has been REMOVED from the
// production surface. Offline composition tests drive the REAL production
// composition (`publishVerifiedProducerArtifact`) inside a process whose
// module-load-captured GitHub fetch is the offline test dispatcher — see
// test/installOfflineGithubFetch.ts and test/claimsHandoffTestHarness.ts.

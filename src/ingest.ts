// SPDX-License-Identifier: Apache-2.0
//
// Ingest ledger — cross-cycle duplicate ingestion, change detection,
// conflict detection and staleness policy over discovered pool records.
//
// The monorepo queue deduplicates candidates in-memory per cycle; this
// module is the durable, cross-cycle counterpart:
//
//   * duplicate-unchanged — same fingerprint as the stored record: the
//     ingest is idempotent (ingestCount++, lastSeenAtMs bumped, NO
//     re-enrichment work is scheduled).
//   * changed             — different fingerprint: the record is updated
//     and the prior fingerprint is kept in a bounded history so drift is
//     auditable.
//   * conflict            — same provenance slot, different bytes: two
//     RPC observations disagree about the same slot. Fail-closed: the
//     entry is flagged `conflicted: true` and excluded from evidence
//     issuance until a FRESH unambiguous observation supersedes it.
//   * stale               — the record's provenance slot is further back
//     from the current slot than the staleness policy allows.

import type { DiscoveredPoolRecord } from "./discovery.js";
import { provenanceAgeSlots, type Cluster, type EndpointKind, type Provenance } from "./provenance.js";

export type IngestStatus = "new" | "duplicate-unchanged" | "changed" | "conflict" | "stale-ignored";

/** Serialized ledger entry (JSONL-safe — everything is strings/numbers). */
export interface LedgerEntry {
  poolAddress: string;
  ammProgramId: string;
  fingerprint: string;
  /** Bounded history of previous fingerprints (most recent first). */
  fingerprintHistory: string[];
  /** Highest observed provenance slot for this entry. */
  slotLowerBound: number;
  slotUpperBound: number;
  fetchedAtUnixMs: number;
  firstSeenAtMs: number;
  lastSeenAtMs: number;
  ingestCount: number;
  /** True while a same-slot byte divergence is unresolved. */
  conflicted: boolean;
  /** True when the pool pair fails the 7019 WSOL-side guard. */
  unsupported: boolean;
  /** Originating provenance metadata (optional for legacy JSONL rows). */
  source?: string;
  cluster?: Cluster;
  endpointKind?: EndpointKind;
}

export interface IngestOutcome {
  status: IngestStatus;
  entry: LedgerEntry;
  /** Previous fingerprint when status is "changed", "conflict", or "stale-ignored". */
  previousFingerprint?: string;
}

export interface IngestResult {
  outcomes: IngestOutcome[];
  counts: Record<IngestStatus, number>;
  conflicts: IngestOutcome[];
}

/** Durable, address-keyed ingest ledger. */
export class IngestLedger {
  private readonly entries = new Map<string, LedgerEntry>();

  constructor(private readonly maxFingerprintHistory = 8) {}

  /** Number of live entries. */
  get size(): number {
    return this.entries.size;
  }

  /** Direct read (for staleness checks / tests). */
  get(poolAddress: string): LedgerEntry | undefined {
    return this.entries.get(poolAddress);
  }

  /** All entries, ascending pool address (deterministic serialization). */
  list(): LedgerEntry[] {
    return [...this.entries.values()].sort((a, b) => a.poolAddress.localeCompare(b.poolAddress));
  }

  /**
   * Ingest one batch of discovery records. Rewound observations behind the
   * stored `slotLowerBound` never overwrite newer state (`stale-ignored` on
   * diverging bytes); same-slot byte divergence sets `conflicted = true`
   * until a strictly later unambiguous observation (`slotLowerBound >
   * existing.slotUpperBound`) supersedes it.
   */
  ingestBatch(records: DiscoveredPoolRecord[], nowMs: number): IngestResult {
    const outcomes: IngestOutcome[] = [];
    const counts: Record<IngestStatus, number> = {
      new: 0,
      "duplicate-unchanged": 0,
      changed: 0,
      conflict: 0,
      "stale-ignored": 0,
    };

    for (const record of records) {
      const outcome = this.ingestOne(record, nowMs);
      outcomes.push(outcome);
      counts[outcome.status]++;
    }

    return { outcomes, counts, conflicts: outcomes.filter((o) => o.status === "conflict") };
  }

  /** Ingest a single record. */
  ingestOne(record: DiscoveredPoolRecord, nowMs: number): IngestOutcome {
    const key = record.poolAddress.toBase58();
    const existing = this.entries.get(key);

    if (!existing) {
      const entry: LedgerEntry = {
        poolAddress: key,
        ammProgramId: record.ammProgramId.toBase58(),
        fingerprint: record.raw.fingerprint,
        fingerprintHistory: [],
        slotLowerBound: record.provenance.slotLowerBound,
        slotUpperBound: record.provenance.slotUpperBound,
        fetchedAtUnixMs: record.provenance.fetchedAtUnixMs,
        firstSeenAtMs: nowMs,
        lastSeenAtMs: nowMs,
        ingestCount: 1,
        conflicted: false,
        unsupported: record.wsolSide === null,
        source: record.provenance.source,
        cluster: record.provenance.cluster,
        endpointKind: record.provenance.endpointKind,
      };
      this.entries.set(key, entry);
      return { status: "new", entry };
    }

    // Rewound observation behind the stored slotLowerBound: never overwrite
    // newer state, never push fingerprint history, and never clear conflicts.
    if (record.provenance.slotLowerBound < existing.slotLowerBound) {
      existing.lastSeenAtMs = Math.max(existing.lastSeenAtMs, nowMs);
      existing.ingestCount++;
      if (record.raw.fingerprint === existing.fingerprint) {
        return { status: "duplicate-unchanged", entry: existing };
      }
      return {
        status: "stale-ignored",
        entry: existing,
        previousFingerprint: existing.fingerprint,
      };
    }

    // Same slot, different bytes → RPC divergence about one slot. Fail closed.
    if (
      record.provenance.slotLowerBound === existing.slotLowerBound &&
      record.raw.fingerprint !== existing.fingerprint
    ) {
      existing.conflicted = true;
      existing.lastSeenAtMs = Math.max(existing.lastSeenAtMs, nowMs);
      existing.ingestCount++;
      return {
        status: "conflict",
        entry: existing,
        previousFingerprint: existing.fingerprint,
      };
    }

    const previousUpperBound = existing.slotUpperBound;
    const hasValidExistingBracket = existing.slotUpperBound >= existing.slotLowerBound;
    const hasValidIncomingBracket = record.provenance.slotUpperBound >= record.provenance.slotLowerBound;
    const strictlyPostBracket =
      hasValidExistingBracket &&
      hasValidIncomingBracket &&
      record.provenance.slotLowerBound > previousUpperBound;

    if (record.raw.fingerprint === existing.fingerprint) {
      existing.lastSeenAtMs = Math.max(existing.lastSeenAtMs, nowMs);
      existing.ingestCount++;
      // A strictly post-bracket unambiguous observation clears a past conflict.
      if (existing.conflicted && strictlyPostBracket) {
        existing.conflicted = false;
      }
      // Guard slot/provenance updates so unbracketed observations (e.g.
      // slotUpperBound === 0 from paginatedDiscovery) cannot invert the stored
      // bracket, and a duplicate cannot launder a conflicted unbracketed entry.
      if (hasValidIncomingBracket && !(existing.conflicted && !hasValidExistingBracket)) {
        if (existing.source === undefined || record.provenance.slotUpperBound >= previousUpperBound) {
          existing.source = record.provenance.source;
          existing.cluster = record.provenance.cluster;
          existing.endpointKind = record.provenance.endpointKind;
        }
        existing.slotLowerBound = Math.max(existing.slotLowerBound, record.provenance.slotLowerBound);
        existing.slotUpperBound = Math.max(existing.slotUpperBound, record.provenance.slotUpperBound);
        existing.fetchedAtUnixMs = Math.max(existing.fetchedAtUnixMs, record.provenance.fetchedAtUnixMs);
      }
      return { status: "duplicate-unchanged", entry: existing };
    }

    // Different bytes at a later slot without a valid closing bracket: fail closed.
    if (!hasValidIncomingBracket) {
      existing.lastSeenAtMs = Math.max(existing.lastSeenAtMs, nowMs);
      existing.ingestCount++;
      return {
        status: "stale-ignored",
        entry: existing,
        previousFingerprint: existing.fingerprint,
      };
    }

    // Different bytes at a later slot → legitimate chain progression.
    existing.fingerprintHistory.unshift(existing.fingerprint);
    if (existing.fingerprintHistory.length > this.maxFingerprintHistory) {
      existing.fingerprintHistory.length = this.maxFingerprintHistory;
    }
    existing.fingerprint = record.raw.fingerprint;
    existing.slotLowerBound = Math.max(existing.slotLowerBound, record.provenance.slotLowerBound);
    existing.slotUpperBound = Math.max(existing.slotUpperBound, record.provenance.slotUpperBound);
    existing.fetchedAtUnixMs = Math.max(existing.fetchedAtUnixMs, record.provenance.fetchedAtUnixMs);
    existing.lastSeenAtMs = Math.max(existing.lastSeenAtMs, nowMs);
    existing.ingestCount++;
    if (existing.conflicted && strictlyPostBracket) {
      existing.conflicted = false;
    }
    existing.unsupported = record.wsolSide === null;
    if (existing.source === undefined || record.provenance.slotUpperBound >= previousUpperBound) {
      existing.source = record.provenance.source;
      existing.cluster = record.provenance.cluster;
      existing.endpointKind = record.provenance.endpointKind;
    }
    const previousFingerprint = existing.fingerprintHistory[0];
    return previousFingerprint === undefined
      ? { status: "changed", entry: existing }
      : { status: "changed", entry: existing, previousFingerprint };
  }

  /** Staleness policy: which entries must be re-fetched before use. */
  staleEntries(currentSlot: number, maxAgeSlots: number): Array<{ entry: LedgerEntry; ageSlots: number }> {
    const stale: Array<{ entry: LedgerEntry; ageSlots: number }> = [];
    for (const entry of this.entries.values()) {
      const ageSlots = provenanceAgeSlots(this.provenanceOf(entry), currentSlot);
      if (ageSlots > maxAgeSlots) stale.push({ entry, ageSlots });
    }
    return stale;
  }

  /** Entries excluded from evidence issuance right now (O(N log N) via deterministic sort; avoids O(N^2) nested stale scan). */
  blockedEntries(currentSlot: number, maxAgeSlots: number): LedgerEntry[] {
    return this.list().filter(
      (e) => e.conflicted || provenanceAgeSlots(this.provenanceOf(e), currentSlot) > maxAgeSlots,
    );
  }

  /** Provenance-shaped view of an entry (falls back for legacy JSONL rows). */
  provenanceOf(entry: LedgerEntry): Provenance {
    return {
      source: entry.source ?? "raydium-v4-gpa",
      cluster: entry.cluster ?? "mainnet-beta",
      endpointKind: entry.endpointKind ?? "public-rpc",
      slot: entry.slotUpperBound,
      fetchedAtUnixMs: entry.fetchedAtUnixMs,
      accountSha256: entry.fingerprint,
      owner: entry.ammProgramId,
    };
  }

  /** JSONL serialization (deterministic order). */
  toJSONL(): string {
    return this.list().map((e) => JSON.stringify(e)).join("\n");
  }

  /** Adopt a parsed entry directly (cross-cycle persistence reload). */
  adopt(entry: LedgerEntry): void {
    this.entries.set(entry.poolAddress, entry);
  }

  /** Rebuild a ledger from JSONL (torn trailing line tolerated; interior corruption fails closed). */
  static fromJSONL(jsonl: string): IngestLedger {
    const ledger = new IngestLedger();
    const lines = jsonl
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i]!;
      const isLast = i === lines.length - 1;
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        if (isLast) {
          // Torn trailing line (crash mid-append): tolerated by design.
          break;
        }
        throw new Error(
          `IngestLedger.fromJSONL: corrupt interior JSON at line ${i + 1}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      if (!isValidLedgerEntry(parsed)) {
        if (isLast) break;
        throw new Error(`IngestLedger.fromJSONL: malformed LedgerEntry at line ${i + 1}`);
      }
      ledger.adopt(parsed);
    }
    return ledger;
  }
}

function isValidLedgerEntry(value: unknown): value is LedgerEntry {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.poolAddress === "string" &&
    e.poolAddress.length > 0 &&
    typeof e.ammProgramId === "string" &&
    typeof e.fingerprint === "string" &&
    Array.isArray(e.fingerprintHistory) &&
    typeof e.slotLowerBound === "number" &&
    Number.isFinite(e.slotLowerBound) &&
    typeof e.slotUpperBound === "number" &&
    Number.isFinite(e.slotUpperBound) &&
    typeof e.conflicted === "boolean" &&
    typeof e.unsupported === "boolean"
  );
}

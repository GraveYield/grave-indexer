// SPDX-License-Identifier: Apache-2.0
//
// DEF-1 regression battery — CI workflow trigger integrity (D5-DEF-1).
//
// Recording: the `ci.yml` push trigger was found corrupted as
// `branches: ain]` (a mangled `[main]`), which silently disabled ALL
// push-triggered CI on `main`: pull_request runs kept firing, but a
// push that landed on `main` without an accompanying PR branch ran no
// CI at all. The trigger has been corrected on `main`; this battery
// LOCKS the corrected structure in place so the corruption can never
// silently return.
//
// Like test/publishWorkflowEndpointWiring.test.ts and
// test/claimsReview.test.ts, this validates the LIVE workflow text
// structurally — no YAML dependency, no network, fully offline. The
// minimal indentation-aware parser below is intentionally tiny: it
// resolves the top-level `on:`, `permissions:`, and `jobs:` blocks.
//
// TESTNET BOUNDARY (TN-D-6 Option 2): the workflow must not gain any
// RPC endpoint (HTTP, HTTPS, WS, or WSS) beyond the pre-existing
// public DEVNET smoke literal — no Testnet/Mainnet endpoint may be
// introduced by any future edit that passes this file.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CI_WORKFLOW_PATH = "../.github/workflows/ci.yml";
const yml = readFileSync(new URL(CI_WORKFLOW_PATH, import.meta.url), "utf8");

const ALLOWED_WORKFLOW_ENDPOINTS = new Set(["https://api.devnet.solana.com"]);
const ENDPOINT_LITERAL_RE = /(?:https?|wss?):\/\/[^\s"'`)]+/gi;

/** A (shallow) structural parse: map keys at a given indent level to their raw block text. */
function blockAt(text: string, key: string, indent: number): string | null {
  const needle = key.endsWith(":") ? key : key + ":";
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith(" ".repeat(indent) + needle));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim().length > 0 && line.indexOf(line.trim()[0]!) <= indent) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

/** Extract a flow-sequence (`[a, b]`) or block-sequence (`- a`) from a `<key>: <value>` line. */
function sequenceValues(block: string, key: string): string[] {
  const m = block.match(new RegExp(`^\\s*${key}:\\s*(.*)$`, "m"));
  assert.ok(m, `key not found in block: ${key}`);
  const rest = (m[1] ?? "").trim();
  if (rest.startsWith("[")) {
    return rest
      .replace(/^\[/, "")
      .replace(/\]$/, "")
      .split(",")
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
      .filter((s) => s.length > 0);
  }
  // block sequence: continuation lines starting with `- value`
  const values: string[] = [];
  for (const line of block.split("\n").slice(1)) {
    const bm = line.match(/^\s*-\s+(.*)$/);
    if (bm) values.push((bm[1] ?? "").trim().replace(/^['"]|['"]$/g, ""));
  }
  return values;
}

/** Parse the top-level `permissions:` mapping from raw workflow text. */
function parseTopLevelPermissions(text: string): Record<string, string> {
  const permBlock = blockAt(text, "permissions:", 0);
  assert.ok(permBlock, "top-level `permissions:` block not found");

  const lines = permBlock.split("\n");
  const headerRest = (lines[0] ?? "").slice("permissions:".length).replace(/#.*$/, "").trim();
  assert.equal(
    headerRest,
    "",
    `top-level \`permissions:\` must be an explicit mapping, not scalar \`${headerRest}\``,
  );

  const entries: Record<string, string> = {};
  for (const rawLine of lines.slice(1)) {
    const stripped = rawLine.replace(/#.*$/, "");
    if (stripped.trim().length === 0) continue;
    const m = stripped.match(/^\s+([a-z0-9-]+):\s*([^\s]+)\s*$/i);
    assert.ok(m, `unexpected line in top-level \`permissions:\` block: ${JSON.stringify(rawLine)}`);
    const scope = m[1];
    const level = m[2];
    assert.ok(scope && level, `malformed permission entry: ${JSON.stringify(rawLine)}`);
    assert.equal(
      Object.prototype.hasOwnProperty.call(entries, scope),
      false,
      `duplicate permission scope \`${scope}\` in top-level \`permissions:\` block`,
    );
    entries[scope] = level.replace(/^['"]|['"]$/g, "");
  }
  return entries;
}

/** Assert that top-level `permissions:` exists and is pinned to exactly `contents: read`. */
function assertLeastPrivilegePermissions(text: string): void {
  const permissions = parseTopLevelPermissions(text);
  assert.deepEqual(
    permissions,
    { contents: "read" },
    `top-level permissions must be pinned to exactly { contents: "read" }; got: ${JSON.stringify(permissions)}`,
  );
}

/** Extract all HTTP(S) and WS(S) endpoint literals from raw workflow text. */
function extractEndpoints(text: string): string[] {
  return [...text.matchAll(ENDPOINT_LITERAL_RE)].map((m) => m[0]);
}

/** Assert that every HTTP(S)/WS(S) endpoint literal in the workflow is explicitly allowlisted. */
function assertAllowedWorkflowEndpoints(
  text: string,
  allowed: ReadonlySet<string> = ALLOWED_WORKFLOW_ENDPOINTS,
): void {
  const disallowed = extractEndpoints(text).filter((e) => !allowed.has(e));
  assert.deepEqual(
    disallowed,
    [],
    `ci.yml must not introduce RPC endpoints beyond the public devnet smoke literal; found: ${JSON.stringify(disallowed)}`,
  );
}

describe("ci.yml — DEF-1 push-trigger integrity", () => {
  test("the workflow declares a push trigger", () => {
    const onBlock = blockAt(yml, "on:", 0);
    assert.ok(onBlock, "top-level `on:` trigger block not found");
  });

  test("push trigger fires on exactly [main] — the corrupted `ain]` form can never return", () => {
    const onBlock = blockAt(yml, "on:", 0);
    assert.ok(onBlock, "top-level `on:` trigger block not found");
    const pushBlock = blockAt(onBlock, "push:", 2);
    assert.ok(pushBlock, "`on.push` block not found");
    const branches = sequenceValues(pushBlock, "branches");
    assert.deepEqual(branches, ["main"], `on.push.branches must be exactly [main]; got: ${JSON.stringify(branches)}`);
    // The literal corruption recorded in DEF-1 must never reappear anywhere.
    assert.doesNotMatch(yml, /branches:\s*ain\]?/, "corrupted DEF-1 trigger form detected");
    assert.doesNotMatch(yml, /branches:\s*\[\s*['"]?ain['"]?\s*\]/, "corrupted DEF-1 trigger form detected");
  });

  test("the pull_request trigger remains present (PR gating is unchanged)", () => {
    const onBlock = blockAt(yml, "on:", 0);
    assert.ok(onBlock, "top-level `on:` trigger block not found");
    const prBlock = blockAt(onBlock, "pull_request:", 2);
    assert.ok(prBlock, "`on.pull_request` block not found");
  });

  test("the workflow is structurally well-formed: name, top-level permissions (contents: read), and both declared jobs exist", () => {
    assert.match(yml, /^name: ci$/m, "workflow name must be `ci`");
    assertLeastPrivilegePermissions(yml);
    const jobs = blockAt(yml, "jobs:", 0);
    assert.ok(jobs, "`jobs:` block not found");
    assert.ok(blockAt(jobs, "build-and-test:", 2), "job `build-and-test` not found");
    assert.ok(blockAt(jobs, "devnet-smoke:", 2), "job `devnet-smoke` not found");
    const smoke = blockAt(jobs, "devnet-smoke:", 2);
    assert.match(smoke ?? "", /^\s+needs:\s+build-and-test\s*$/m, "devnet-smoke must depend on build-and-test");
  });

  test("permissions regression: removing, elevating, or expanding top-level permissions fails", () => {
    const withoutPermissions = yml.replace(/^permissions:\n(?:[ \t]+.*\n)*/m, "");
    assert.throws(
      () => assertLeastPrivilegePermissions(withoutPermissions),
      /top-level `permissions:` block not found/,
    );

    const elevatedWrite = yml.replace("contents: read", "contents: write");
    assert.throws(
      () => assertLeastPrivilegePermissions(elevatedWrite),
      /top-level permissions must be pinned to exactly/,
    );

    const extraScope = yml.replace("contents: read", "contents: read\n  id-token: write");
    assert.throws(
      () => assertLeastPrivilegePermissions(extraScope),
      /top-level permissions must be pinned to exactly/,
    );

    const scalarPermissions = yml.replace(/^permissions:\n[ \t]+contents: read/m, "permissions: write-all");
    assert.throws(
      () => assertLeastPrivilegePermissions(scalarPermissions),
      /must be an explicit mapping/,
    );
  });

  test("testnet boundary: the ONLY HTTP(S)/WS(S) RPC endpoint literal in the workflow is the pre-existing public devnet endpoint", () => {
    assertAllowedWorkflowEndpoints(yml);
    assert.match(yml, /api\.devnet\.solana\.com/, "the devnet smoke endpoint literal must remain intact");
  });

  test("testnet boundary regression: ws:// and wss:// endpoints are detected and enforced by the same allowlist policy", () => {
    const withWssTestnet = `${yml}\n          TESTNET_WS_URL: wss://api.testnet.solana.com\n`;
    assert.throws(
      () => assertAllowedWorkflowEndpoints(withWssTestnet),
      /wss:\/\/api\.testnet\.solana\.com/,
    );

    const withWsTestnet = `${yml}\n          TESTNET_WS_URL: ws://api.testnet.solana.com\n`;
    assert.throws(
      () => assertAllowedWorkflowEndpoints(withWsTestnet),
      /ws:\/\/api\.testnet\.solana\.com/,
    );

    const withHttpTestnet = `${yml}\n          TESTNET_RPC_URL: http://api.testnet.solana.com\n`;
    assert.throws(
      () => assertAllowedWorkflowEndpoints(withHttpTestnet),
      /http:\/\/api\.testnet\.solana\.com/,
    );

    const withHttpsTestnet = `${yml}\n          TESTNET_RPC_URL: https://api.testnet.solana.com\n`;
    assert.throws(
      () => assertAllowedWorkflowEndpoints(withHttpsTestnet),
      /https:\/\/api\.testnet\.solana\.com/,
    );

    // Positive case: explicitly allowlisted endpoint remains accepted.
    assert.doesNotThrow(() =>
      assertAllowedWorkflowEndpoints("env:\n  DEVNET_RPC_URL: https://api.devnet.solana.com\n"),
    );

    // Policy consistency: an explicitly allowlisted WebSocket endpoint would be accepted
    // when permitted by the allowlist, proving scheme handling is uniform rather than blanket-banned.
    const explicitWsAllowlist = new Set(["https://api.devnet.solana.com", "wss://api.devnet.solana.com"]);
    assert.doesNotThrow(() =>
      assertAllowedWorkflowEndpoints(
        "env:\n  DEVNET_RPC_URL: https://api.devnet.solana.com\n  DEVNET_WS_URL: wss://api.devnet.solana.com\n",
        explicitWsAllowlist,
      ),
    );
  });

  test("no secrets and no credential-bearing material in ci.yml (the devnet smoke is keyless)", () => {
    assert.doesNotMatch(yml, /secrets\./, "ci.yml must not reference repository secrets");
    for (const secretName of ["SNAPSHOTTER_RPC_URL", "GY_REVALIDATION_RPC_URL", "GY_CLAIMS_PRODUCER_TOKEN", "DEVNET_RPC_URL"]) {
      // DEVNET_RPC_URL in ci.yml is a plain public-endpoint env literal, not a secret reference —
      // only `${{ secrets.DEVNET_RPC_URL }}` would be a secret wiring.
      assert.doesNotMatch(yml, new RegExp(`secrets\\.${secretName}\\b`), `${secretName} must never be wired as a secret in ci.yml`);
    }
  });
});

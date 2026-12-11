// SPDX-License-Identifier: Apache-2.0
//
// CI workflow trigger & Category A boundary regression battery.
//
// Enforces:
// 1. DEF-1 push-trigger integrity on `.github/workflows/ci.yml` (`branches: [main]`,
//    preventing the historical `branches: ain]` corruption).
// 2. Category A PR-CI boundary (owner decision 2026-12-11): ordinary CI
//    (`.github/workflows/ci.yml`) is strictly local — zero public-cluster RPC
//    endpoints (no Devnet, Testnet, or Mainnet URLs), no `devnet-smoke` job,
//    no `DEVNET_RPC_URL`, no `smoke:devnet` invocation, and no repository secrets.
// 3. Separate manual-only read-only Devnet workflow
//    (`.github/workflows/devnet-evidence-smoke.yml`):
//    - Triggered ONLY by `workflow_dispatch` (never `pull_request`, `push`,
//      `schedule`, or `repository_dispatch`).
//    - Requires explicit operator acknowledgement (`confirm_devnet_read_only`)
//      verified before checkout or RPC execution.
//    - Enforces strictly read-only execution (`DEVNET_SMOKE_READ_ONLY: "1"` and
//      `smoke:devnet:readonly`), zero secrets, zero `PAYER_KEY_FILE`, and only
//      the public Devnet endpoint (rejecting any Testnet or Mainnet endpoint).
//
// Validates live workflow text structurally — zero YAML dependency, zero network,
// strictly offline (Category A).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const CI_WORKFLOW_PATH = "../.github/workflows/ci.yml";
const DEVNET_WORKFLOW_PATH = "../.github/workflows/devnet-evidence-smoke.yml";
const PACKAGE_JSON_PATH = "../package.json";

const ciYml = readFileSync(new URL(CI_WORKFLOW_PATH, import.meta.url), "utf8");
const devnetYml = readFileSync(new URL(DEVNET_WORKFLOW_PATH, import.meta.url), "utf8");
const pkgJson = JSON.parse(readFileSync(new URL(PACKAGE_JSON_PATH, import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
};

const EMPTY_ALLOWLIST: ReadonlySet<string> = new Set();
const DEVNET_ONLY_ALLOWLIST: ReadonlySet<string> = new Set(["https://api.devnet.solana.com"]);
const ENDPOINT_LITERAL_RE = /(?:https?|wss?):\/\/[^\s"'`)]+/gi;

/** Strip YAML `#` comments outside quoted strings for structural inspection. */
function stripComments(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const idx = line.indexOf("#");
      if (idx < 0) return line;
      // Preserve lines where `#` is inside quotes; otherwise strip comment tail.
      const before = line.slice(0, idx);
      const singleQuotes = (before.match(/'/g) ?? []).length;
      const doubleQuotes = (before.match(/"/g) ?? []).length;
      if (singleQuotes % 2 === 1 || doubleQuotes % 2 === 1) return line;
      return before.trimEnd();
    })
    .join("\n");
}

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

/** Extract immediate child key names at `childIndent` inside a YAML block. */
function childKeysAt(block: string, childIndent: number): string[] {
  const keys: string[] = [];
  const prefix = " ".repeat(childIndent);
  for (const rawLine of stripComments(block).split("\n").slice(1)) {
    if (!rawLine.startsWith(prefix)) continue;
    const rest = rawLine.slice(childIndent);
    if (rest.startsWith(" ") || rest.trim().length === 0) continue;
    const m = rest.match(/^([a-zA-Z0-9_-]+):/);
    if (m && m[1]) keys.push(m[1]);
  }
  return keys;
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

/** Extract all HTTP(S) and WS(S) endpoint literals from non-comment workflow lines. */
function extractEndpoints(text: string): string[] {
  return [...stripComments(text).matchAll(ENDPOINT_LITERAL_RE)].map((m) => m[0]);
}

/** Assert that every HTTP(S)/WS(S) endpoint literal in the workflow is explicitly allowlisted. */
function assertAllowedWorkflowEndpoints(
  text: string,
  allowed: ReadonlySet<string>,
  label: string,
): void {
  const disallowed = extractEndpoints(text).filter((e) => !allowed.has(e));
  assert.deepEqual(
    disallowed,
    [],
    `${label} contains disallowed RPC endpoint(s): ${JSON.stringify(disallowed)}`,
  );
}

/** Assert that a workflow's `on:` block declares ONLY the expected trigger keys. */
function assertExactTriggers(text: string, expectedTriggers: string[], label: string): void {
  const onBlock = blockAt(text, "on:", 0);
  assert.ok(onBlock, `${label}: top-level \`on:\` trigger block not found`);
  const actual = childKeysAt(onBlock, 2).sort();
  assert.deepEqual(
    actual,
    [...expectedTriggers].sort(),
    `${label}: triggers must be exactly ${JSON.stringify(expectedTriggers)}; got ${JSON.stringify(actual)}`,
  );
}

describe("ci.yml — DEF-1 trigger integrity & Category A strictly-local boundary", () => {
  test("retains push ([main]) and pull_request triggers and blocks historical DEF-1 `ain]` corruption", () => {
    assertExactTriggers(ciYml, ["push", "pull_request"], "ci.yml");
    const onBlock = blockAt(ciYml, "on:", 0)!;
    const pushBlock = blockAt(onBlock, "push:", 2);
    assert.ok(pushBlock, "`on.push` block not found");
    const branches = sequenceValues(pushBlock, "branches");
    assert.deepEqual(branches, ["main"], `on.push.branches must be exactly [main]; got: ${JSON.stringify(branches)}`);
    assert.doesNotMatch(ciYml, /branches:\s*ain\]?/, "corrupted DEF-1 trigger form detected");
    assert.doesNotMatch(ciYml, /branches:\s*\[\s*['"]?ain['"]?\s*\]/, "corrupted DEF-1 trigger form detected");
  });

  test("contains ONLY the local build-and-test job and NO devnet-smoke job", () => {
    assert.match(ciYml, /^name: ci$/m, "workflow name must be `ci`");
    assertLeastPrivilegePermissions(ciYml);
    const jobsBlock = blockAt(ciYml, "jobs:", 0);
    assert.ok(jobsBlock, "`jobs:` block not found");
    const jobKeys = childKeysAt(jobsBlock, 2);
    assert.deepEqual(
      jobKeys,
      ["build-and-test"],
      `ci.yml must contain ONLY local job ["build-and-test"]; got ${JSON.stringify(jobKeys)}`,
    );
    assert.equal(blockAt(jobsBlock, "devnet-smoke:", 2), null, "ci.yml must not declare devnet-smoke");
  });

  test("Category A boundary: ci.yml injects ZERO public-cluster endpoints, ZERO DEVNET_RPC_URL, and ZERO smoke:devnet scripts", () => {
    const activeCi = stripComments(ciYml);
    assertAllowedWorkflowEndpoints(ciYml, EMPTY_ALLOWLIST, "ci.yml");
    assert.doesNotMatch(activeCi, /api\.devnet\.solana\.com/i, "ci.yml must not reference public Devnet endpoint");
    assert.doesNotMatch(activeCi, /api\.testnet\.solana\.com/i, "ci.yml must not reference public Testnet endpoint");
    assert.doesNotMatch(activeCi, /api\.mainnet-beta\.solana\.com/i, "ci.yml must not reference public Mainnet endpoint");
    assert.doesNotMatch(activeCi, /\bDEVNET_RPC_URL\b/, "ci.yml must not set DEVNET_RPC_URL");
    assert.doesNotMatch(activeCi, /smoke:devnet/, "ci.yml must not invoke smoke:devnet");
    assert.doesNotMatch(activeCi, /devnetSmoke\.test\.ts/, "ci.yml must not invoke devnetSmoke.test.ts");
  });

  test("scripts invoked by ci.yml (build:sdk, test:offline) do not inject public RPC endpoints or invoke smoke:devnet", () => {
    for (const scriptName of ["build:sdk", "test:offline"]) {
      const cmd = pkgJson.scripts[scriptName];
      assert.ok(cmd, `package.json missing script ${scriptName}`);
      assert.doesNotMatch(cmd, /DEVNET_RPC_URL|MAINNET_RPC_URL|TESTNET_RPC_URL/, `${scriptName} must not set RPC URLs`);
      assert.doesNotMatch(cmd, /https?:\/\/|wss?:\/\//i, `${scriptName} must not embed network endpoints`);
      assert.doesNotMatch(cmd, /smoke:devnet/, `${scriptName} must not invoke smoke:devnet`);
    }
  });

  test("Category A regression: re-introducing devnet-smoke or any public RPC endpoint into ci.yml fails", () => {
    const withDevnetUrl = `${ciYml}\n          DEVNET_RPC_URL: https://api.devnet.solana.com\n`;
    assert.throws(
      () => assertAllowedWorkflowEndpoints(withDevnetUrl, EMPTY_ALLOWLIST, "ci.yml"),
      /https:\/\/api\.devnet\.solana\.com/,
    );

    const withTestnetWss = `${ciYml}\n          TESTNET_WS_URL: wss://api.testnet.solana.com\n`;
    assert.throws(
      () => assertAllowedWorkflowEndpoints(withTestnetWss, EMPTY_ALLOWLIST, "ci.yml"),
      /wss:\/\/api\.testnet\.solana\.com/,
    );
  });

  test("permissions regression: removing, elevating, or expanding top-level permissions fails", () => {
    const withoutPermissions = ciYml.replace(/^permissions:\n(?:[ \t]+.*\n)*/m, "");
    assert.throws(
      () => assertLeastPrivilegePermissions(withoutPermissions),
      /top-level `permissions:` block not found/,
    );

    const elevatedWrite = ciYml.replace("contents: read", "contents: write");
    assert.throws(
      () => assertLeastPrivilegePermissions(elevatedWrite),
      /top-level permissions must be pinned to exactly/,
    );

    const extraScope = ciYml.replace("contents: read", "contents: read\n  id-token: write");
    assert.throws(
      () => assertLeastPrivilegePermissions(extraScope),
      /top-level permissions must be pinned to exactly/,
    );

    const scalarPermissions = ciYml.replace(/^permissions:\n[ \t]+contents: read/m, "permissions: write-all");
    assert.throws(
      () => assertLeastPrivilegePermissions(scalarPermissions),
      /must be an explicit mapping/,
    );
  });

  test("no secrets and no credential-bearing material in ci.yml", () => {
    assert.doesNotMatch(stripComments(ciYml), /secrets\./, "ci.yml must not reference repository secrets");
  });
});

describe("devnet-evidence-smoke.yml — manual-only, acknowledged, strictly read-only Devnet boundary", () => {
  test("triggers ONLY on workflow_dispatch (never pull_request, push, schedule, or repository_dispatch)", () => {
    assert.match(devnetYml, /^name: devnet-evidence-smoke$/m, "workflow name must be `devnet-evidence-smoke`");
    assertExactTriggers(devnetYml, ["workflow_dispatch"], "devnet-evidence-smoke.yml");
    assertLeastPrivilegePermissions(devnetYml);
  });

  test("trigger regression: adding pull_request, push, or schedule to devnet-evidence-smoke.yml fails", () => {
    for (const forbidden of ["pull_request:", "push:", "schedule:", "repository_dispatch:"]) {
      const mutated = devnetYml.replace("  workflow_dispatch:", `  ${forbidden}\n  workflow_dispatch:`);
      assert.throws(
        () => assertExactTriggers(mutated, ["workflow_dispatch"], "devnet-evidence-smoke.yml"),
        /triggers must be exactly/,
      );
    }
  });

  test("requires explicit operator acknowledgement input and enforces it before checkout/RPC", () => {
    const active = stripComments(devnetYml);
    assert.match(active, /confirm_devnet_read_only:/, "must declare confirm_devnet_read_only input");
    assert.match(active, /required:\s*true/, "operator acknowledgement input must be required: true");
    assert.match(
      active,
      /I acknowledge authorized read-only public Devnet RPC/,
      "must enforce exact operator acknowledgement phrase",
    );
    const guardPos = active.indexOf("Verify explicit operator acknowledgement");
    const checkoutPos = active.indexOf("actions/checkout@");
    assert.ok(guardPos > 0 && checkoutPos > guardPos, "acknowledgement guard must run before checkout");
  });

  test("enforces strictly read-only Devnet execution (DEVNET_SMOKE_READ_ONLY=1, smoke:devnet:readonly, no payer/secrets/Testnet/Mainnet)", () => {
    const active = stripComments(devnetYml);
    assertAllowedWorkflowEndpoints(devnetYml, DEVNET_ONLY_ALLOWLIST, "devnet-evidence-smoke.yml");
    assert.match(active, /DEVNET_RPC_URL:\s*https:\/\/api\.devnet\.solana\.com/, "must target only public Devnet");
    assert.match(active, /DEVNET_SMOKE_READ_ONLY:\s*["']?1["']?/, "must set DEVNET_SMOKE_READ_ONLY=1");
    assert.match(active, /pnpm run smoke:devnet:readonly/, "must run smoke:devnet:readonly");
    assert.doesNotMatch(active, /secrets\./, "must not reference repository secrets");
    assert.doesNotMatch(active, /PAYER_KEY_FILE/, "must not configure PAYER_KEY_FILE");
    assert.doesNotMatch(active, /SUBMIT\s*=/, "must not enable transaction submission");
    assert.doesNotMatch(active, /allowFaucet:\s*true/, "must not enable faucet");

    const readonlyScript = pkgJson.scripts["smoke:devnet:readonly"];
    assert.ok(readonlyScript, "package.json must define smoke:devnet:readonly");
    assert.match(readonlyScript, /DEVNET_SMOKE_READ_ONLY=1/, "smoke:devnet:readonly must enforce DEVNET_SMOKE_READ_ONLY=1");
  });

  test("endpoint regression: adding Testnet or Mainnet endpoints to devnet-evidence-smoke.yml fails", () => {
    for (const url of [
      "https://api.testnet.solana.com",
      "wss://api.testnet.solana.com",
      "https://api.mainnet-beta.solana.com",
    ]) {
      const mutated = `${devnetYml}\n          EXTRA_URL: ${url}\n`;
      assert.throws(
        () => assertAllowedWorkflowEndpoints(mutated, DEVNET_ONLY_ALLOWLIST, "devnet-evidence-smoke.yml"),
        /disallowed RPC endpoint/,
      );
    }
  });
});

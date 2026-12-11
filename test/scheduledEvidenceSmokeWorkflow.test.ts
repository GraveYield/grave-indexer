// SPDX-License-Identifier: Apache-2.0
//
// Regression battery for `.github/workflows/scheduled-evidence-smoke.yml`:
// 1. Authorization & trigger boundary:
//    - Triggers ONLY on `workflow_dispatch` (daily `schedule:` trigger removed;
//      never `schedule`, `pull_request`, `push`, or `repository_dispatch`).
//    - Requires explicit operator acknowledgement (`confirm_authorized_smoke`,
//      `required: true`) verified before checkout or any RPC step in both jobs.
//    - Both public-RPC jobs (`devnet-evidence-path` and `mainnet-discovery`)
//      are gated behind explicit opt-in boolean inputs defaulting to `false`.
//    - Top-level permissions remain pinned to `contents: read`.
// 2. DEF-6 pipeline failure propagation:
//    GitHub Actions on ubuntu-latest invokes `run:` steps with
//    `/usr/bin/bash -e {0}` (without `pipefail`) unless `shell: bash` or
//    `set -o pipefail` is explicitly set. In runs #32–#40, `src/cli.ts discover`
//    exited non-zero on HTTP 429, but `| tee discovery-report.txt` masked the
//    failure so "Run one discovery cycle" reported `success` and only the
//    downstream `cat data/discovery-summary.json` step failed.
//
// Validates `.github/workflows/scheduled-evidence-smoke.yml` offline (no YAML
// dependency, no network) and deterministically verifies bash pipeline
// exit-status propagation with `set -o pipefail`.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const WORKFLOW_PATH = "../.github/workflows/scheduled-evidence-smoke.yml";
const yml = readFileSync(new URL(WORKFLOW_PATH, import.meta.url), "utf8");

/** Strip YAML `#` comments outside quoted strings for structural inspection. */
function stripComments(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const idx = line.indexOf("#");
      if (idx < 0) return line;
      const before = line.slice(0, idx);
      const singleQuotes = (before.match(/'/g) ?? []).length;
      const doubleQuotes = (before.match(/"/g) ?? []).length;
      if (singleQuotes % 2 === 1 || doubleQuotes % 2 === 1) return line;
      return before.trimEnd();
    })
    .join("\n");
}

/** Shallow structural parse: extract a top-level or nested YAML block by key and indent. */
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

/** Assert that a workflow's `on:` block declares ONLY the expected trigger keys. */
function assertExactTriggers(text: string, expectedTriggers: string[]): void {
  const onBlock = blockAt(text, "on:", 0);
  assert.ok(onBlock, "top-level `on:` trigger block not found");
  const actual = childKeysAt(onBlock, 2).sort();
  assert.deepEqual(
    actual,
    [...expectedTriggers].sort(),
    `scheduled-evidence-smoke.yml triggers must be exactly ${JSON.stringify(expectedTriggers)}; got ${JSON.stringify(actual)}`,
  );
}

/** Extract all `run: |` block bodies along with their preceding step context. */
function extractTeeSteps(text: string): Array<{ stepName: string; block: string }> {
  const stepBlocks = text.split(/\n(?=[ \t]+- name: )/);
  const results: Array<{ stepName: string; block: string }> = [];
  for (const block of stepBlocks) {
    const nameMatch = block.match(/^\s*- name:\s*(.+)$/m);
    if (!nameMatch) continue;
    if (/\|\s*tee\b/.test(block)) {
      results.push({ stepName: (nameMatch[1] ?? "").trim(), block });
    }
  }
  return results;
}

describe("scheduled-evidence-smoke.yml — manual-only authorization boundary", () => {
  test("triggers ONLY on workflow_dispatch (no schedule, cron, pull_request, push, or repository_dispatch)", () => {
    assertExactTriggers(yml, ["workflow_dispatch"]);
    const active = stripComments(yml);
    assert.doesNotMatch(active, /^\s*schedule:/m, "scheduled-evidence-smoke.yml must not declare a schedule trigger");
    assert.doesNotMatch(active, /\bcron:/m, "scheduled-evidence-smoke.yml must not declare a cron schedule");
  });

  test("trigger regression: re-adding schedule, pull_request, push, or repository_dispatch fails", () => {
    for (const forbidden of [
      "schedule:\n    - cron: \"11 6 * * *\"",
      "pull_request:",
      "push:",
      "repository_dispatch:",
    ]) {
      const mutated = yml.replace("  workflow_dispatch:", `  ${forbidden}\n  workflow_dispatch:`);
      assert.throws(
        () => assertExactTriggers(mutated, ["workflow_dispatch"]),
        /triggers must be exactly/,
      );
    }
  });

  test("enforces explicit operator acknowledgement before checkout and fail-closed boolean opt-ins on both jobs", () => {
    const active = stripComments(yml);
    const onBlock = blockAt(active, "on:", 0);
    assert.ok(onBlock, "`on:` block not found");

    const confirmBlock = blockAt(onBlock, "confirm_authorized_smoke:", 6);
    assert.ok(confirmBlock, "must declare confirm_authorized_smoke input");
    assert.match(confirmBlock, /required:\s*true/, "confirm_authorized_smoke must be required: true");

    for (const [inputName, jobKey] of [
      ["run_devnet_smoke", "devnet-evidence-path"],
      ["run_mainnet_discovery", "mainnet-discovery"],
    ] as const) {
      const inputBlock = blockAt(onBlock, `${inputName}:`, 6);
      assert.ok(inputBlock, `must declare ${inputName} input`);
      assert.match(inputBlock, /type:\s*boolean/, `${inputName} must be a boolean input`);
      assert.match(inputBlock, /default:\s*false/, `${inputName} must default to false (fail-closed)`);

      const jobBlock = blockAt(active, `${jobKey}:`, 2);
      assert.ok(jobBlock, `job \`${jobKey}\` not found`);
      assert.match(
        jobBlock,
        new RegExp(`^\\s+if:\\s*\\$\\{\\{\\s*inputs\\.${inputName}\\s*==\\s*true\\s*\\}\\}`, "m"),
        `job \`${jobKey}\` must be gated behind inputs.${inputName} == true`,
      );
      const guardPos = jobBlock.indexOf("Verify explicit operator acknowledgement");
      const checkoutPos = jobBlock.indexOf("actions/checkout@");
      assert.ok(
        guardPos > 0 && checkoutPos > guardPos,
        `job \`${jobKey}\` must verify explicit operator acknowledgement before checkout`,
      );
      assert.match(
        jobBlock,
        /I acknowledge separately authorized public-RPC smoke/,
        `job \`${jobKey}\` must enforce exact operator acknowledgement phrase`,
      );
    }
  });
});

describe("scheduled-evidence-smoke.yml — DEF-6 pipeline failure propagation", () => {
  test("workflow retains least-privilege permissions and both smoke jobs", () => {
    assert.match(yml, /^name: scheduled-evidence-smoke$/m, "workflow name must be `scheduled-evidence-smoke`");
    assert.match(yml, /^permissions:\n  contents: read$/m, "top-level permissions must remain `contents: read`");
    assert.match(yml, /^  devnet-evidence-path:$/m, "job `devnet-evidence-path` must exist");
    assert.match(yml, /^  mainnet-discovery:$/m, "job `mainnet-discovery` must exist");
  });

  test("every `| tee` pipeline step explicitly sets `shell: bash` and `set -o pipefail` before invoking the CLI", () => {
    const teeSteps = extractTeeSteps(yml);
    assert.equal(
      teeSteps.length,
      2,
      `expected 2 \`| tee\` CLI steps (verify-path and discover); found: ${teeSteps.map((s) => s.stepName).join(", ")}`,
    );

    for (const { stepName, block } of teeSteps) {
      assert.match(
        block,
        /^\s+shell:\s*bash\s*$/m,
        `step "${stepName}" must declare \`shell: bash\` explicitly`,
      );
      const pipefailIdx = block.search(/^\s+set\s+-o\s+pipefail\s*$/m);
      const teeIdx = block.search(/\|\s*tee\b/);
      assert.ok(
        pipefailIdx >= 0,
        `step "${stepName}" must enable \`set -o pipefail\` so tee cannot mask CLI failures`,
      );
      assert.ok(
        pipefailIdx < teeIdx,
        `step "${stepName}" must enable \`set -o pipefail\` BEFORE the \`| tee\` pipeline`,
      );
    }
  });

  test("deterministic shell check: `set -o pipefail` propagates non-zero CLI exit status through `tee`", () => {
    // Baseline: without pipefail, `/usr/bin/bash -e` masks a failing LHS when piped into tee.
    const masked = spawnSync("bash", ["-e", "-c", "(exit 1) | tee /dev/null"], {
      encoding: "utf8",
    });
    assert.equal(masked.status, 0, "expected bash -e without pipefail to mask exit 1 behind tee");

    // Remediated: with `set -o pipefail`, a failing LHS piped into tee exits non-zero.
    const propagated = spawnSync("bash", ["-e", "-c", "set -o pipefail\n(exit 1) | tee /dev/null"], {
      encoding: "utf8",
    });
    assert.equal(propagated.status, 1, "expected set -o pipefail to propagate exit code 1 through tee");

    // Positive case: a succeeding command piped into tee still exits 0 and preserves output.
    const ok = spawnSync("bash", ["-e", "-c", "set -o pipefail\nprintf 'smoke-ok\\n' | tee /dev/null"], {
      encoding: "utf8",
    });
    assert.equal(ok.status, 0, "expected succeeding command with pipefail + tee to exit 0");
    assert.equal(ok.stdout, "smoke-ok\n", "expected stdout to be preserved through tee");
  });
});

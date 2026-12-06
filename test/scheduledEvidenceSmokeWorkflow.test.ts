// SPDX-License-Identifier: Apache-2.0
//
// DEF-6 regression battery — scheduled-evidence-smoke pipeline failure propagation.
//
// Recording: GitHub Actions on ubuntu-latest invokes `run:` steps with
// `/usr/bin/bash -e {0}` (without `pipefail`) unless `shell: bash` or
// `set -o pipefail` is explicitly set. In runs #32–#40, `src/cli.ts discover`
// exited non-zero on HTTP 429, but `| tee discovery-report.txt` masked the
// failure so "Run one discovery cycle" reported `success` and only the
// downstream `cat data/discovery-summary.json` step failed.
//
// This battery validates `.github/workflows/scheduled-evidence-smoke.yml`
// offline (no YAML dependency, no network) and deterministically verifies
// bash pipeline exit-status propagation with `set -o pipefail`.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const WORKFLOW_PATH = "../.github/workflows/scheduled-evidence-smoke.yml";
const yml = readFileSync(new URL(WORKFLOW_PATH, import.meta.url), "utf8");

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

describe("scheduled-evidence-smoke.yml — DEF-6 pipeline failure propagation", () => {
  test("workflow retains least-privilege permissions and both scheduled smoke jobs", () => {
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

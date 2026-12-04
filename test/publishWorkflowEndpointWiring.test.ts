// SPDX-License-Identifier: Apache-2.0
//
// D5 Track B — STATIC production-workflow integration validation.
//
// The endpoint-independence guard can pass every unit test with both
// environment variables set and STILL be inert in production if the
// publication workflow never forwards the producer's `SNAPSHOTTER_RPC_URL`
// to the publication step. A unit test of the comparison function alone is
// therefore insufficient: this test parses the live workflow text and
// proves the actual production wiring:
//
//   1. The publication step receives BOTH endpoint variables
//      (`SNAPSHOTTER_RPC_URL` and `GY_REVALIDATION_RPC_URL`), each mapped
//      from its own repository secret.
//   2. The publication step invokes the production publication CLI
//      (`src/claimsPublishCli.ts`), which builds and runs the independent
//      revalidation gate (the `--handoff-only` read-only pre-flight is NOT
//      the publication step).
//   3. No secret value is ever printed or exposed: `${{ secrets.* }}`
//      expressions appear ONLY in `env:` blocks — never interpolated into
//      a `run:` script, never used as a command-line argument, and never
//      declared as a credential-bearing workflow_dispatch input.
//   4. The workflow cannot silently bypass the guard when configuration is
//      absent: the publication CLI itself fails closed on a missing or
//      malformed endpoint (source-level assertion), so an unprovisioned
//      secret ABORTS the publication instead of degrading the guard.
//
// This mirrors the repository's existing workflow-validation convention
// (test/claimsReview.test.ts reads the workflow YAML as text and asserts
// on it) — no YAML dependency, no network, fully offline.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const WORKFLOW_PATH = "../.github/workflows/publish-claims-artifact.yml";
const CLI_PATH = "../src/claimsPublishCli.ts";

const yml = readFileSync(new URL(WORKFLOW_PATH, import.meta.url), "utf8");
const cliSource = readFileSync(new URL(CLI_PATH, import.meta.url), "utf8");

const PUBLISH_STEP_MARKER = "name: Publish (draft-first, immutable, stable-pointer promotion)";

/** Extract the text of a named step (from its `- name:` line to the next same-or-less-indented `- name:` line). */
function stepBlock(stepNameMarker: string): string {
  const lines = yml.split("\n");
  const start = lines.findIndex((l) => l.includes(stepNameMarker));
  assert.ok(start >= 0, `step not found in workflow: ${stepNameMarker}`);
  const indent = (lines[start] ?? "").indexOf("-");
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^\s*-\s+name:/.test(line) && line.indexOf("-") <= indent) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

/** All `run:` block bodies in the given text (from `run: |` to the next line at the same indentation). */
function runBlocks(text: string): string[] {
  const lines = text.split("\n");
  const blocks: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const marker = lines[i] ?? "";
    if (!/^\s*run:\s*(\||-)?\s*$/.test(marker)) continue;
    const indent = marker.indexOf("run:");
    const block: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j] ?? "";
      const trimmed = line.trim();
      if (trimmed.length > 0) {
        const firstChar = trimmed[0];
        if (firstChar !== undefined && line.indexOf(firstChar) <= indent) break;
      }
      block.push(line);
    }
    blocks.push(block.join("\n"));
  }
  return blocks;
}

describe("publish-claims-artifact workflow — production endpoint wiring (D5 Track B)", () => {
  const publishStep = stepBlock(PUBLISH_STEP_MARKER);

  test("the publication step receives BOTH endpoint variables from their secrets", () => {
    assert.match(
      publishStep,
      /^\s*GY_REVALIDATION_RPC_URL:\s*\$\{\{ secrets\.GY_REVALIDATION_RPC_URL \}\}\s*$/m,
      "the publication step must map GY_REVALIDATION_RPC_URL from the repository secret",
    );
    assert.match(
      publishStep,
      /^\s*SNAPSHOTTER_RPC_URL:\s*\$\{\{ secrets\.SNAPSHOTTER_RPC_URL \}\}\s*$/m,
      "the publication step must map SNAPSHOTTER_RPC_URL from the repository secret — without it the endpoint-independence guard is silently inert in production",
    );
  });

  test("the producer endpoint is forwarded to the SAME step that performs the revalidation", () => {
    // One step carries both variables AND invokes the publication CLI: the
    // guard therefore compares both values in the exact execution context
    // in which the independent revalidation runs.
    assert.match(publishStep, /src\/claimsPublishCli\.ts/, "the publication step must invoke the production publication CLI");
    assert.doesNotMatch(publishStep, /--handoff-only/, "the publication step must not be the read-only pre-flight");
    assert.ok(
      publishStep.includes("SNAPSHOTTER_RPC_URL:") && publishStep.includes("GY_REVALIDATION_RPC_URL:"),
      "both endpoint variables and the CLI invocation must live in the same step",
    );
  });

  test("no secret expression is interpolated into any run: script (env-only forwarding)", () => {
    const fullRun = runBlocks(yml).join("\n");
    assert.doesNotMatch(fullRun, /\$\{\{\s*secrets\./, "secrets must never be interpolated into shell text");
    assert.doesNotMatch(fullRun, /--\S*\s*"\$\{/, "no command-line argument may expand a secret-bearing template");
  });

  test("the producer endpoint is NOT a credential-bearing workflow_dispatch input", () => {
    const inputsStart = yml.indexOf("workflow_dispatch:");
    const inputsEnd = yml.indexOf("permissions:");
    assert.ok(inputsStart >= 0 && inputsEnd > inputsStart, "workflow_dispatch inputs block not found");
    const inputs = yml.slice(inputsStart, inputsEnd);
    assert.doesNotMatch(inputs, /SNAPSHOTTER_RPC_URL/, "credential-bearing URLs must never cross as dispatch inputs");
    assert.doesNotMatch(inputs, /GY_REVALIDATION_RPC_URL/, "credential-bearing URLs must never cross as dispatch inputs");
  });

  test("the workflow cannot silently bypass the guard when configuration is absent", () => {
    // The publication CLI itself fails closed on a missing or malformed
    // endpoint: an unprovisioned secret therefore ABORTS the publication
    // (at the required-environment gate, before the handoff and before any
    // side effect) instead of silently deactivating the guard.
    assert.match(
      cliSource,
      /SNAPSHOTTER_RPC_URL is required in the production publication path/,
      "the production CLI must fail closed when SNAPSHOTTER_RPC_URL is absent",
    );
    assert.match(cliSource, /requireProductionProducerRpcUrl/, "the production CLI must route the producer endpoint through the required-environment gate");
    assert.match(cliSource, /assertRevalidationEndpointIndependence/, "the production CLI must run the endpoint-independence guard");
  });

  test("secret discipline: the workflow text never echoes or logs an endpoint value", () => {
    for (const forbidden of ["echo $SNAPSHOTTER_RPC_URL", "echo \"$SNAPSHOTTER_RPC_URL\"", "printenv SNAPSHOTTER_RPC_URL"]) {
      assert.equal(yml.includes(forbidden), false, `the workflow must never print the endpoint: ${forbidden}`);
    }
  });
});

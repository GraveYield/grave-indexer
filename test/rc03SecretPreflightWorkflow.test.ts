// SPDX-License-Identifier: Apache-2.0
//
// Validation tests for `.github/workflows/rc03-secret-preflight.yml`.
// Inspects the declared workflow structure and executes the embedded Node
// validation snippet locally against synthetic inputs in an isolated
// environment (no inherited secrets, no network/RPC, no workflow dispatch).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

interface Workflow {
  name: string;
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<
    string,
    {
      name?: string;
      permissions?: Record<string, string>;
      steps: Array<Record<string, unknown>>;
    }
  >;
}

const WORKFLOW_PATH = "../.github/workflows/rc03-secret-preflight.yml";
const SAFE_PASS_LINES = [
  "SNAPSHOTTER_RPC_URL: PRESENT_AND_FORMAT_VALID",
  "GY_REVALIDATION_RPC_URL: PRESENT_AND_FORMAT_VALID",
  "GY_CLAIMS_PRODUCER_TOKEN: PRESENT_NONEMPTY",
  "ENDPOINT_HOST_INDEPENDENCE: PASS",
];
const SAFE_PASS_STDOUT = `${SAFE_PASS_LINES.join("\n")}\n`;
const SAFE_STDOUT_LINE_RE =
  /^(SNAPSHOTTER_RPC_URL: PRESENT_AND_FORMAT_VALID|GY_REVALIDATION_RPC_URL: PRESENT_AND_FORMAT_VALID|GY_CLAIMS_PRODUCER_TOKEN: PRESENT_NONEMPTY|ENDPOINT_HOST_INDEPENDENCE: PASS)$/;
const SAFE_STDERR_LINE_RE =
  /^(SNAPSHOTTER_RPC_URL|GY_REVALIDATION_RPC_URL|GY_CLAIMS_PRODUCER_TOKEN|ENDPOINT_HOST_INDEPENDENCE): FAIL \([a-zA-Z0-9 ()-]+\)$/;

function assertOnlySafeLines(res: { stdout: string; stderr: string }): void {
  const outLines = res.stdout.trim() === "" ? [] : res.stdout.trim().split("\n");
  for (const line of outLines) {
    assert.match(line, SAFE_STDOUT_LINE_RE);
  }
  const errLines = res.stderr.trim() === "" ? [] : res.stderr.trim().split("\n");
  assert.ok(errLines.length > 0, "expected at least one static failure line on stderr");
  for (const line of errLines) {
    assert.match(line, SAFE_STDERR_LINE_RE);
  }
}

function loadWorkflow(): { raw: string; wf: Workflow } {
  const raw = readFileSync(new URL(WORKFLOW_PATH, import.meta.url), "utf8");
  const pyScript = [
    "import sys, yaml, json",
    "d = yaml.safe_load(sys.stdin.read())",
    "if True in d: d['on'] = d.pop(True)",
    "print(json.dumps(d))",
  ].join("\n");
  const json = execFileSync("python3", ["-c", pyScript], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    input: raw,
  });
  return { raw, wf: JSON.parse(json) as Workflow };
}

function extractNodeScript(runText: string): string {
  const match = runText.match(/node - << 'EOF'\n([\s\S]*?)\nEOF\s*$/);
  assert.ok(match && match[1], "expected embedded `node - << 'EOF'` script in run block");
  return match[1];
}

function runPreflightScript(
  script: string,
  env: Record<string, string | undefined>,
): { status: number | null; stdout: string; stderr: string } {
  const cleanEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined) cleanEnv[k] = v;
  }
  const res = spawnSync(process.execPath, ["-e", script], {
    env: cleanEnv,
    encoding: "utf8",
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

describe("rc03-secret-preflight workflow (indexer)", () => {
  const { raw, wf } = loadWorkflow();
  const job = wf.jobs["preflight"];
  if (!job) throw new Error("preflight job must exist");
  assert.equal(job.steps.length, 1, "preflight job must have exactly 1 step");
  const step = job.steps[0];
  if (!step) throw new Error("preflight step must exist");
  const runText = step["run"];
  if (typeof runText !== "string") throw new Error("step run must be a string");
  const script = extractNodeScript(runText);

  test("uses workflow_dispatch only with no inputs and empty permissions", () => {
    assert.deepEqual(Object.keys(wf.on), ["workflow_dispatch"]);
    assert.equal(wf.on["workflow_dispatch"], null);
    assert.deepEqual(wf.permissions, {});
  });

  test("references only the three required indexer secrets in env and never GY_CLAIMS_GITHUB_TOKEN", () => {
    const env = (step["env"] ?? {}) as Record<string, unknown>;
    assert.deepEqual(Object.keys(env).sort(), [
      "GY_CLAIMS_PRODUCER_TOKEN",
      "GY_REVALIDATION_RPC_URL",
      "SNAPSHOTTER_RPC_URL",
    ]);
    assert.equal(env["SNAPSHOTTER_RPC_URL"], "${{ secrets.SNAPSHOTTER_RPC_URL }}");
    assert.equal(env["GY_REVALIDATION_RPC_URL"], "${{ secrets.GY_REVALIDATION_RPC_URL }}");
    assert.equal(env["GY_CLAIMS_PRODUCER_TOKEN"], "${{ secrets.GY_CLAIMS_PRODUCER_TOKEN }}");
    assert.doesNotMatch(runText, /\$\{\{[^}]*secrets/);
    assert.doesNotMatch(raw, /secrets\.GY_CLAIMS_GITHUB_TOKEN/);
  });

  test("has no checkout, third-party actions, tracing, RPC, or operational commands", () => {
    for (const stepItem of job.steps) {
      assert.equal(
        stepItem["uses"],
        undefined,
        "must not use third-party actions or actions/checkout",
      );
    }
    assert.doesNotMatch(runText, /\bset -x\b/);
    assert.doesNotMatch(runText, /^\s*(printenv|env|export)\b/m);
    assert.doesNotMatch(
      runText,
      /grave-snapshotter-cli|claimsPublishCli|claimsRevalidationCli|getGenesisHash/,
    );
    assert.doesNotMatch(runText, /\b(curl|wget|fetch\(|https\.request|http\.request)\b/);
  });

  test("fails closed when any required secret is missing, empty, or whitespace-only", () => {
    const valid = {
      SNAPSHOTTER_RPC_URL: "https://producer.example.com/rpc",
      GY_REVALIDATION_RPC_URL: "https://reval.example.com/rpc",
      GY_CLAIMS_PRODUCER_TOKEN: "synthetic_token_value",
    };

    for (const key of [
      "SNAPSHOTTER_RPC_URL",
      "GY_REVALIDATION_RPC_URL",
      "GY_CLAIMS_PRODUCER_TOKEN",
    ] as const) {
      for (const bad of [undefined, "", "   ", "\t\n"]) {
        const res = runPreflightScript(script, { ...valid, [key]: bad });
        assert.equal(res.status, 1, `expected failure for ${key}=${JSON.stringify(bad)}`);
        assertOnlySafeLines(res);
        assert.match(res.stderr, new RegExp(`^${key}: FAIL`, "m"));
      }
    }
  });

  test("fails closed on malformed, non-http(s), or hostname-less URLs with static output", () => {
    const valid = {
      SNAPSHOTTER_RPC_URL: "https://producer.example.com/rpc",
      GY_REVALIDATION_RPC_URL: "https://reval.example.com/rpc",
      GY_CLAIMS_PRODUCER_TOKEN: "synthetic_token_value",
    };

    const badUrls = [
      "not-a-url",
      "ws://rpc.example.com",
      "wss://rpc.example.com",
      "ftp://rpc.example.com",
      "https://",
      "http://:8899",
    ];
    for (const key of ["SNAPSHOTTER_RPC_URL", "GY_REVALIDATION_RPC_URL"] as const) {
      for (const bad of badUrls) {
        const res = runPreflightScript(script, { ...valid, [key]: bad });
        assert.equal(res.status, 1, `expected failure for ${key}=${bad}`);
        assertOnlySafeLines(res);
        assert.match(res.stderr, new RegExp(`^${key}: FAIL`, "m"));
      }
    }
  });

  test("fails closed when normalized producer and revalidation hostnames are equal", () => {
    const sameHostPairs: Array<[string, string]> = [
      ["https://shared.example.com/a", "https://shared.example.com/b"],
      ["http://shared.example.com:8899/rpc", "https://shared.example.com:443/other"],
      ["https://user:pass@Shared.Example.COM./rpc", "https://shared.example.com/rpc?k=1"],
    ];
    for (const [prod, reval] of sameHostPairs) {
      const res = runPreflightScript(script, {
        SNAPSHOTTER_RPC_URL: prod,
        GY_REVALIDATION_RPC_URL: reval,
        GY_CLAIMS_PRODUCER_TOKEN: "synthetic_token_value",
      });
      assert.equal(res.status, 1);
      assertOnlySafeLines(res);
      assert.match(res.stderr, /^ENDPOINT_HOST_INDEPENDENCE: FAIL/m);
    }
  });

  test("passes when secrets are valid and hostnames differ, with input-invariant static stdout", () => {
    const first = runPreflightScript(script, {
      SNAPSHOTTER_RPC_URL: "https://mainnet.helius-rpc.example/?api-key=TEST_HELIUS_KEY",
      GY_REVALIDATION_RPC_URL: "https://solana-mainnet.g.alchemy.example/v2/TEST_ALCHEMY_KEY",
      GY_CLAIMS_PRODUCER_TOKEN: "github_pat_TEST_SYNTHETIC_TOKEN",
    });
    const second = runPreflightScript(script, {
      SNAPSHOTTER_RPC_URL: "http://node-alpha.invalid:8899/path?token=OTHER_KEY_1",
      GY_REVALIDATION_RPC_URL: "https://node-beta.invalid/v1/OTHER_KEY_2",
      GY_CLAIMS_PRODUCER_TOKEN: "github_pat_OTHER_SYNTHETIC_TOKEN",
    });
    assert.equal(first.status, 0);
    assert.equal(first.stderr, "");
    assert.equal(first.stdout, SAFE_PASS_STDOUT);
    assert.equal(second.status, 0);
    assert.equal(second.stderr, "");
    assert.equal(second.stdout, first.stdout);
  });
});

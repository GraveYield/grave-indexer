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

function loadWorkflow(): { raw: string; wf: Workflow } {
  const raw = readFileSync(new URL(WORKFLOW_PATH, import.meta.url), "utf8");
  const json = execFileSync(
    "python3",
    [
      "-c",
      "import sys,yaml,json;d=yaml.safe_load(sys.stdin.read());\nif True in d: d['on']=d.pop(True)\nprint(json.dumps(d))",
    ],
    { encoding: "utf8", maxBuffer: 8 * 1024 * 1024, input: raw },
  );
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
  assert.ok(job, "preflight job must exist");
  assert.equal(job.steps.length, 1, "preflight job must have exactly 1 step");
  const step = job.steps[0];
  const runText = step["run"];
  assert.equal(typeof runText, "string");
  const script = extractNodeScript(runText as string);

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
    assert.doesNotMatch(runText as string, /\$\{\{[^}]*secrets/);
    assert.doesNotMatch(raw, /secrets\.GY_CLAIMS_GITHUB_TOKEN/);
  });

  test("has no checkout, third-party actions, tracing, RPC, or operational commands", () => {
    for (const stepItem of job.steps) {
      assert.equal(stepItem["uses"], undefined, "must not use third-party actions or actions/checkout");
    }
    assert.doesNotMatch(runText as string, /\bset -x\b/);
    assert.doesNotMatch(runText as string, /^\s*(printenv|env|export)\b/m);
    assert.doesNotMatch(
      runText as string,
      /grave-snapshotter-cli|claimsPublishCli|claimsRevalidationCli|getGenesisHash/,
    );
    assert.doesNotMatch(runText as string, /\b(curl|wget|fetch\(|https\.request|http\.request)\b/);
  });

  test("fails closed when any required secret is missing, empty, or whitespace-only", () => {
    const valid = {
      SNAPSHOTTER_RPC_URL: "https://producer.example.com/rpc",
      GY_REVALIDATION_RPC_URL: "https://reval.example.com/rpc",
      GY_CLAIMS_PRODUCER_TOKEN: "synthetic_token_value",
    };

    for (const key of ["SNAPSHOTTER_RPC_URL", "GY_REVALIDATION_RPC_URL", "GY_CLAIMS_PRODUCER_TOKEN"] as const) {
      for (const bad of [undefined, "", "   ", "\t\n"]) {
        const res = runPreflightScript(script, { ...valid, [key]: bad });
        assert.equal(res.status, 1, `expected failure for ${key}=${JSON.stringify(bad)}`);
        assert.match(res.stderr, new RegExp(`^${key}: FAIL`, "m"));
        assert.ok(!res.stdout.includes("synthetic_token_value"));
        assert.ok(!res.stderr.includes("synthetic_token_value"));
      }
    }
  });

  test("fails closed on malformed, non-http(s), or hostname-less URLs without echoing values", () => {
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
        assert.match(res.stderr, new RegExp(`^${key}: FAIL`, "m"));
        assert.ok(!res.stderr.includes(bad), "error output must never echo the input URL");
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
      assert.match(res.stderr, /^ENDPOINT_HOST_INDEPENDENCE: FAIL/m);
      assert.ok(!res.stderr.includes("shared.example.com"));
      assert.ok(!res.stdout.includes("synthetic_token_value"));
    }
  });

  test("passes when all three secrets are valid and normalized hostnames differ, emitting only safe status lines", () => {
    const res = runPreflightScript(script, {
      SNAPSHOTTER_RPC_URL: "https://mainnet.helius-rpc.example/?api-key=TEST_HELIUS_KEY",
      GY_REVALIDATION_RPC_URL: "https://solana-mainnet.g.alchemy.example/v2/TEST_ALCHEMY_KEY",
      GY_CLAIMS_PRODUCER_TOKEN: "github_pat_TEST_SYNTHETIC_TOKEN",
    });
    assert.equal(res.status, 0);
    assert.equal(res.stderr, "");
    const lines = res.stdout.trim().split("\n");
    assert.deepEqual(lines, [
      "SNAPSHOTTER_RPC_URL: PRESENT_AND_FORMAT_VALID",
      "GY_REVALIDATION_RPC_URL: PRESENT_AND_FORMAT_VALID",
      "GY_CLAIMS_PRODUCER_TOKEN: PRESENT_NONEMPTY",
      "ENDPOINT_HOST_INDEPENDENCE: PASS",
    ]);
    for (const secretFragment of [
      "TEST_HELIUS_KEY",
      "TEST_ALCHEMY_KEY",
      "TEST_SYNTHETIC_TOKEN",
      "helius-rpc.example",
      "alchemy.example",
    ]) {
      assert.ok(!res.stdout.includes(secretFragment));
      assert.ok(!res.stderr.includes(secretFragment));
    }
  });
});

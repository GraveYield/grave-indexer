// SPDX-License-Identifier: Apache-2.0
//
// D5 Track B — revalidation endpoint-independence guard tests.
//
// The guard (`assertRevalidationEndpointIndependence`) fail-closes the
// concrete misconfiguration where `GY_REVALIDATION_RPC_URL` is pointed at the
// PRODUCER's endpoint (`SNAPSHOTTER_RPC_URL`): same URL, or the same
// host:port under a different scheme, path, port spelling, or credential.
// Independence of two DIFFERENT hosts remains an operational/owner control —
// the guard cannot and must not claim to prove provider independence; it only
// guarantees that a second request to the SAME endpoint can never be
// presented as independent evidence.
//
// PRODUCTION WIRING: the production publication path
// (`revalidationGateFromEnv` in src/claimsPublishCli.ts) additionally
// REQUIRES `SNAPSHOTTER_RPC_URL` to be present and parseable — a missing or
// malformed producer configuration must never silently disable the guard in
// the execution that actually performs the revalidation. (The standalone
// revalidation CLI keeps the guard as defense in depth only, since it can
// legitimately run outside the publication context.) The production
// workflow forwards the producer endpoint from the `SNAPSHOTTER_RPC_URL`
// secret — its wiring is validated statically by
// test/publishWorkflowEndpointWiring.test.ts.
//
// SECRET DISCIPLINE is part of the contract: no error message may quote an
// endpoint URL, a host name, or any credential-bearing material.

import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  ClaimsRevalidationError,
  REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
  REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE,
  assertRevalidationEndpointIndependence,
  revalidationEndpointIdentityKey,
} from "../src/claimsRevalidation.js";
import { ClaimsPublicationError } from "../src/claimsPublication.js";
import { revalidationGateFromEnv } from "../src/claimsPublishCli.js";

// Fake-but-shape-valid handoff: the guard must run BEFORE any handoff field
// is consulted (it is consulted only after the guard in the CLI wiring).
const HANDOFF = {
  bytes: new Uint8Array(0),
  artifactId: "test-artifact",
  artifactName: "claims-artifact.json",
  artifactSha256Hex: "0".repeat(64),
  artifactZipByteLength: 0,
  runHeadSha: "0".repeat(40),
  runId: "0",
  runAttempt: "1",
  trustedProducer: false,
  sinkLedgerBytes: null,
} as unknown as Parameters<typeof revalidationGateFromEnv>[0];

describe("revalidationEndpointIdentityKey", () => {
  test("reduces to the hostname — scheme, port, path, userinfo and query are stripped", () => {
    assert.equal(revalidationEndpointIdentityKey("https://api.example.com/v1?api-key=SECRET"), "api.example.com");
    assert.equal(revalidationEndpointIdentityKey("http://api.example.com:8080"), "api.example.com");
    assert.equal(revalidationEndpointIdentityKey("https://user:pass@api.example.com/anything"), "api.example.com");
    assert.equal(revalidationEndpointIdentityKey("HTTPS://API.EXAMPLE.COM"), "api.example.com");
  });

  test("unparseable or non-http(s) inputs return null (constructor's business)", () => {
    assert.equal(revalidationEndpointIdentityKey("not a url"), null);
    assert.equal(revalidationEndpointIdentityKey("ftp://api.example.com"), null);
    assert.equal(revalidationEndpointIdentityKey(""), null);
    assert.equal(revalidationEndpointIdentityKey("   "), null);
  });
});

describe("assertRevalidationEndpointIndependence", () => {
  const REVAL = "https://reval.example.com/v2";
  const PRODUCER = "https://producer.example.com";

  test("different hosts pass", () => {
    assert.doesNotThrow(() => assertRevalidationEndpointIndependence({ revalidationRpcUrl: REVAL, producerRpcUrl: PRODUCER }));
  });

  test("the exact same URL fails closed", () => {
    assert.throws(
      () => assertRevalidationEndpointIndependence({ revalidationRpcUrl: PRODUCER, producerRpcUrl: PRODUCER }),
      (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
    );
  });

  test("same host under a different scheme, port spelling, path, or credential fails closed", () => {
    for (const producerVariant of [
      "http://reval.example.com", // different scheme, default port
      "https://reval.example.com:8443/other-path", // different port + path
      "https://token123@reval.example.com/v1?k=SECRET", // userinfo + query + different path
      "https://reval.example.com/", // trailing slash only
    ]) {
      assert.throws(
        () => assertRevalidationEndpointIndependence({ revalidationRpcUrl: REVAL, producerRpcUrl: producerVariant }),
        (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
        `variant must fail closed: ${producerVariant.replaceAll("token123", "***").replaceAll("SECRET", "***")}`,
      );
    }
  });

  test("a different port on the SAME host fails closed too — ports are not an escape hatch", () => {
    assert.throws(
      () => assertRevalidationEndpointIndependence({ revalidationRpcUrl: "https://reval.example.com./", producerRpcUrl: "https://reval.example.com" }),
      (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
    );
    assert.throws(
      () => assertRevalidationEndpointIndependence({ revalidationRpcUrl: "https://reval.example.com", producerRpcUrl: "https://reval.example.com:8443" }),
      (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
    );
  });

  test("an absent or blank producer URL passes through (nothing comparable)", () => {
    for (const producer of [undefined, null, "", "   "]) {
      assert.doesNotThrow(() =>
        assertRevalidationEndpointIndependence({ revalidationRpcUrl: REVAL, producerRpcUrl: producer as string | null | undefined }),
      );
    }
  });

  test("a SET but unparseable producer URL fails closed — independence is never silently assumed", () => {
    for (const producer of ["not a url", "ftp://x.example.com", "   garbage   "]) {
      assert.throws(
        () => assertRevalidationEndpointIndependence({ revalidationRpcUrl: REVAL, producerRpcUrl: producer }),
        (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE,
        `set-but-unparseable producer URL must fail closed: ${producer}`,
      );
    }
  });

  test("secret discipline: the error message never quotes a URL, host, or credential", () => {
    try {
      assertRevalidationEndpointIndependence({
        revalidationRpcUrl: "https://reval.example.com/v2?api-key=SUPERSECRET",
        producerRpcUrl: "https://user:hunter2@reval.example.com",
      });
      assert.fail("expected the guard to throw");
    } catch (err) {
      assert.ok(err instanceof ClaimsRevalidationError);
      const msg = err.message;
      assert.equal(msg.includes("reval.example.com"), false);
      assert.equal(msg.includes("SUPERSECRET"), false);
      assert.equal(msg.includes("hunter2"), false);
      assert.equal(msg.includes("https://"), false);
    }
  });
});

describe("production CLI wiring — revalidationGateFromEnv", () => {
  const ENV_KEYS = ["GY_REVALIDATION_RPC_URL", "SNAPSHOTTER_RPC_URL"] as const;

  function withEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>, fn: () => void): void {
    const saved = ENV_KEYS.map((k) => [k, process.env[k]] as const);
    try {
      for (const k of ENV_KEYS) {
        if (values[k] === undefined) delete process.env[k];
        else process.env[k] = values[k];
      }
      fn();
    } finally {
      for (const [k, v] of saved) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  }

  test("a missing GY_REVALIDATION_RPC_URL still fails closed first (no skip path)", () => {
    withEnv({ GY_REVALIDATION_RPC_URL: "", SNAPSHOTTER_RPC_URL: "https://producer.example.com" }, () => {
      assert.throws(
        () => revalidationGateFromEnv(HANDOFF),
        (err: unknown) => err instanceof ClaimsPublicationError,
      );
    });
  });

  test("revalidation endpoint equal to the producer endpoint fails closed BEFORE the gate is built", () => {
    withEnv(
      { GY_REVALIDATION_RPC_URL: "https://same.example.com/rpc", SNAPSHOTTER_RPC_URL: "https://same.example.com/other" },
      () => {
        assert.throws(
          () => revalidationGateFromEnv(HANDOFF),
          (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
        );
      },
    );
  });

  test("a genuinely different host builds the gate object (no network I/O here)", () => {
    withEnv(
      { GY_REVALIDATION_RPC_URL: "https://reval.example.com/rpc", SNAPSHOTTER_RPC_URL: "https://producer.example.com" },
      () => {
        const gate = revalidationGateFromEnv(HANDOFF);
        assert.equal(typeof gate.verify, "function");
      },
    );
  });

  test("a missing SNAPSHOTTER_RPC_URL fails closed in the production wiring — the guard cannot be silently disabled by absent configuration", () => {
    withEnv({ GY_REVALIDATION_RPC_URL: "https://reval.example.com/rpc", SNAPSHOTTER_RPC_URL: undefined }, () => {
      assert.throws(
        () => revalidationGateFromEnv(HANDOFF),
        (err: unknown) =>
          err instanceof ClaimsPublicationError && err.message.includes("SNAPSHOTTER_RPC_URL is required"),
      );
    });
  });

  test("a malformed (set but unparseable) SNAPSHOTTER_RPC_URL fails closed in the production wiring", () => {
    for (const producer of ["not a url", "ftp://producer.example.com"]) {
      withEnv({ GY_REVALIDATION_RPC_URL: "https://reval.example.com/rpc", SNAPSHOTTER_RPC_URL: producer }, () => {
        assert.throws(
          () => revalidationGateFromEnv(HANDOFF),
          (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_PRODUCER_UNPARSEABLE,
        );
      });
    }
  });

  test("a same-host rejection performs NO RPC access and produces NO publication side effect", () => {
    const realFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async (..._args: Parameters<typeof fetch>) => {
      fetchCalls += 1;
      throw new Error("network access attempted during the same-host rejection");
    }) as typeof fetch;
    try {
      // The guard rejects synchronously BEFORE the revalidation gate object
      // is built; gate.verify (the sole RPC entry of the publication path)
      // can therefore never run, and nothing else in this wiring touches
      // the network or the release store.
      withEnv({ GY_REVALIDATION_RPC_URL: "https://same.example.com/rpc", SNAPSHOTTER_RPC_URL: "https://same.example.com/producer" }, () => {
        assert.throws(
          () => revalidationGateFromEnv(HANDOFF),
          (err: unknown) => err instanceof ClaimsRevalidationError && err.code === REVALIDATION_ENDPOINT_NOT_INDEPENDENT,
        );
      });
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.equal(fetchCalls, 0);
  });
});

// SPDX-License-Identifier: Apache-2.0
//
// rpcTransport — bounded retries, exponential backoff with jitter,
// Retry-After support, deadlines, typed exhaustion, secret-free errors,
// the provider-aware rate governor and bounded-concurrency mapping.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  DEFAULT_BASE_DELAY_MS,
  DEFAULT_DEADLINE_MS,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_MAX_DELAY_MS,
  RpcDeadlineExceededError,
  RpcRetryExhaustedError,
  backoffDelayMs,
  extractJsonRpcMethod,
  getRpcTransportMetrics,
  governed,
  governorInFlight,
  mapWithConcurrency,
  parseRetryAfter,
  resetGovernors,
  resetRpcTransportMetrics,
  resolveTransportOptions,
  rpcJsonRequest,
  sanitizeProviderText,
  type RpcAttemptTelemetry,
} from "../src/rpcTransport.js";

/** Deterministic RNG (jitter = 0) and instant sleep. */
const rng = (): number => 0;
const sleep = (): Promise<void> => Promise.resolve();
const now = (): number => Date.now();

const T = { maxAttempts: 4, baseDelayMs: 10, maxDelayMs: 50, deadlineMs: 5_000, rng, sleep, now, onTelemetry: () => {} };

/** A Response with the given status/headers/body. */
function res(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers,
  });
}

describe("rpcTransport — retry-aware request", () => {
  test("first-try success returns the parsed body with no retries", async () => {
    let calls = 0;
    const out = await rpcJsonRequest("https://api.mainnet-beta.solana.com", { x: 1 }, {
      ...T,
      fetchImpl: (async () => {
        calls++;
        return res(200, { jsonrpc: "2.0", id: 1, result: { ok: true } });
      }) as typeof fetch,
    });
    assert.equal(calls, 1);
    assert.deepEqual(out, { jsonrpc: "2.0", id: 1, result: { ok: true } });
  });

  test("HTTP 429 retries within the budget and then succeeds", async () => {
    const statuses: number[] = [];
    let calls = 0;
    const out = await rpcJsonRequest("https://api.mainnet-beta.solana.com", {}, {
      ...T,
      fetchImpl: (async () => {
        calls++;
        statuses.push(calls);
        return calls < 3 ? res(429, "rate limited") : res(200, { result: 42 });
      }) as typeof fetch,
    });
    assert.equal(calls, 3);
    assert.deepEqual(out, { result: 42 });
  });

  test("Retry-After is honored when shorter than the deadline", async () => {
    const delays: number[] = [];
    let calls = 0;
    await rpcJsonRequest("https://api.mainnet-beta.solana.com", {}, {
      ...T,
      sleep: async (ms) => {
        delays.push(ms);
      },
      fetchImpl: (async () => {
        calls++;
        return calls < 2 ? res(429, "", { "retry-after": "2" }) : res(200, {});
      }) as typeof fetch,
    });
    assert.deepEqual(delays, [2_000]);
  });

  test("budget exhaustion raises the TYPED RpcRetryExhaustedError (never a fake success)", async () => {
    let calls = 0;
    await assert.rejects(
      rpcJsonRequest("https://api.mainnet-beta.solana.com", {}, {
        ...T,
        fetchImpl: (async () => {
          calls++;
          return res(429, "");
        }) as typeof fetch,
      }),
      (err: unknown) => {
        assert.ok(err instanceof RpcRetryExhaustedError);
        assert.equal(err.attempts, 4);
        assert.equal(err.lastHttpStatus, 429);
        return true;
      },
    );
    assert.equal(calls, 4);
  });

  test("exhaustion on transport failure carries lastHttpStatus 0", async () => {
    await assert.rejects(
      rpcJsonRequest("https://api.mainnet-beta.solana.com", {}, {
        ...T,
        fetchImpl: (async () => {
          throw new Error("ECONNRESET");
        }) as typeof fetch,
      }),
      (err: unknown) => err instanceof RpcRetryExhaustedError && err.lastHttpStatus === 0,
    );
  });

  test("non-retryable HTTP status fails immediately (no retry burn)", async () => {
    let calls = 0;
    await assert.rejects(
      rpcJsonRequest("https://api.mainnet-beta.solana.com", {}, {
        ...T,
        fetchImpl: (async () => {
          calls++;
          return res(401, "unauthorized");
        }) as typeof fetch,
      }),
      /HTTP 401.*non-retryable/,
    );
    assert.equal(calls, 1);
  });

  test("an exhausted deadline raises the TYPED RpcDeadlineExceededError", async () => {
    let clock = 0;
    await assert.rejects(
      rpcJsonRequest("https://api.mainnet-beta.solana.com", {}, {
        ...T,
        deadlineMs: 100,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
        fetchImpl: (async () => {
          clock += 150; // every attempt consumes the whole remaining budget
          return res(429, "");
        }) as typeof fetch,
      }),
      (err: unknown) => err instanceof RpcDeadlineExceededError && err.deadlineMs === 100,
    );
  });

  test("error messages never embed the URL (endpoint KIND only)", async () => {
    const secretUrl = "https://mainnet.helius-rpc.com/?api-key=SUPERSECRET";
    try {
      await rpcJsonRequest(secretUrl, {}, {
        ...T,
        fetchImpl: (async () => res(401, "")) as typeof fetch,
      });
      assert.fail("must throw");
    } catch (err) {
      const msg = String((err as Error).message);
      assert.ok(!msg.includes("SUPERSECRET"), "URL/credential leaked into the error");
      assert.ok(msg.includes("private-rpc"));
    }
  });

  test("backoff is exponential with ±25% jitter and capped at maxMs", () => {
    const rngLow = (): number => 0;
    const rngMid = (): number => 0.5;
    const rngHigh = (): number => 1;
    // Retry 1 (base 100): [75, 125]
    assert.equal(backoffDelayMs(1, 100, 10_000, rngLow), 75);
    assert.equal(backoffDelayMs(1, 100, 10_000, rngMid), 100);
    assert.equal(backoffDelayMs(1, 100, 10_000, rngHigh), 125);
    // Retry 2 (200): [150, 250]
    assert.equal(backoffDelayMs(2, 100, 10_000, rngLow), 150);
    assert.equal(backoffDelayMs(2, 100, 10_000, rngHigh), 250);
    // Retry 5 (1600): [1200, 2000]
    assert.equal(backoffDelayMs(5, 100, 10_000, rngLow), 1_200);
    assert.equal(backoffDelayMs(5, 100, 10_000, rngHigh), 2_000);
    // Capped at maxMs = 10_000 (never exceeds maxMs)
    assert.equal(backoffDelayMs(9, 100, 10_000, rngLow), 7_500);
    assert.equal(backoffDelayMs(9, 100, 10_000, rngHigh), 10_000);
    assert.equal(backoffDelayMs(20, 100, 10_000, rngHigh), 10_000); // exponent clamped
  });

  test("parseRetryAfter handles delta-seconds and HTTP-date forms", () => {
    const t0 = 1_000_000;
    assert.equal(parseRetryAfter("3", t0), 3_000);
    assert.equal(parseRetryAfter(" 5 ", t0), 5_000);
    const future = new Date(t0 + 7_000).toUTCString();
    assert.equal(parseRetryAfter(future, t0), 7_000);
    assert.equal(parseRetryAfter("garbage", t0), null);
    assert.equal(parseRetryAfter(null, t0), null);
  });
});

describe("rpcTransport — rate governor + bounded concurrency", () => {
  test("governed enforces the min spacing between issuances", async () => {
    resetGovernors();
    let clock = 0;
    const ticks: number[] = [];
    for (let i = 0; i < 3; i++) {
      await governed("public-rpc", async () => {
        ticks.push(clock);
      }, { minIntervalMs: 100, maxInFlight: 8 }, () => clock, async (ms) => {
        clock += ms;
      });
    }
    assert.deepEqual(ticks, [0, 100, 200]);
    resetGovernors();
  });

  test("governed bounds simultaneous in-flight executions", async () => {
    resetGovernors();
    let inFlight = 0;
    let peak = 0;
    const jobs = Array.from({ length: 12 }, (_, i) =>
      governed("private-rpc", async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return i;
      }, { minIntervalMs: 0, maxInFlight: 3 }),
    );
    const out = await Promise.all(jobs);
    assert.equal(peak, 3);
    assert.equal(out.length, 12);
    assert.equal(governorInFlight("private-rpc"), 0, "slot leak after completion");
    resetGovernors();
  });

  test("a governed rejection releases its slot (no deadlock on failure)", async () => {
    resetGovernors();
    await assert.rejects(
      governed("private-rpc", async () => {
        throw new Error("boom");
      }, { minIntervalMs: 0, maxInFlight: 1 }),
      /boom/,
    );
    const out = await governed("private-rpc", async () => "recovered", { minIntervalMs: 0, maxInFlight: 1 });
    assert.equal(out, "recovered");
    assert.equal(governorInFlight("private-rpc"), 0);
    resetGovernors();
  });

  // ── Concurrency-safe issuance scheduling (reservation regression) ──────
  //
  // The tests above use an INSTANT sleep, which serializes callers by
  // accident (each microtask completes before the next starts) and can
  // never expose the thundering herd. The virtual clock below models a
  // REAL event loop: sleeps scheduled concurrently wake TOGETHER when
  // their deadline arrives — exactly the failure mode of a governor
  // whose callers independently compute the same remaining wait.

  /** Virtual clock: deterministic, and concurrent sleeps wake together. */
  function virtualClock() {
    let t = 0;
    let pending: Array<{ wake: number; resolve: () => void }> = [];
    return {
      now: (): number => t,
      sleep: (ms: number): Promise<void> =>
        new Promise<void>((resolve) => {
          pending.push({ wake: t + ms, resolve });
        }),
      /** Advance to the next wake time, fire EVERY timer due at that
       *  instant (real event-loop semantics), and let the woken
       *  continuations settle before the next step. */
      async pump(): Promise<void> {
        while (pending.length > 0) {
          const next = Math.min(...pending.map((p) => p.wake));
          t = Math.max(t, next);
          const due = pending.filter((p) => p.wake <= t);
          pending = pending.filter((p) => p.wake > t);
          for (const d of due) d.resolve();
          await new Promise<void>((r) => setImmediate(r));
        }
      },
    };
  }

  /** Drain the virtual schedule to completion (all timers + continuations). */
  async function runVirtual(vc: ReturnType<typeof virtualClock>): Promise<void> {
    for (let i = 0; i < 100; i++) {
      await vc.pump();
      await new Promise<void>((r) => setImmediate(r));
    }
    await vc.pump();
  }

  test("concurrent governed calls are ISSUANCE-SPACED by minIntervalMs (thundering-herd regression)", async () => {
    resetGovernors();
    const vc = virtualClock();
    const starts: number[] = []; // actual operation-START times, not promise-creation times
    const jobs = Array.from({ length: 5 }, () =>
      governed(
        "public-rpc",
        async () => {
          starts.push(vc.now());
        },
        { minIntervalMs: 50, maxInFlight: 8 },
        vc.now,
        vc.sleep,
      ),
    );
    await runVirtual(vc);
    await Promise.all(jobs);
    assert.equal(starts.length, 5, "all concurrent calls completed");
    for (let i = 1; i < starts.length; i++) {
      assert.ok(
        starts[i]! - starts[i - 1]! >= 50,
        `consecutive issuances must be >= 50 ms apart (got ${starts[i - 1]} -> ${starts[i]})`,
      );
    }
    assert.equal(governorInFlight("public-rpc"), 0, "in-flight returns to zero");
    resetGovernors();
  });

  test("actual spacing holds when an event-loop stall makes multiple reserved wake-ups OVERDUE together (delayed-wake regression)", async () => {
    resetGovernors();
    // A clock that can STALL: `stallTo(to)` jumps straight to `to` and
    // fires EVERY timer that became due on the way, all AT the late time
    // `to`. This is exactly what a real event loop does under load: it
    // does not honor each timer's deadline — overdue timers release
    // together. A governor that only trusts its reservations would let
    // all of them issue simultaneously.
    let t = 0;
    const pending: Array<{ wake: number; resolve: () => void }> = [];
    const now = (): number => t;
    const sleep = (ms: number): Promise<void> =>
      new Promise<void>((resolve) => {
        pending.push({ wake: t + ms, resolve });
      });
    const stallTo = async (to: number): Promise<void> => {
      if (to > t) t = to;
      const due = pending.filter((p) => p.wake <= t);
      for (const d of due) {
        const i = pending.indexOf(d);
        pending.splice(i, 1);
      }
      for (const d of due) d.resolve();
      await new Promise<void>((r) => setImmediate(r));
    };

    const starts: number[] = []; // actual operation-START times
    const jobs = Array.from({ length: 3 }, () =>
      governed(
        "public-rpc",
        async () => {
          starts.push(now());
        },
        { minIntervalMs: 50, maxInFlight: 8 },
        now,
        sleep,
      ),
    );

    // The callers reserve staggered wake-ups at t=0 (50/100 ms — an
    // implementation detail, not asserted); the first caller has nothing
    // to wait for and issues immediately. Let those microtasks settle.
    await new Promise<void>((r) => setImmediate(r));
    assert.equal(starts.length, 1, "the first caller issues immediately (no prior issuance)");
    // Then ONE stall jumps the clock from 0 to 120: the timers reserved
    // for 50 and 100 both become overdue and release TOGETHER. The
    // governor must re-check spacing against ACTUAL issuance times, not
    // let both through.
    await stallTo(120);
    assert.equal(starts.length, 2, "exactly ONE of the two overdue callers may issue after the stall");
    assert.equal(starts[1], 120, "the overdue caller issues at the (late) wake time");
    // Drain the rest of the schedule (re-claims at 170, ...).
    while (starts.length < jobs.length && pending.length > 0) {
      const next = Math.min(...pending.map((p) => p.wake));
      await stallTo(next);
      await new Promise<void>((r) => setImmediate(r));
    }
    await Promise.all(jobs);
    assert.equal(starts.length, 3, "all callers eventually issued");
    for (let i = 1; i < starts.length; i++) {
      assert.ok(
        starts[i]! - starts[i - 1]! >= 50,
        `ACTUAL starts must stay >= 50 ms apart after a delayed wake (got ${starts[i - 1]} -> ${starts[i]})`,
      );
    }
    assert.equal(governorInFlight("public-rpc"), 0, "in-flight returns to zero");
    resetGovernors();
  });

  test("a rejected governed call does not block later queued callers (concurrent + spaced)", async () => {
    resetGovernors();
    const vc = virtualClock();
    const starts: number[] = [];
    const failing = governed(
      "private-rpc",
      async () => {
        starts.push(vc.now());
        throw new Error("boom");
      },
      { minIntervalMs: 40, maxInFlight: 1 },
      vc.now,
      vc.sleep,
    );
    const ok1 = governed(
      "private-rpc",
      async () => {
        starts.push(vc.now());
        return 1;
      },
      { minIntervalMs: 40, maxInFlight: 1 },
      vc.now,
      vc.sleep,
    );
    const ok2 = governed(
      "private-rpc",
      async () => {
        starts.push(vc.now());
        return 2;
      },
      { minIntervalMs: 40, maxInFlight: 1 },
      vc.now,
      vc.sleep,
    );
    // Pump the virtual schedule CONCURRENTLY with the assertions: ok1/ok2
    // are blocked on virtual timers while `failing` rejects immediately.
    const settled = Promise.all([ok1, ok2]);
    const draining = runVirtual(vc);
    await assert.rejects(failing, /boom/, "the rejection propagates");
    const results = await settled;
    assert.deepEqual(results, [1, 2], "later queued calls proceed after the failure");
    assert.equal(starts.length, 3);
    for (let i = 1; i < starts.length; i++) {
      assert.ok(starts[i]! - starts[i - 1]! >= 40, `spacing held across the failure (got ${starts[i - 1]} -> ${starts[i]})`);
    }
    assert.equal(governorInFlight("private-rpc"), 0);
    await draining;
    resetGovernors();
  });

  test("maxInFlight remains enforced while issuance spacing is active", async () => {
    resetGovernors();
    const vc = virtualClock();
    const starts: number[] = [];
    let inFlight = 0;
    let peak = 0;
    let releaseGate: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const jobs = Array.from({ length: 4 }, () =>
      governed(
        "public-rpc",
        async () => {
          starts.push(vc.now());
          inFlight++;
          peak = Math.max(peak, inFlight);
          if (inFlight === 2) releaseGate(); // open once both slots are occupied
          await gate;
          inFlight--;
        },
        { minIntervalMs: 30, maxInFlight: 2 },
        vc.now,
        vc.sleep,
      ),
    );
    await runVirtual(vc);
    await Promise.all(jobs);
    assert.equal(peak, 2, "in-flight never exceeds maxInFlight even with spacing active");
    assert.equal(starts.length, 4, "all calls completed");
    for (let i = 1; i < starts.length; i++) {
      assert.ok(starts[i]! - starts[i - 1]! >= 30, `spacing held under the concurrency limit (got ${starts[i - 1]} -> ${starts[i]})`);
    }
    assert.equal(governorInFlight("public-rpc"), 0);
    resetGovernors();
  });

  test("mapWithConcurrency preserves INPUT order regardless of completion order", async () => {
    const items = [30, 10, 50, 20, 40];
    const out = await mapWithConcurrency(items, 3, async (ms, i) => {
      await new Promise((r) => setTimeout(r, ms));
      return `${i}:${ms}`;
    });
    assert.deepEqual(out, ["0:30", "1:10", "2:50", "3:20", "4:40"]);
  });

  test("mapWithConcurrency rejects a non-positive concurrency", async () => {
    await assert.rejects(mapWithConcurrency([1], 0, async (x) => x), /concurrency/);
  });
});

// ─── Option 2 continuation: in-band JSON-RPC error classification + retry ─

import {
  JsonRpcPermanentError,
  classifyJsonRpcError,
} from "../src/rpcTransport.js";

describe("rpcTransport — JSON-RPC error classification", () => {
  test("server-error range (-32000..-32099) and internal error (-32603) are RETRYABLE", () => {
    assert.equal(classifyJsonRpcError({ code: -32000, message: "Server error" }), "retryable");
    assert.equal(classifyJsonRpcError({ code: -32005, message: "Node behind" }), "retryable");
    assert.equal(classifyJsonRpcError({ code: -32099, message: "whatever" }), "retryable");
    assert.equal(classifyJsonRpcError({ code: -32603, message: "Internal error" }), "retryable");
  });

  test("protocol/usage errors are PERMANENT", () => {
    assert.equal(classifyJsonRpcError({ code: -32700, message: "Parse error" }), "permanent");
    assert.equal(classifyJsonRpcError({ code: -32600, message: "Invalid Request" }), "permanent");
    assert.equal(classifyJsonRpcError({ code: -32601, message: "Method not found" }), "permanent");
    assert.equal(classifyJsonRpcError({ code: -32602, message: "Invalid params" }), "permanent");
  });

  test("UNKNOWN codes are PERMANENT (never guessed retryable)", () => {
    assert.equal(classifyJsonRpcError({ code: -40001, message: "mystery" }), "permanent");
    assert.equal(classifyJsonRpcError({ message: "no code" }), "permanent");
    assert.equal(classifyJsonRpcError(null), "permanent");
    assert.equal(classifyJsonRpcError("string"), "permanent");
  });

  test("a rate-limit MESSAGE is retryable even with a non-standard code", () => {
    assert.equal(classifyJsonRpcError({ code: -999, message: "Too many requests, slow down" }), "retryable");
    assert.equal(classifyJsonRpcError({ code: 7, message: "rate limit exceeded" }), "retryable");
    assert.equal(classifyJsonRpcError({ code: -32601, message: "temporarily unavailable, please try again" }), "retryable");
  });
});

describe("rpcTransport — in-band JSON-RPC error handling (retryJsonRpcErrors)", () => {
  test("a retryable in-band error is retried within the SAME budget and then succeeds", async () => {
    let attempts = 0;
    const fetchImpl = (async (): Promise<Response> => {
      attempts++;
      if (attempts < 3) {
        return res(200, { jsonrpc: "2.0", id: 1, error: { code: -32005, message: "node behind" } });
      }
      return res(200, { jsonrpc: "2.0", id: 1, result: { ok: true } });
    }) as unknown as typeof fetch;
    const json = (await rpcJsonRequest("https://mainnet.helius-rpc.com", { jsonrpc: "2.0", id: 1, method: "x" }, {
      ...T,
      fetchImpl,
      retryJsonRpcErrors: true,
    })) as { result?: { ok?: boolean } };
    assert.equal(json.result?.ok, true);
    assert.equal(attempts, 3, "two in-band retries then success, within maxAttempts 4");
  });

  test("a PERMANENT in-band error fails IMMEDIATELY with the typed JsonRpcPermanentError (no budget burn)", async () => {
    let attempts = 0;
    const fetchImpl = (async (): Promise<Response> => {
      attempts++;
      return res(200, { jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } });
    }) as unknown as typeof fetch;
    await assert.rejects(
      rpcJsonRequest("https://mainnet.helius-rpc.com", { jsonrpc: "2.0", id: 1, method: "x" }, { ...T, fetchImpl, retryJsonRpcErrors: true }),
      (err: unknown) => {
        assert.ok(err instanceof JsonRpcPermanentError);
        assert.equal((err as JsonRpcPermanentError).code, -32601);
        assert.equal((err as JsonRpcPermanentError).endpointKind, "private-rpc");
        assert.match(String(err), /retrying cannot fix a protocol\/usage error/);
        return true;
      },
    );
    assert.equal(attempts, 1, "permanent errors never consume retry budget");
  });

  test("retryable in-band exhaustion raises the TYPED RpcRetryExhaustedError — never a fake success", async () => {
    let attempts = 0;
    const fetchImpl = (async (): Promise<Response> => {
      attempts++;
      return res(200, { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "Server error, please try again" } });
    }) as unknown as typeof fetch;
    await assert.rejects(
      rpcJsonRequest("https://mainnet.helius-rpc.com", { jsonrpc: "2.0", id: 1, method: "x" }, { ...T, fetchImpl, retryJsonRpcErrors: true }),
      (err: unknown) => {
        assert.ok(err instanceof RpcRetryExhaustedError);
        assert.equal((err as RpcRetryExhaustedError).attempts, 4);
        assert.match(String(err), /retryable JSON-RPC error \(code -32000\)/);
        return true;
      },
    );
    assert.equal(attempts, 4, "the attempt budget is SHARED with HTTP-level retries");
  });

  test("in-band Retry-After is honored when the provider supplies the header on a 200", async () => {
    const observed: number[] = [];
    let attempts = 0;
    const fakeNow = (): number => {
      observed.push(1);
      return Date.now();
    };
    const fetchImpl = (async (): Promise<Response> => {
      attempts++;
      if (attempts === 1) {
        return res(200, { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "rate limit" } }, { "retry-after": "1" });
      }
      return res(200, { jsonrpc: "2.0", id: 1, result: {} });
    }) as unknown as typeof fetch;
    // Real sleep (not the instant one) so the Retry-After delay actually
    // elapses — proving the header path is exercised end to end.
    await rpcJsonRequest("https://mainnet.helius-rpc.com", { jsonrpc: "2.0", id: 1, method: "x" }, {
      ...T,
      fetchImpl,
      retryJsonRpcErrors: true,
      sleep: undefined,
      now: fakeNow,
    } as never);
    assert.equal(attempts, 2);
  });

  test("in-band error handling is OFF by default (envelope callers keep the raw body)", async () => {
    let attempts = 0;
    const fetchImpl = (async (): Promise<Response> => {
      attempts++;
      return res(200, { jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } });
    }) as unknown as typeof fetch;
    const json = (await rpcJsonRequest("https://mainnet.helius-rpc.com", { jsonrpc: "2.0", id: 1, method: "x" }, {
      ...T,
      fetchImpl,
    })) as { error?: { code?: number } };
    assert.equal(json.error?.code, -32601, "the raw envelope is returned untouched");
    assert.equal(attempts, 1);
  });

  test("in-band permanent errors never embed the URL (endpoint KIND only)", async () => {
    const fetchImpl = (async (): Promise<Response> => {
      return res(200, { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Invalid params" } });
    }) as unknown as typeof fetch;
    await assert.rejects(
      rpcJsonRequest("https://mainnet.helius-rpc.com/?api-key=SECRET", { jsonrpc: "2.0", id: 1, method: "x" }, { ...T, fetchImpl, retryJsonRpcErrors: true }),
      (err: unknown) => {
        assert.ok(err instanceof JsonRpcPermanentError);
        assert.ok(!String(err).includes("SECRET"), "URL leaked into the typed error");
        return true;
      },
    );
  });
});

// ─── Helius retry-policy alignment & credential-safe telemetry ──────────

describe("rpcTransport — Helius retry-policy alignment", () => {
  test("default transport options match Helius documented guidance", () => {
    const resolved = resolveTransportOptions();
    assert.equal(resolved.maxAttempts, 5);
    assert.equal(resolved.maxAttempts, DEFAULT_MAX_ATTEMPTS);
    assert.equal(resolved.baseDelayMs, 1_000);
    assert.equal(resolved.baseDelayMs, DEFAULT_BASE_DELAY_MS);
    assert.equal(resolved.maxDelayMs, 30_000);
    assert.equal(resolved.maxDelayMs, DEFAULT_MAX_DELAY_MS);
    assert.equal(resolved.deadlineMs, 30_000);
    assert.equal(resolved.deadlineMs, DEFAULT_DEADLINE_MS);
    assert.equal(resolved.retryJsonRpcErrors, false);
  });

  test("default 5-attempt schedule retries HTTP 429 with ±25% exponential backoff and succeeds", async () => {
    let clock = 1_700_000_000_000;
    const delays: number[] = [];
    let calls = 0;
    const out = await rpcJsonRequest(
      "https://mainnet.helius-rpc.com/?api-key=secret-key-1234",
      { jsonrpc: "2.0", id: 1, method: "getProgramAccounts", params: [] },
      {
        now: () => clock,
        rng: () => 0.5, // midpoint -> exact 1x nominal exponential delay
        sleep: async (ms) => {
          delays.push(ms);
          clock += ms;
        },
        onTelemetry: () => {},
        fetchImpl: (async () => {
          calls++;
          clock += 20;
          if (calls < 5) {
            return res(429, { jsonrpc: "2.0", error: { code: -32005, message: "Too many requests" }, id: 1 });
          }
          return res(200, { jsonrpc: "2.0", id: 1, result: [] });
        }) as typeof fetch,
      },
    );
    assert.equal(calls, 5);
    assert.deepEqual(delays, [1_000, 2_000, 4_000, 8_000]);
    assert.deepEqual(out, { jsonrpc: "2.0", id: 1, result: [] });
  });

  test("default 5-attempt budget exhausts on repeated HTTP 429 and surfaces sanitized provider error", async () => {
    let clock = 1_700_000_000_000;
    let calls = 0;
    await assert.rejects(
      rpcJsonRequest(
        "https://mainnet.helius-rpc.com/?api-key=MY_SECRET_KEY",
        { jsonrpc: "2.0", id: 1, method: "getProgramAccounts", params: [] },
        {
          now: () => clock,
          rng: () => 0, // -25% jitter -> 750 + 1500 + 3000 + 6000 = 11250 ms < 30s deadline
          sleep: async (ms) => {
            clock += ms;
          },
          onTelemetry: () => {},
          fetchImpl: (async () => {
            calls++;
            clock += 10;
            return res(429, { jsonrpc: "2.0", error: { code: -32005, message: "Too many requests" }, id: 1 });
          }) as typeof fetch,
        },
      ),
      (err: unknown) => {
        assert.ok(err instanceof RpcRetryExhaustedError);
        assert.equal(err.attempts, 5);
        assert.equal(err.lastHttpStatus, 429);
        assert.ok(err.lastError.includes("-32005"));
        assert.ok(err.lastError.includes("Too many requests"));
        assert.ok(!err.message.includes("MY_SECRET_KEY"));
        return true;
      },
    );
    assert.equal(calls, 5);
  });

  test("HTTP 408 and all configured retryable statuses (408, 425, 429, 500, 502, 503, 504) are retried", async () => {
    for (const status of [408, 425, 429, 500, 502, 503, 504]) {
      let calls = 0;
      const out = await rpcJsonRequest(
        "https://mainnet.helius-rpc.com",
        { jsonrpc: "2.0", id: 1, method: "getSlot" },
        {
          ...T,
          fetchImpl: (async () => {
            calls++;
            return calls === 1 ? res(status, `transient ${status}`) : res(200, { result: status });
          }) as typeof fetch,
        },
      );
      assert.equal(calls, 2, `status ${status} must retry once and succeed`);
      assert.deepEqual(out, { result: status });
    }
  });

  test("non-retryable HTTP statuses (400, 401, 403, 404, 409, 422) fail immediately on attempt 1", async () => {
    for (const status of [400, 401, 403, 404, 409, 422]) {
      let calls = 0;
      const events: RpcAttemptTelemetry[] = [];
      await assert.rejects(
        rpcJsonRequest(
          "https://mainnet.helius-rpc.com/?api-key=DO_NOT_LEAK",
          { jsonrpc: "2.0", id: 1, method: "getSlot" },
          {
            ...T,
            onTelemetry: (e) => events.push(e),
            fetchImpl: (async () => {
              calls++;
              return res(status, `client error ${status}`);
            }) as typeof fetch,
          },
        ),
        new RegExp(`HTTP ${status}.*non-retryable`),
      );
      assert.equal(calls, 1, `status ${status} must not retry`);
      assert.equal(events.length, 1);
      assert.equal(events[0]!.outcome, "non_retryable");
      assert.equal(events[0]!.httpStatus, status);
    }
  });

  test("Retry-After supports HTTP-date end-to-end and falls back to backoff on invalid values", async () => {
    let clock = 1_700_000_000_000;
    const delays: number[] = [];
    const events: RpcAttemptTelemetry[] = [];
    let calls = 0;
    const futureDate = new Date(clock + 4_000).toUTCString();

    await rpcJsonRequest(
      "https://mainnet.helius-rpc.com",
      { jsonrpc: "2.0", id: 1, method: "getProgramAccounts" },
      {
        maxAttempts: 5,
        baseDelayMs: 1_000,
        maxDelayMs: 30_000,
        deadlineMs: 30_000,
        now: () => clock,
        rng: () => 0.5,
        sleep: async (ms) => {
          delays.push(ms);
          clock += ms;
        },
        onTelemetry: (e) => events.push(e),
        fetchImpl: (async () => {
          calls++;
          if (calls === 1) return res(429, "", { "retry-after": futureDate });
          if (calls === 2) return res(429, "", { "retry-after": "not-a-valid-date" });
          return res(200, { result: "ok" });
        }) as typeof fetch,
      },
    );

    assert.equal(calls, 3);
    assert.deepEqual(delays, [4_000, 2_000]);
    assert.equal(events[0]!.retryAfterPresent, true);
    assert.equal(events[0]!.retryAfterMs, 4_000);
    assert.equal(events[1]!.retryAfterPresent, true);
    assert.equal(events[1]!.retryAfterMs, null);
    assert.equal(events[1]!.retryDelayMs, 2_000);
  });

  test("excessive Retry-After exceeding remaining deadline fails closed with RpcDeadlineExceededError", async () => {
    let clock = 1_700_000_000_000;
    let slept = false;
    const events: RpcAttemptTelemetry[] = [];

    await assert.rejects(
      rpcJsonRequest(
        "https://mainnet.helius-rpc.com",
        { jsonrpc: "2.0", id: 1, method: "getProgramAccounts" },
        {
          maxAttempts: 5,
          baseDelayMs: 1_000,
          maxDelayMs: 30_000,
          deadlineMs: 10_000,
          now: () => clock,
          rng: () => 0.5,
          sleep: async () => {
            slept = true;
          },
          onTelemetry: (e) => events.push(e),
          fetchImpl: (async () => {
            clock += 100;
            return res(429, { error: { code: -32005, message: "Too many requests" } }, { "retry-after": "120" });
          }) as typeof fetch,
        },
      ),
      (err: unknown) => err instanceof RpcDeadlineExceededError && err.deadlineMs === 10_000,
    );

    assert.equal(slept, false, "must not sleep past the request deadline");
    assert.equal(events.length, 1);
    assert.equal(events[0]!.outcome, "deadline_exceeded");
    assert.equal(events[0]!.retryAfterPresent, true);
    assert.equal(events[0]!.retryAfterMs, 120_000);
  });

  test("deadline exhaustion during exponential backoff stops retries before exceeding deadline", async () => {
    let clock = 1_700_000_000_000;
    const delays: number[] = [];
    const events: RpcAttemptTelemetry[] = [];

    await assert.rejects(
      rpcJsonRequest(
        "https://mainnet.helius-rpc.com",
        { jsonrpc: "2.0", id: 1, method: "getProgramAccounts" },
        {
          maxAttempts: 5,
          baseDelayMs: 1_000,
          maxDelayMs: 30_000,
          deadlineMs: 2_500,
          now: () => clock,
          rng: () => 0.5, // delays would be 1000, then 2000 (1000+2000 > 2500)
          sleep: async (ms) => {
            delays.push(ms);
            clock += ms;
          },
          onTelemetry: (e) => events.push(e),
          fetchImpl: (async () => {
            clock += 50;
            return res(429, "rate limited");
          }) as typeof fetch,
        },
      ),
      (err: unknown) => err instanceof RpcDeadlineExceededError && err.deadlineMs === 2_500,
    );

    assert.deepEqual(delays, [1_000]);
    assert.equal(events.length, 2);
    assert.equal(events[0]!.outcome, "retry");
    assert.equal(events[1]!.outcome, "deadline_exceeded");
  });
});

describe("rpcTransport — credential-safe telemetry & bounded counters", () => {
  test("sanitizes configured and arbitrary URLs, API keys, auth headers, and truncates long provider error messages", () => {
    const rpcUrl = "https://mainnet.helius-rpc.com/?api-key=TOP_SECRET_9999&cluster=mainnet";
    const noisy =
      `Upstream ${rpcUrl} rejected ` +
      `Authorization: Bearer eyJhbGciOi.payload.sig x-api-key=ANOTHER_SECRET ` +
      `with ${"x".repeat(300)}`;
    const clean = sanitizeProviderText(noisy, rpcUrl);

    assert.equal(clean.includes("TOP_SECRET_9999"), false);
    assert.equal(clean.includes("eyJhbGciOi"), false);
    assert.equal(clean.includes("ANOTHER_SECRET"), false);
    assert.doesNotMatch(clean, /https?:\/\/|wss?:\/\/|helius-rpc\.com/i);
    assert.ok(clean.includes("[REDACTED_URL]"));
    assert.ok(clean.includes("[REDACTED_CREDENTIAL]"));
    assert.ok(clean.length <= 160);
    assert.ok(clean.endsWith("..."));
  });

  test("sanitizes arbitrary third-party URLs, alternate schemes, userinfo, encoded params, and punctuation boundaries", () => {
    const rpcUrl = "https://configured.example.invalid/?api-key=CFG_KEY_1234";
    const msg =
      "failed via (http://user:pass@other.example.net:8899/v1?token=ABC123), " +
      "[wss://stream.example.org/ws?secret=XYZ789]; " +
      "mirror //cdn.example.io/rpc?api-key=MIRROR_KEY " +
      "encoded api-key%3DENCODED_999%26foo%3Dbar " +
      "Authorization: Basic dXNlcjpwYXNz";
    const clean = sanitizeProviderText(msg, rpcUrl, 500);

    assert.doesNotMatch(clean, /other\.example\.net|stream\.example\.org|cdn\.example\.io/i);
    assert.doesNotMatch(clean, /https?:\/\/|wss?:\/\/|\/\/cdn/i);
    assert.equal(clean.includes("user:pass"), false);
    assert.equal(clean.includes("ABC123"), false);
    assert.equal(clean.includes("XYZ789"), false);
    assert.equal(clean.includes("MIRROR_KEY"), false);
    assert.equal(clean.includes("ENCODED_999"), false);
    assert.equal(clean.includes("dXNlcjpwYXNz"), false);
    // Punctuation boundaries preserved around redacted URLs
    assert.ok(clean.includes("([REDACTED_URL]),"));
    assert.ok(clean.includes("[[REDACTED_URL]];"));
    assert.ok(clean.includes("[REDACTED_CREDENTIAL]"));
  });

  test("redacts protocol-relative URLs after '=' and ':' delimiters including query-only URLs without path", () => {
    const msg =
      "redirect=//rpc.example.com?api-key=QONLY_123, " +
      "upstream://edge.example.org?token=COLON_456; " +
      "host=(//user:pass@node.example.net:8899?secret=PORT_789) " +
      "internal=//cluster-proxy?key=INT_000";
    const clean = sanitizeProviderText(msg, undefined, 500);

    assert.doesNotMatch(clean, /rpc\.example\.com|edge\.example\.org|node\.example\.net|cluster-proxy/i);
    assert.equal(clean.includes("QONLY_123"), false);
    assert.equal(clean.includes("COLON_456"), false);
    assert.equal(clean.includes("PORT_789"), false);
    assert.equal(clean.includes("INT_000"), false);
    assert.equal(clean.includes("user:pass"), false);
    assert.equal(
      clean,
      "redirect=[REDACTED_URL], upstream:[REDACTED_URL]; host=([REDACTED_URL]) internal=[REDACTED_URL]",
    );
  });

  test("preserves ordinary non-URL text, single slashes, and comment-like double slashes", () => {
    const ordinary = "Too many requests (code -32005): window=1s, ratio 1/2; note: // retry after backoff";
    const clean = sanitizeProviderText(ordinary, undefined, 500);
    assert.equal(clean, ordinary);
  });

  test("preserves non-sensitive provider error code/message while bounding large non-2xx bodies", async () => {
    const events: RpcAttemptTelemetry[] = [];
    const hugeBody = JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32005, message: "Too many requests" },
      padding: "A".repeat(20_000),
    });
    await assert.rejects(
      rpcJsonRequest(
        "https://mainnet.helius-rpc.com/?api-key=BOUNDED_SECRET",
        { jsonrpc: "2.0", id: 1, method: "getProgramAccounts" },
        {
          ...T,
          maxAttempts: 1,
          onTelemetry: (e) => events.push(e),
          fetchImpl: (async () => res(429, hugeBody)) as typeof fetch,
        },
      ),
      (err: unknown) => err instanceof RpcRetryExhaustedError && err.lastHttpStatus === 429,
    );
    assert.equal(events.length, 1);
    assert.equal(events[0]!.httpStatus, 429);
    assert.ok(events[0]!.jsonRpcErrorMessage !== null);
    assert.ok(events[0]!.jsonRpcErrorMessage!.length <= 160);
    assert.equal(events[0]!.jsonRpcErrorMessage!.includes("BOUNDED_SECRET"), false);
  });

  test("extractJsonRpcMethod handles single, batch, and unknown bodies", () => {
    assert.equal(extractJsonRpcMethod({ jsonrpc: "2.0", id: 1, method: "getProgramAccounts" }), "getProgramAccounts");
    assert.equal(
      extractJsonRpcMethod([{ method: "getSlot" }, { method: "getMultipleAccounts" }]),
      "batch:getSlot,getMultipleAccounts",
    );
    assert.equal(extractJsonRpcMethod({}), "unknown");
  });

  test("emits complete structured telemetry (attempt, status, duration, delay, outcome) and updates bounded counters", async () => {
    resetRpcTransportMetrics();
    let clock = 1_700_000_000_000;
    const events: RpcAttemptTelemetry[] = [];
    let calls = 0;

    await rpcJsonRequest(
      "https://mainnet.helius-rpc.com/?api-key=SUPER_SECRET_TOKEN",
      { jsonrpc: "2.0", id: 1, method: "getProgramAccounts", params: [] },
      {
        maxAttempts: 5,
        baseDelayMs: 1_000,
        maxDelayMs: 30_000,
        deadlineMs: 30_000,
        endpointRole: "discovery",
        now: () => clock,
        rng: () => 0.5,
        sleep: async (ms) => {
          clock += ms;
        },
        onTelemetry: (e) => events.push(e),
        fetchImpl: (async () => {
          calls++;
          clock += 75;
          if (calls === 1) {
            return res(
              429,
              {
                jsonrpc: "2.0",
                error: {
                  code: -32005,
                  message: "Too many requests for https://mainnet.helius-rpc.com/?api-key=SUPER_SECRET_TOKEN",
                },
                id: 1,
              },
              { "retry-after": "2" },
            );
          }
          return res(200, { jsonrpc: "2.0", id: 1, result: [] });
        }) as typeof fetch,
      },
    );

    assert.equal(events.length, 2);

    const first = events[0]!;
    assert.equal(first.timestampUtc, new Date(1_700_000_000_000).toISOString());
    assert.equal(first.method, "getProgramAccounts");
    assert.equal(first.endpointKind, "private-rpc");
    assert.equal(first.endpointRole, "discovery");
    assert.equal(first.attempt, 1);
    assert.equal(first.maxAttempts, 5);
    assert.equal(first.httpStatus, 429);
    assert.equal(first.jsonRpcErrorCode, -32005);
    assert.ok(first.jsonRpcErrorMessage?.includes("Too many requests"));
    assert.ok(!first.jsonRpcErrorMessage?.includes("SUPER_SECRET_TOKEN"));
    assert.equal(first.durationMs, 75);
    assert.equal(first.retryAfterPresent, true);
    assert.equal(first.retryAfterMs, 2_000);
    assert.equal(first.retryDelayMs, 2_000);
    assert.equal(first.outcome, "retry");
    assert.equal(first.totalAttempts, 1);
    assert.equal(first.inFlight, 1);
    assert.equal(first.requestsLastSecond, 1);

    const second = events[1]!;
    assert.equal(second.attempt, 2);
    assert.equal(second.httpStatus, 200);
    assert.equal(second.jsonRpcErrorCode, null);
    assert.equal(second.jsonRpcErrorMessage, null);
    assert.equal(second.durationMs, 75);
    assert.equal(second.retryAfterPresent, false);
    assert.equal(second.retryDelayMs, null);
    assert.equal(second.outcome, "success");
    assert.equal(second.totalAttempts, 2);

    const snap = getRpcTransportMetrics(clock);
    assert.equal(snap.length, 1);
    assert.equal(snap[0]!.method, "getProgramAccounts");
    assert.equal(snap[0]!.endpointKind, "private-rpc");
    assert.equal(snap[0]!.totalRequests, 2);
    assert.equal(snap[0]!.totalRetries, 1);
    assert.equal(snap[0]!.totalFailures, 0);
    assert.equal(snap[0]!.inFlight, 0);
    assert.equal(snap[0]!.peakInFlight, 1);
    assert.equal(snap[0]!.requestsLastSecond, 1); // first attempt aged out (>1000 ms ago)
    resetRpcTransportMetrics();
  });
});

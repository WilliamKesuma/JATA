import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function loadLimiter() {
  vi.resetModules();
  return import("@/lib/rate-limit");
}

const from = (ip: string) =>
  new Request("http://localhost", { headers: { "x-real-ip": ip } });

describe("enforceRateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps working when Redis has disappeared", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://gone.example");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const { enforceRateLimit } = await loadLimiter();

    expect((await enforceRateLimit(from("1.1.1.1"), "parse")).ok).toBe(true);
    // The fallback still limits.
    expect((await enforceRateLimit(from("1.1.1.1"), "parse")).ok).toBe(false);
  });

  it("uses Redis replies when Redis is up", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const commands = JSON.parse(init.body as string) as unknown[][];
        return Response.json(
          commands.map(([name]) => ({ result: name === "INCR" ? 11 : "OK" }))
        );
      })
    );
    const { enforceRateLimit } = await loadLimiter();

    const decision = await enforceRateLimit(from("1.1.1.1"), "tailor");
    expect(decision).toMatchObject({ ok: false, status: 429 });
  });

  it("cools down each action separately", async () => {
    const { enforceRateLimit, MIN_INTERVAL_MS } = await loadLimiter();

    expect((await enforceRateLimit(from("1.1.1.1"), "parse")).ok).toBe(true);
    expect((await enforceRateLimit(from("1.1.1.1"), "tailor")).ok).toBe(true);
    expect((await enforceRateLimit(from("1.1.1.1"), "tailor")).ok).toBe(false);

    vi.advanceTimersByTime(MIN_INTERVAL_MS + 1);
    expect((await enforceRateLimit(from("1.1.1.1"), "tailor")).ok).toBe(true);
  });

  it("allows 10 requests an hour per visitor, 25 a day when signed in", async () => {
    const { enforceRateLimit, MIN_INTERVAL_MS } = await loadLimiter();
    const countAllowed = async (userId?: string) => {
      let allowed = 0;
      for (let i = 0; i < 30; i++) {
        if ((await enforceRateLimit(from("1.1.1.1"), "tailor", userId)).ok) allowed++;
        vi.advanceTimersByTime(MIN_INTERVAL_MS + 1);
      }
      return allowed;
    };

    expect(await countAllowed()).toBe(10);
    expect(await countAllowed("user-1")).toBe(25);
  });

  it("caps the whole site at 150 requests a day", async () => {
    const { enforceRateLimit } = await loadLimiter();
    let allowed = 0;
    for (let i = 0; i < 160; i++) {
      if ((await enforceRateLimit(from(`10.0.0.${i}`), "parse")).ok) allowed++;
    }
    expect(allowed).toBe(150);
  });
});

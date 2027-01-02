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

    expect((await enforceRateLimit(from("1.1.1.1"), "label")).ok).toBe(true);
    // The fallback still limits.
    expect((await enforceRateLimit(from("1.1.1.1"), "label")).ok).toBe(false);
  });

  it("uses Redis replies when Redis is up", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const commands = JSON.parse(init.body as string) as unknown[][];
        return Response.json(
          commands.map(([name]) => ({ result: name === "INCR" ? 7 : "OK" }))
        );
      })
    );
    const { enforceRateLimit } = await loadLimiter();

    const decision = await enforceRateLimit(from("1.1.1.1"), "pick");
    expect(decision).toMatchObject({ ok: false });
  });

  it("cools down each action separately", async () => {
    const { enforceRateLimit, MIN_INTERVAL_MS } = await loadLimiter();

    expect((await enforceRateLimit(from("1.1.1.1"), "label")).ok).toBe(true);
    expect((await enforceRateLimit(from("1.1.1.1"), "pick")).ok).toBe(true);
    expect((await enforceRateLimit(from("1.1.1.1"), "pick")).ok).toBe(false);

    vi.advanceTimersByTime(MIN_INTERVAL_MS + 1);
    expect((await enforceRateLimit(from("1.1.1.1"), "pick")).ok).toBe(true);
  });

  it("allows 6 requests an hour per visitor", async () => {
    const { enforceRateLimit, MIN_INTERVAL_MS } = await loadLimiter();
    let allowed = 0;
    for (let i = 0; i < 12; i++) {
      if ((await enforceRateLimit(from("1.1.1.1"), "pick")).ok) allowed++;
      vi.advanceTimersByTime(MIN_INTERVAL_MS + 1);
    }
    expect(allowed).toBe(6);

    vi.advanceTimersByTime(60 * 60 * 1000);
    expect((await enforceRateLimit(from("1.1.1.1"), "pick")).ok).toBe(true);
  });

  it("caps the whole site at 60 requests a day", async () => {
    const { enforceRateLimit } = await loadLimiter();
    let allowed = 0;
    for (let i = 0; i < 70; i++) {
      if ((await enforceRateLimit(from(`10.0.0.${i}`), "label")).ok) allowed++;
    }
    expect(allowed).toBe(60);
  });

  it("treats one IPv6 /64 network as one visitor", async () => {
    const { enforceRateLimit } = await loadLimiter();
    expect((await enforceRateLimit(from("2001:db8:1:2::1"), "pick")).ok).toBe(true);
    expect((await enforceRateLimit(from("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), "pick")).ok).toBe(false);
    expect((await enforceRateLimit(from("2001:db8:1:3::1"), "pick")).ok).toBe(true);
  });

  it.each([
    ["1.2.3.4", "1.2.3.4"],
    ["::ffff:1.2.3.4", "1.2.3.4"],
    ["::ffff:0102:0304", "1.2.3.4"],
    ["2001:DB8:0001:2::9", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
  ])("reads %s as %s", async (ip, visitor) => {
    const { visitorFromIp } = await loadLimiter();
    expect(visitorFromIp(ip)).toBe(visitor);
  });
});

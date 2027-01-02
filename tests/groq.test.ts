import { afterEach, expect, it, vi } from "vitest";
import { askGroq, GROQ_MODEL, GROQ_TIMEOUT_MS } from "@/lib/groq";

const request = {
  system: "Pick.",
  user: "L1: a made-up line",
  name: "pick",
  schema: { type: "object" },
  maxTokens: 100,
  validate: (value: unknown) => value as object,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("asks one model for strict JSON", async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  const groq = vi.fn<typeof fetch>(async () =>
    Response.json({ choices: [{ finish_reason: "stop", message: { content: "{}" } }] })
  );
  vi.stubGlobal("fetch", groq);

  expect(await askGroq("key", request)).toEqual({ ok: true, value: {} });
  expect(JSON.parse(groq.mock.calls[0][1]?.body as string)).toMatchObject({
    model: GROQ_MODEL,
    max_completion_tokens: 100,
    response_format: { type: "json_schema", json_schema: { strict: true } },
  });
});

it("stops a request that hangs", async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(5));
  vi.stubGlobal(
    "fetch",
    (_url: string, { signal }: RequestInit) =>
      new Promise((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(signal.reason))
      )
  );

  expect(await askGroq("key", request)).toEqual({ ok: false, reason: "slow" });
  expect(timeout).toHaveBeenCalledWith(GROQ_TIMEOUT_MS);
  expect(GROQ_TIMEOUT_MS).toBe(15_000);
});

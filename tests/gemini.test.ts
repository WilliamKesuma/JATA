import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const generateContentStream = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", async (original) => ({
  ...(await original<typeof import("@google/genai")>()),
  GoogleGenAI: class {
    models = { generateContentStream };
  },
}));

import { GEMINI_LIMITS, GEMINI_MODELS, generateJson } from "@/lib/gemini";

const overloaded = new Error("503 UNAVAILABLE");
type Params = { model: string; config: { abortSignal: AbortSignal } };

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    setTimeout(resolve, ms);
    signal.addEventListener("abort", () => reject(new Error("aborted")));
  });

/** Writes `{"ok":true}` in pieces, waiting `gapMs` before each one. */
const writes = (gapMs: number) => async ({ config }: Params) =>
  (async function* () {
    for (const text of ['{"o', 'k":', "tr", "ue}"]) {
      await pause(gapMs, config.abortSignal);
      yield { text };
    }
  })();

const ask = async () =>
  (await generateJson("key", { contents: "hi" }, (value) => value as object).next()).value;

describe("generateJson", () => {
  const defaults = { ...GEMINI_LIMITS };

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    GEMINI_LIMITS.pauseBetweenRounds = 1;
  });

  afterEach(() => {
    Object.assign(GEMINI_LIMITS, defaults);
    vi.restoreAllMocks();
    generateContentStream.mockReset();
  });

  it("leaves room inside Vercel's 60-second request limit", () => {
    expect(defaults.total).toBeLessThan(56_000);
  });

  it("moves to the next model when one is overloaded", async () => {
    generateContentStream.mockRejectedValueOnce(overloaded).mockImplementationOnce(writes(0));
    expect(await ask()).toEqual({ ok: true });
    expect(generateContentStream.mock.calls.map(([params]) => params.model)).toEqual([
      GEMINI_MODELS[0].model,
      GEMINI_MODELS[1].model,
    ]);
  });

  it("goes round again when every model is overloaded at first", async () => {
    GEMINI_MODELS.forEach(() => generateContentStream.mockRejectedValueOnce(overloaded));
    generateContentStream.mockImplementationOnce(writes(0));
    expect(await ask()).toEqual({ ok: true });
    expect(generateContentStream).toHaveBeenCalledTimes(GEMINI_MODELS.length + 1);
  });

  it("waits for a slow model that is still writing", async () => {
    Object.assign(GEMINI_LIMITS, { silence: 60 });
    generateContentStream.mockImplementationOnce(writes(30)); // 120 ms in total
    expect(await ask()).toEqual({ ok: true });
    expect(generateContentStream).toHaveBeenCalledTimes(1);
  });

  it("gives up instead of waiting forever when every model goes quiet", async () => {
    Object.assign(GEMINI_LIMITS, { total: 150, silence: 30, minAttempt: 5 });
    generateContentStream.mockImplementation(writes(10_000));
    expect(await ask()).toBeUndefined();
  });
});

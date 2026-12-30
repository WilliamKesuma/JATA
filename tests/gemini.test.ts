import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", async (original) => ({
  ...(await original<typeof import("@google/genai")>()),
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

import { GEMINI_LIMITS, GEMINI_MODELS, generateJson } from "@/lib/gemini";

const overloaded = new Error("503 UNAVAILABLE");
const good = { text: '{"ok":true}' };

/** Never answers. Fails only when its time limit runs out. */
const hang = ({ config }: { config: { abortSignal: AbortSignal } }) =>
  new Promise((_, reject) => {
    config.abortSignal.addEventListener("abort", () => reject(config.abortSignal.reason));
  });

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
    generateContent.mockReset();
  });

  it("leaves room inside Vercel's 60-second request limit", () => {
    expect(defaults.total).toBeLessThanOrEqual(55_000);
  });

  it("moves to the next model when one is overloaded", async () => {
    generateContent.mockRejectedValueOnce(overloaded).mockResolvedValueOnce(good);
    expect(await ask()).toEqual({ ok: true });
    expect(generateContent.mock.calls.map(([params]) => params.model)).toEqual([
      GEMINI_MODELS[0].model,
      GEMINI_MODELS[1].model,
    ]);
  });

  it("goes round again when every model is overloaded at first", async () => {
    GEMINI_MODELS.forEach(() => generateContent.mockRejectedValueOnce(overloaded));
    generateContent.mockResolvedValueOnce(good);
    expect(await ask()).toEqual({ ok: true });
    expect(generateContent).toHaveBeenCalledTimes(GEMINI_MODELS.length + 1);
  });

  it("gives up instead of waiting forever when every model hangs", async () => {
    Object.assign(GEMINI_LIMITS, { total: 100, perAttempt: 30, minAttempt: 5 });
    generateContent.mockImplementation(hang);
    expect(await ask()).toBeUndefined();
  });
});

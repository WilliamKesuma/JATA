import { afterEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

import { GEMINI_MODELS, generateJson } from "@/lib/gemini";

/** Never answers. Fails only when its time limit runs out. */
const hang = ({ config }: { config: { abortSignal: AbortSignal } }) =>
  new Promise((_, reject) => {
    config.abortSignal.addEventListener("abort", () => reject(config.abortSignal.reason));
  });

const ask = async () =>
  (await generateJson("key", { contents: "hi" }, (value) => value as object).next()).value;

describe("generateJson", () => {
  const limits = GEMINI_MODELS.map((entry) => entry.timeoutMs);

  afterEach(() => {
    GEMINI_MODELS.forEach((entry, i) => (entry.timeoutMs = limits[i]));
    vi.restoreAllMocks();
    generateContent.mockReset();
  });

  it("leaves room inside Vercel's 60-second request limit", () => {
    expect(limits.reduce((sum, ms) => sum + ms, 0)).toBeLessThanOrEqual(52_000);
  });

  it("moves to the next model when the first is overloaded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    generateContent
      .mockRejectedValueOnce(new Error("503 UNAVAILABLE"))
      .mockResolvedValueOnce({ text: '{"ok":true}' });
    expect(await ask()).toEqual({ ok: true });
  });

  it("gives up instead of waiting forever when every model hangs", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    GEMINI_MODELS.forEach((entry) => (entry.timeoutMs = 20));
    generateContent.mockImplementation(hang);
    expect(await ask()).toBeUndefined();
    expect(generateContent).toHaveBeenCalledTimes(GEMINI_MODELS.length);
  });
});

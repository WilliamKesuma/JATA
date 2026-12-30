import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";

/**
 * Tried in order: the cheap, fast model first, then a stronger one. The time
 * limits add up to less than the 60 seconds Vercel gives each request, so a
 * slow model ends in a clear error instead of an endless wait.
 */
export const GEMINI_MODELS = [
  { model: "gemini-3.5-flash-lite", timeoutMs: 18_000 },
  { model: "gemini-3.8-flash", timeoutMs: 32_000 },
];

export function getGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY;
  return key && key !== "your_key_here" ? key : null;
}

export function parseModelJson(text: string): unknown {
  const unfenced = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(unfenced);
}

/**
 * Asks each model in turn for JSON and yields every reply that `validate`
 * accepts. A model that errors, is too slow, or whose reply is cut off or malformed, is
 * skipped so the next one gets a chance.
 */
export async function* generateJson<T>(
  apiKey: string,
  params: Omit<GenerateContentParameters, "model">,
  validate: (value: unknown) => T | null
): AsyncGenerator<T> {
  const ai = new GoogleGenAI({ apiKey });

  for (const { model, timeoutMs } of GEMINI_MODELS) {
    try {
      const response = await ai.models.generateContent({
        ...params,
        model,
        config: { ...params.config, abortSignal: AbortSignal.timeout(timeoutMs) },
      });
      const value = validate(parseModelJson(response.text ?? ""));
      if (value !== null) {
        yield value;
      } else {
        console.warn(`${model} returned JSON in the wrong shape.`);
      }
    } catch (error) {
      console.warn(`${model} failed:`, error);
    }
  }
}

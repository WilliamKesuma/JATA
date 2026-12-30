import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";

/** Tried in order: the cheap, fast model first, then a stronger one. */
export const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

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
 * accepts. A model that errors, or whose reply is cut off or malformed, is
 * skipped so the next one gets a chance.
 */
export async function* generateJson<T>(
  apiKey: string,
  params: Omit<GenerateContentParameters, "model">,
  validate: (value: unknown) => T | null
): AsyncGenerator<T> {
  const ai = new GoogleGenAI({ apiKey });

  for (const model of GEMINI_MODELS) {
    try {
      const response = await ai.models.generateContent({ ...params, model });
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

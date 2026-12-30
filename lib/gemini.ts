import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentParameters,
} from "@google/genai";

/**
 * Tried in order: the fast, cheap model first, then backups. Google overloads
 * one model at a time more often than all of them, so variety keeps JATA up.
 */
export const GEMINI_MODELS: { model: string; thinking?: ThinkingLevel }[] = [
  { model: "gemini-3.5-flash-lite" },
  { model: "gemini-3.8-flash", thinking: ThinkingLevel.LOW },
  { model: "gemini-3.6-flash", thinking: ThinkingLevel.LOW },
  { model: "gemini-3.1-flash-lite" },
];

/** Limits in milliseconds. The total stays under Vercel's 60 seconds per request. */
export const GEMINI_LIMITS = {
  total: 52_000,
  perAttempt: 20_000,
  /** Not worth starting an attempt with less time than this. */
  minAttempt: 5_000,
  pauseBetweenRounds: 2_000,
};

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
 * accepts. A model that errors, is too slow, or whose reply is cut off or
 * malformed is skipped so the next one gets a chance. If none of them
 * answers, it goes round again until time runs out.
 */
export async function* generateJson<T>(
  apiKey: string,
  params: Omit<GenerateContentParameters, "model">,
  validate: (value: unknown) => T | null
): AsyncGenerator<T> {
  const ai = new GoogleGenAI({ apiKey });
  const deadline = Date.now() + GEMINI_LIMITS.total;
  let answered = false;

  while (!answered) {
    for (const { model, thinking } of GEMINI_MODELS) {
      const timeLeft = deadline - Date.now();
      if (timeLeft < GEMINI_LIMITS.minAttempt) return;

      try {
        const response = await ai.models.generateContent({
          ...params,
          model,
          config: {
            ...params.config,
            ...(thinking && { thinkingConfig: { thinkingLevel: thinking } }),
            abortSignal: AbortSignal.timeout(Math.min(GEMINI_LIMITS.perAttempt, timeLeft)),
          },
        });
        const value = validate(parseModelJson(response.text ?? ""));
        if (value !== null) {
          answered = true;
          yield value;
        } else {
          console.warn(`${model} returned JSON in the wrong shape.`);
        }
      } catch (error) {
        console.warn(`${model} failed:`, error);
      }
    }

    if (!answered) {
      await new Promise((resolve) => setTimeout(resolve, GEMINI_LIMITS.pauseBetweenRounds));
    }
  }
}

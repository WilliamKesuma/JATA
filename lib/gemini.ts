import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentParameters,
} from "@google/genai";

/**
 * Tried in order: the light models first, because they are fast, cheap and
 * the least often overloaded, then the bigger ones.
 */
export const GEMINI_MODELS: { model: string; thinking?: ThinkingLevel }[] = [
  { model: "gemini-3.5-flash-lite" },
  { model: "gemini-3.1-flash-lite" },
  { model: "gemini-3.8-flash", thinking: ThinkingLevel.LOW },
  { model: "gemini-3.6-flash", thinking: ThinkingLevel.LOW },
];

/** Limits in milliseconds. The total stays under Vercel's 60 seconds per request. */
export const GEMINI_LIMITS = {
  total: 54_000,
  /** How long a model may go quiet. One that keeps thinking or writing is left alone. */
  silence: 15_000,
  /** Not worth starting an attempt with less time than this. */
  minAttempt: 5_000,
  pauseBetweenRounds: 2_000,
};

export function getGeminiKey(): string | null {
  const key = process.env.GEMINI_API_KEY;
  return key && key !== "your_key_here" ? key : null;
}

/**
 * The SDK throws this when a stream ends with a piece left unfinished. That
 * happens when the connection closes early, and also when Google sends part
 * of a reply followed by an error such as an overload.
 */
const UNFINISHED_STREAM = "Incomplete JSON segment at the end";

export function parseModelJson(text: string): unknown {
  const unfenced = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(unfenced);
}

/**
 * Reads a model's reply piece by piece as it is written. That is how we tell
 * a slow model, which is worth waiting for, from a stuck one, which isn't.
 */
async function readReply(
  ai: GoogleGenAI,
  params: GenerateContentParameters,
  deadline: number
): Promise<string> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitForMore = () => {
    clearTimeout(timer);
    const wait = Math.min(GEMINI_LIMITS.silence, Math.max(0, deadline - Date.now()));
    timer = setTimeout(() => controller.abort(), wait);
  };

  try {
    waitForMore();
    const stream = await ai.models.generateContentStream({
      ...params,
      config: { ...params.config, abortSignal: controller.signal },
    });
    let text = "";
    try {
      for await (const chunk of stream) {
        // Thinking notes arrive as chunks too. They reset the timer but are not in `text`.
        text += chunk.text ?? "";
        waitForMore();
      }
    } catch (error) {
      if (!(error instanceof Error && error.message === UNFINISHED_STREAM)) throw error;
      // What arrived may still be a whole reply; the JSON check decides. Only
      // the length is logged, because the text holds people's CV details.
      console.warn(
        `${params.model} stream ended unfinished after ${text.length} characters; checking what arrived.`
      );
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks each model in turn for JSON and yields every reply that `validate`
 * accepts. A model that errors, goes quiet, or whose reply is cut off or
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
      if (deadline - Date.now() < GEMINI_LIMITS.minAttempt) return;

      try {
        const text = await readReply(
          ai,
          {
            ...params,
            model,
            config: {
              // A request that sets its own thinking level wins over the model's.
              ...(thinking && {
                thinkingConfig: { thinkingLevel: thinking, includeThoughts: true },
              }),
              ...params.config,
            },
          },
          deadline
        );
        const value = validate(parseModelJson(text));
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

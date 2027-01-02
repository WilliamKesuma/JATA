import "server-only";

export const GROQ_MODEL = "openai/gpt-oss-120b";
export const GROQ_TIMEOUT_MS = 15_000;
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

export type GroqRequest<T> = {
  system: string;
  user: string;
  /** Names the reply's JSON schema. Letters, digits and underscores. */
  name: string;
  /** Strict mode: every property required, `additionalProperties: false`. */
  schema: Record<string, unknown>;
  /** Covers the model's thinking as well as its reply. */
  maxTokens: number;
  /** Checks the parsed reply. Null means it can't be used. */
  validate: (value: unknown) => T | null;
};

export type GroqResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "busy"; retryAfterSeconds: number }
  | { ok: false; reason: "slow" | "failed" };

export function getGroqKey(): string | null {
  return process.env.GROQ_API_KEY?.trim() || null;
}

/** Everything that may be logged about a request. Never add text or errors. */
function log(status: number | string, startedAt: number, tokens: number | null) {
  console.info(
    JSON.stringify({ model: GROQ_MODEL, status, ms: Date.now() - startedAt, tokens })
  );
}

/** Seconds to wait, from Groq's retry-after header. A minute if it gives none. */
function readRetryAfter(response: Response): number {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
}

type Completion = {
  choices?: { finish_reason?: string; message?: { content?: string } }[];
  usage?: { total_tokens?: number };
};

/** Sends one request to Groq. Never throws, and never repeats what was sent. */
export async function askGroq<T>(apiKey: string, request: GroqRequest<T>): Promise<GroqResult<T>> {
  const startedAt = Date.now();
  let payload: Completion;

  try {
    const response = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
        temperature: 0,
        reasoning_effort: "low",
        include_reasoning: false,
        max_completion_tokens: request.maxTokens,
        response_format: {
          type: "json_schema",
          json_schema: { name: request.name, strict: true, schema: request.schema },
        },
      }),
      // Covers reading the reply as well as waiting for it to start.
      signal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
    });

    if (!response.ok) {
      log(response.status, startedAt, null);
      return response.status === 429 || response.status === 503
        ? { ok: false, reason: "busy", retryAfterSeconds: readRetryAfter(response) }
        : { ok: false, reason: "failed" };
    }
    payload = (await response.json()) as Completion;
  } catch (error) {
    const slow = error instanceof Error && error.name === "TimeoutError";
    log(slow ? "timeout" : "unreachable", startedAt, null);
    return { ok: false, reason: slow ? "slow" : "failed" };
  }

  const choice = payload?.choices?.[0];
  const tokens = payload?.usage?.total_tokens ?? null;
  let value: T | null = null;
  if (choice?.finish_reason === "stop") {
    try {
      value = request.validate(JSON.parse(choice.message?.content ?? ""));
    } catch {
      // A JSON error quotes the reply, which can hold CV text. Drop it.
    }
  }
  log(value === null ? "unusable reply" : 200, startedAt, tokens);
  return value === null ? { ok: false, reason: "failed" } : { ok: true, value };
}

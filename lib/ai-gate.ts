import "server-only";
import { askGroq, getGroqKey, type GroqRequest } from "./groq";
import {
  MAX_BODY_BYTES,
  MAX_CV_CHARS,
  MAX_CV_LINE_CHARS,
  MAX_CV_LINES,
  MAX_JOB_CHARS,
} from "./limits";
import { isOpen } from "./open";
import { enforceRateLimit, type RateLimitAction } from "./rate-limit";
import { readJsonBody } from "./read-body";

/** What the browser sends. `job` is empty for requests that don't need one. */
export type AiInput = { cvLines: string[]; job: string };

export type AiTask<T> = {
  action: RateLimitAction;
  needsJob: boolean;
  /** Writes the prompt. Called only after every check has passed. */
  prepare: (input: AiInput) => GroqRequest<T>;
};

function refuse(error: string, status: number, retryAfterSeconds?: number): Response {
  return Response.json(
    { error },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(retryAfterSeconds && { "Retry-After": String(retryAfterSeconds) }),
      },
    }
  );
}

const number = (value: number) => value.toLocaleString("en");

function describeWait(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

/** Checks the shape and size of a request. Returns a refusal or clean input. */
function checkInput(body: unknown, needsJob: boolean): AiInput | Response {
  const { cvLines, job } = (body && typeof body === "object" ? body : {}) as Record<
    string,
    unknown
  >;

  if (
    !Array.isArray(cvLines) ||
    !cvLines.every((line): line is string => typeof line === "string") ||
    !cvLines.some((line) => line.trim())
  ) {
    return refuse("Add your CV first.", 400);
  }
  if (cvLines.length > MAX_CV_LINES) {
    return refuse(`Your CV has more than ${MAX_CV_LINES} lines. Please shorten it.`, 413);
  }
  if (cvLines.some((line) => line.length > MAX_CV_LINE_CHARS)) {
    return refuse(
      `One line of your CV is over ${MAX_CV_LINE_CHARS} characters. Please split it.`,
      413
    );
  }
  if (cvLines.join("\n").length > MAX_CV_CHARS) {
    return refuse(
      `Your CV is over ${number(MAX_CV_CHARS)} characters. Please shorten it.`,
      413
    );
  }

  if (!needsJob) return { cvLines, job: "" };
  if (typeof job !== "string" || !job.trim()) {
    return refuse("Paste a job description first.", 400);
  }
  if (job.length > MAX_JOB_CHARS) {
    return refuse(
      `The job description is over ${number(MAX_JOB_CHARS)} characters. Please shorten it.`,
      413
    );
  }
  return { cvLines, job };
}

/**
 * The only way to reach Groq from a route. In order: is JATA open, is the
 * request small enough, is the visitor within their limits, and only then the
 * AI. A refused request costs no tokens.
 */
export async function runAiTask<T>(request: Request, task: AiTask<T>): Promise<Response> {
  if (!isOpen()) return refuse("JATA is being rebuilt.", 503);

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body.ok) {
    return body.reason === "too-big"
      ? refuse("That's too much text for one request.", 413)
      : refuse("That request couldn't be read.", 400);
  }

  const input = checkInput(body.value, task.needsJob);
  if (input instanceof Response) return input;

  const apiKey = getGroqKey();
  if (!apiKey) return refuse("The AI service isn't set up on this server.", 503);

  const limit = await enforceRateLimit(request, task.action);
  if (!limit.ok) return refuse(limit.message, 429);

  const result = await askGroq(apiKey, task.prepare(input));
  if (result.ok) {
    return Response.json(result.value, { headers: { "Cache-Control": "no-store" } });
  }
  if (result.reason === "busy") {
    const wait = result.retryAfterSeconds;
    return refuse(`The AI is busy. Try again in ${describeWait(wait)}.`, 503, wait);
  }
  return result.reason === "slow"
    ? refuse("The AI took too long to answer. Please try again.", 504)
    : refuse("The AI's answer couldn't be used. Please try again.", 502);
}

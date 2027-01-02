import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiTask } from "@/lib/ai-gate";
import {
  MAX_BODY_BYTES,
  MAX_CV_CHARS,
  MAX_CV_LINE_CHARS,
  MAX_CV_LINES,
  MAX_JOB_CHARS,
} from "@/lib/limits";

const SECRET_TEXT = "Zanzibar";
const CV = { cvLines: [`Ran a made-up shop in ${SECRET_TEXT}`], job: `Shopkeeper, ${SECRET_TEXT}` };

const task: AiTask<{ id: string }> = {
  action: "pick",
  needsJob: true,
  prepare: ({ cvLines, job }) => ({
    system: "Pick a line.",
    user: `${cvLines.join("\n")}\n${job}`,
    name: "pick",
    schema: {},
    maxTokens: 100,
    validate: (value) => (value as { id?: string })?.id ? (value as { id: string }) : null,
  }),
};

const groqReply = (content: string, finish_reason = "stop") =>
  Response.json({
    choices: [{ finish_reason, message: { content } }],
    usage: { total_tokens: 42 },
  });

const post = (body: unknown, headers?: HeadersInit) =>
  new Request("http://localhost/api/pick", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** A body of `total` bytes sent in 16 KB pieces, counting how much was read. */
function streamed(total: number, headers?: HeadersInit) {
  const sent = { bytes: 0, stopped: false };
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent.bytes >= total) return controller.close();
        sent.bytes += 16_384;
        controller.enqueue(new Uint8Array(16_384).fill(97));
      },
      cancel() {
        sent.stopped = true;
      },
    },
    { highWaterMark: 0 }
  );
  const init = { method: "POST", body, headers, duplex: "half" };
  return { request: new Request("http://localhost/api/pick", init as RequestInit), sent };
}

const groq = vi.fn<typeof fetch>();
const logged: unknown[] = [];

/** A fresh copy each time, so one test's visitor limits don't affect another. */
async function run(request: Request, custom = task) {
  vi.resetModules();
  const { runAiTask } = await import("@/lib/ai-gate");
  const response = await runAiTask(request, custom);
  return { response, status: response.status, body: await response.json() };
}

beforeEach(() => {
  vi.stubEnv("JATA_OPEN", "true");
  vi.stubEnv("GROQ_API_KEY", "fake-key");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  groq.mockReset().mockImplementation(async () => groqReply('{"id":"L1"}'));
  vi.stubGlobal("fetch", groq);
  logged.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(...args));
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the open switch", () => {
  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["a misspelled value", "ture"],
    ["the wrong capitals", "True"],
    ["another word for yes", "1"],
    ["a stray space", "true "],
  ])("stays closed when it is %s", async (_name, value) => {
    vi.stubEnv("JATA_OPEN", value);
    expect((await run(post(CV))).status).toBe(503);
    expect(groq).not.toHaveBeenCalled();
  });

  it("stays closed when the setting's name is misspelled or public", async () => {
    vi.stubEnv("JATA_OPEN", undefined);
    vi.stubEnv("JATA_OPNE", "true");
    vi.stubEnv("NEXT_PUBLIC_JATA_OPEN", "true");
    expect((await run(post(CV))).status).toBe(503);
    expect(groq).not.toHaveBeenCalled();
  });

  it("doesn't read the request while closed", async () => {
    vi.stubEnv("JATA_OPEN", "");
    const { request, sent } = streamed(4 * 1024 * 1024);
    expect((await run(request)).status).toBe(503);
    expect(sent.bytes).toBe(0);
  });

  it("opens when it is exactly true", async () => {
    expect(await run(post(CV))).toMatchObject({ status: 200, body: { id: "L1" } });
  });
});

describe("raw request size", () => {
  const FOUR_MB = 4 * 1024 * 1024;

  it("stops reading a 4 MB request once it passes the limit", async () => {
    const { request, sent } = streamed(FOUR_MB);
    expect((await run(request)).status).toBe(413);
    expect(sent.bytes).toBeLessThanOrEqual(MAX_BODY_BYTES + 16_384);
    expect(sent.stopped).toBe(true);
    expect(groq).not.toHaveBeenCalled();
  });

  it("doesn't read a request that says it is 4 MB", async () => {
    const { request, sent } = streamed(FOUR_MB, { "content-length": String(FOUR_MB) });
    expect((await run(request)).status).toBe(413);
    expect(sent.bytes).toBe(0);
    expect(groq).not.toHaveBeenCalled();
  });

  it("isn't fooled by a 4 MB request that says it is small", async () => {
    const { request, sent } = streamed(FOUR_MB, { "content-length": "10" });
    expect((await run(request)).status).toBe(413);
    expect(sent.bytes).toBeLessThanOrEqual(MAX_BODY_BYTES + 16_384);
  });

  it("accepts a body of exactly the limit and refuses one byte more", async () => {
    const json = JSON.stringify(CV);
    expect((await run(post(json.padEnd(MAX_BODY_BYTES)))).status).toBe(200);
    expect((await run(post(json.padEnd(MAX_BODY_BYTES + 1)))).status).toBe(413);
  });

  it("has room for the largest CV and job in a 3-byte script", async () => {
    const cvLines = Array(MAX_CV_CHARS / 400).fill("字".repeat(399));
    expect((await run(post({ cvLines, job: "字".repeat(MAX_JOB_CHARS) }))).status).toBe(200);
  });
});

describe("text limits", () => {
  // Lines are joined with a line break, which counts as one character.
  const fullCv = Array(MAX_CV_CHARS / 400).fill("a".repeat(399));
  fullCv[0] += "a";

  it.each([
    ["CV characters", { ...CV, cvLines: fullCv }, { ...CV, cvLines: ["aa", ...fullCv.slice(1), "a".repeat(398)] }],
    ["CV lines", { ...CV, cvLines: Array(MAX_CV_LINES).fill("a") }, { ...CV, cvLines: Array(MAX_CV_LINES + 1).fill("a") }],
    ["characters in a line", { ...CV, cvLines: ["a".repeat(MAX_CV_LINE_CHARS)] }, { ...CV, cvLines: ["a".repeat(MAX_CV_LINE_CHARS + 1)] }],
    ["job characters", { ...CV, job: "a".repeat(MAX_JOB_CHARS) }, { ...CV, job: "a".repeat(MAX_JOB_CHARS + 1) }],
  ])("allows the most %s and refuses one more", async (_name, most, tooMany) => {
    expect((await run(post(most))).status).toBe(200);
    groq.mockClear();
    expect((await run(post(tooMany))).status).toBe(413);
    expect(groq).not.toHaveBeenCalled();
  });

  it.each([
    ["text that isn't JSON", "{oops"],
    ["null", "null"],
    ["no CV", { job: "A job" }],
    ["a blank CV", { ...CV, cvLines: [" "] }],
    ["a CV with something other than text", { ...CV, cvLines: ["a", 5] }],
    ["no job", { cvLines: CV.cvLines }],
  ])("refuses %s", async (_name, body) => {
    expect((await run(post(body))).status).toBe(400);
    expect(groq).not.toHaveBeenCalled();
  });

  it("never passes on a job the task didn't ask for", async () => {
    const prepare = vi.fn(task.prepare);
    await run(post(CV), { ...task, needsJob: false, prepare });
    expect(prepare).toHaveBeenCalledWith({ cvLines: CV.cvLines, job: "" });
  });
});

describe("before and after the AI", () => {
  it("stops at the visitor limit without calling the AI", async () => {
    vi.resetModules();
    const { runAiTask } = await import("@/lib/ai-gate");
    expect((await runAiTask(post(CV), task)).status).toBe(200);
    expect((await runAiTask(post(CV), task)).status).toBe(429);
    expect(groq).toHaveBeenCalledTimes(1);
  });

  it("says so when there is no key", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    expect((await run(post(CV))).status).toBe(503);
    expect(groq).not.toHaveBeenCalled();
  });

  it.each([
    [7, "7 seconds"],
    [90, "2 minutes"],
    [7200, "2 hours"],
  ])("passes on Groq's wait of %i seconds", async (seconds, words) => {
    groq.mockResolvedValue(
      new Response("{}", { status: 429, headers: { "retry-after": String(seconds) } })
    );
    const { response, status, body } = await run(post(CV));
    expect(status).toBe(503);
    expect(response.headers.get("retry-after")).toBe(String(seconds));
    expect(body.error).toContain(words);
    expect(groq).toHaveBeenCalledTimes(1);
  });

  it("gives up on a slow reply", async () => {
    groq.mockRejectedValue(new DOMException("too slow", "TimeoutError"));
    expect((await run(post(CV))).status).toBe(504);
  });
});

describe("logs", () => {
  it.each([
    ["a good reply", async () => groqReply(`{"id":"${SECRET_TEXT}"}`)],
    ["broken JSON", async () => groqReply(`${SECRET_TEXT} {`)],
    ["a reply of the wrong shape", async () => groqReply(`{"text":"${SECRET_TEXT}"}`)],
    ["a reply that was cut off", async () => groqReply(`{"id":"${SECRET_TEXT}"}`, "length")],
    ["a response that isn't JSON", async () => new Response(SECRET_TEXT)],
    ["an error that quotes the CV", async () => new Response(SECRET_TEXT, { status: 400 })],
    ["a network error that quotes the CV", async () => Promise.reject(new Error(SECRET_TEXT))],
  ])("hold only the model, status, time and tokens after %s", async (name, reply) => {
    groq.mockImplementation(reply);
    expect((await run(post(CV))).status).toBe(name === "a good reply" ? 200 : 502);
    expect(logged).toHaveLength(1);
    expect(Object.keys(JSON.parse(logged[0] as string))).toEqual(["model", "status", "ms", "tokens"]);
    expect(String(logged[0])).not.toContain(SECRET_TEXT);
  });

  it("hold nothing from a request that isn't JSON", async () => {
    await run(post(`${SECRET_TEXT} {`));
    expect(logged).toEqual([]);
  });
});

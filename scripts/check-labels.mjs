// Labels made-up CVs with the real AI, compares the answers with a hand-written
// key, and measures tokens against the 40% target.
// Run: npm run check:labels
// Takes several minutes, because it waits to stay under Groq's limit per minute.
import { registerHooks } from "node:module";

// Lets Node run JATA's own files, which import each other without ".ts".
registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\.?\//.test(name) && !/\.(ts|mjs|js)$/.test(name) ? `${name}.ts` : name, context),
});
const { askGroq, getGroqKey } = await import("../lib/groq.ts");
const { MAX_CV_CHARS, MAX_CV_LINES } = await import("../lib/limits.ts");
const { labelRequest } = await import("../lib/cv/label-request.ts");
const { settleLabel } = await import("../lib/cv/headings.ts");
const { findPrivate, outgoingLines } = await import("../lib/cv/private.ts");
const { asRead, ENGLISH, INDONESIAN, longer, oneColumn } = await import("../tests/made-up-cvs.ts");

const TARGET = 3_200;
const ROUNDS = 3;
const key = getGroqKey();
if (!key) {
  console.error("GROQ_API_KEY is not set in .env.local.");
  process.exit(1);
}

// Reads the token counts from Groq's own reply, without changing the server code.
let last;
const realFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
  const response = await realFetch(...args);
  const body = await response.clone().json().catch(() => null);
  last = { usage: body?.usage, left: Number(response.headers.get("x-ratelimit-remaining-tokens")) };
  return response;
};
console.info = () => {};

const many = Array.from({ length: MAX_CV_LINES - 1 }, (_, index) => ({ text: `Made-up skill number ${index}`, label: "skill" }));
const cases = [
  ["normal, English", oneColumn(ENGLISH), ROUNDS],
  ["normal, Indonesian", oneColumn(INDONESIAN), ROUNDS],
  ["full-size, English", longer(ENGLISH, MAX_CV_CHARS, MAX_CV_LINES), ROUNDS],
  ["full-size, Indonesian", longer(INDONESIAN, MAX_CV_CHARS, MAX_CV_LINES), ROUNDS],
  [`${MAX_CV_LINES} short lines`, [{ text: "Skills", label: "heading" }, ...many], 1],
];

let failed = false;
for (const [name, source, rounds] of cases) {
  const lines = source.map((line, index) => ({ id: `L${index}`, text: asRead(line), bullet: line.bullet === true }));
  const outgoing = outgoingLines(lines, findPrivate(lines).items);
  const expected = outgoing.map((line) => source[Number(line.id.slice(1))].label);
  const characters = lines.map((line) => line.text).join("\n").length;
  console.log(`\n${name}: ${characters} characters, ${lines.length} lines, ${outgoing.length} sent`);

  for (let round = 1; round <= rounds; round++) {
    if (last && last.left < 4_000) await new Promise((done) => setTimeout(done, ((4_200 - last.left) / 8_000) * 60_000));
    const started = Date.now();
    const result = await askGroq(key, labelRequest(outgoing.map((line) => line.sent)));
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const usage = last.usage;
    const thinking = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    const tokens = usage
      ? `${usage.prompt_tokens} prompt + ${thinking} thinking + ${usage.completion_tokens - thinking} reply = ${usage.total_tokens} (${((usage.total_tokens / 8_000) * 100).toFixed(0)}%)`
      : "no token count";
    // Judged as the screen shows them, after plain code has settled the section titles.
    const wrong = result.ok
      ? expected.flatMap((label, index) => {
          const line = lines[Number(outgoing[index].id.slice(1))];
          const given = settleLabel(line, result.value.labels[index]);
          return given === label ? [] : [`${outgoing[index].sent} → ${given}, not ${label}`];
        })
      : [`no answer: ${result.reason}`];
    if (wrong.length > 0 || !(usage?.total_tokens <= TARGET)) failed = true;
    console.log(`  ${round}. ${wrong.length === 0 ? "all right" : `${wrong.length} wrong`}, ${seconds} s, ${tokens}, ${last.left} left this minute`);
    for (const line of wrong.slice(0, 6)) console.log(`       ${line}`);
  }
}
process.exit(failed ? 1 : 0);

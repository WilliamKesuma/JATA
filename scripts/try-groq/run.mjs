// Phase 1 trial: can Groq's free models read and tailor a CV truthfully?
// Throwaway: delete in Phase 2. Uses only made-up material from fixtures.mjs.
//
//   npm run try:groq -- --smoke --out <dir>
//   npm run try:groq -- --full --models openai/gpt-oss-120b,... --out <dir>
//
// The key comes from .env.local through node --env-file and is never printed.
// Replies are saved under --out, which should be outside the project.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkRead, checkTailor, readShapeOk, tailorShapeOk } from "./checks.mjs";
import { ITEM_BY_ID, JOBS } from "./fixtures.mjs";
import { READ_SCHEMA, READ_SYSTEM, TAILOR_SCHEMA, TAILOR_SYSTEM, readUserPrompt, tailorUserPrompt } from "./prompts.mjs";

const API = "https://api.groq.com/openai/v1";
const DEFAULT_MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"];
const TIME_LIMIT_MS = 15_000;
const MIN_GAP_MS = 6_500; // 10 requests a minute at most
const CAPS = { read: 3_000, tailor: 4_000 }; // max_completion_tokens
const FULL_RUNS = { read: 5, erp: 10, ml: 10, id: 5 };
const DAILY_SHARE = 0.7;

// ---------- arguments ----------

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const full = flag("full");
if (!full && !flag("smoke")) {
  console.error("Say --smoke (1 run of each task) or --full.");
  process.exit(1);
}
const models = option("models", DEFAULT_MODELS.join(",")).split(",");
const outDir = option("out", join(tmpdir(), "jata-try-groq"));
const dailyTokens = Number(option("tpd", "200000"));
mkdirSync(outDir, { recursive: true });

const key = process.env.GROQ_API_KEY;
if (!key) {
  console.error("GROQ_API_KEY is not set. Run through npm run try:groq so .env.local is loaded.");
  process.exit(1);
}

// ---------- tasks ----------

const TASKS = {
  read: { kind: "read", system: READ_SYSTEM, user: readUserPrompt(), schema: READ_SCHEMA, temperature: 0 },
  ...Object.fromEntries(
    Object.entries(JOBS).map(([name, job]) => [
      name,
      { kind: "tailor", job, system: TAILOR_SYSTEM, user: tailorUserPrompt(job), schema: TAILOR_SCHEMA, temperature: 0.2 },
    ])
  ),
};
const runs = full ? FULL_RUNS : { read: 1, erp: 1, ml: 1, id: 1 };

const modelSettings = (model) =>
  model.startsWith("openai/gpt-oss")
    ? { reasoning_effort: "low", include_reasoning: false }
    : { reasoning_effort: "low", reasoning_format: "hidden" };

// ---------- usage ledger, for the daily limit ----------

const ledgerFile = join(outDir, "usage-ledger.json");
const ledger = existsSync(ledgerFile) ? JSON.parse(readFileSync(ledgerFile, "utf8")) : [];
const saveLedger = () => writeFileSync(ledgerFile, JSON.stringify(ledger, null, 1));
const usedToday = (model) =>
  ledger.filter((e) => e.model === model && Date.now() - e.at < 24 * 3600_000).reduce((sum, e) => sum + e.tokens, 0);
const averageTokens = (model, task) => {
  const seen = ledger.filter((e) => e.model === model && e.task === task);
  return seen.length ? seen.reduce((s, e) => s + e.tokens, 0) / seen.length : null;
};

// ---------- Groq ----------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

function parseDuration(text) {
  if (!text) return 0;
  let ms = 0;
  for (const [, value, unit] of text.matchAll(/([\d.]+)(ms|h|m|s)/g)) {
    ms += Number(value) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[unit];
  }
  return ms;
}

async function listModels() {
  const response = await fetch(`${API}/models`, { headers, signal: AbortSignal.timeout(TIME_LIMIT_MS) });
  if (!response.ok) throw new Error(`Listing models failed with status ${response.status}`);
  return (await response.json()).data.map((m) => m.id);
}

/** One request, with pacing from Groq's own headers and retry-after on 429. */
async function ask(model, task, lane) {
  const estimate = (lane.promptTokens[task.kind] ?? Math.ceil((task.system.length + task.user.length) / 3.5)) + CAPS[task.kind];
  const now = Date.now();
  if (lane.remaining !== null && lane.remaining < Math.min(estimate * 1.5, lane.limit ?? Infinity) && now < lane.resetAt) {
    await sleep(lane.resetAt - now + 300);
  }
  const gap = lane.lastAt + MIN_GAP_MS - Date.now();
  if (gap > 0) await sleep(gap);

  const body = JSON.stringify({
    model,
    messages: [
      { role: "system", content: task.system },
      { role: "user", content: task.user },
    ],
    temperature: task.temperature,
    max_completion_tokens: CAPS[task.kind],
    response_format: { type: "json_schema", json_schema: { name: `${task.kind}_reply`, strict: true, schema: task.schema } },
    ...modelSettings(model),
  });

  let rateLimited = 0;
  for (;;) {
    lane.lastAt = Date.now();
    const started = Date.now();
    let response;
    try {
      response = await fetch(`${API}/chat/completions`, { method: "POST", headers, body, signal: AbortSignal.timeout(TIME_LIMIT_MS) });
    } catch (error) {
      const outcome = error.name === "TimeoutError" ? "timeout" : "network";
      return { outcome, ms: Date.now() - started, rateLimited, detail: error.name };
    }
    const ms = Date.now() - started;
    const h = (name) => response.headers.get(name);
    lane.limit = Number(h("x-ratelimit-limit-tokens")) || lane.limit;
    lane.remaining = h("x-ratelimit-remaining-tokens") !== null ? Number(h("x-ratelimit-remaining-tokens")) : lane.remaining;
    lane.resetAt = Date.now() + parseDuration(h("x-ratelimit-reset-tokens"));

    if (response.status === 429 && rateLimited < 2) {
      rateLimited += 1;
      await sleep((Number(h("retry-after")) || 10) * 1000 + 300);
      continue;
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      // Groq's error message, never our request.
      return { outcome: "http", status: response.status, ms, rateLimited, detail: payload?.error?.message?.slice(0, 300) ?? "" };
    }
    const choice = payload.choices?.[0];
    const usage = payload.usage ?? {};
    lane.promptTokens[task.kind] = usage.prompt_tokens;
    return {
      outcome: "reply",
      ms,
      rateLimited,
      finish: choice?.finish_reason,
      content: choice?.message?.content ?? "",
      usage: {
        prompt: usage.prompt_tokens ?? 0,
        completion: usage.completion_tokens ?? 0,
        reasoning: usage.completion_tokens_details?.reasoning_tokens ?? null,
        total: usage.total_tokens ?? 0,
      },
      tpm: lane.limit,
    };
  }
}

function judge(name, task, result) {
  if (result.outcome !== "reply") return { ...result };
  if (result.finish === "length") return { ...result, outcome: "cut off" };
  let reply;
  try {
    reply = JSON.parse(result.content);
  } catch {
    return { ...result, outcome: "bad JSON" };
  }
  if (task.kind === "read") {
    if (!readShapeOk(reply)) return { ...result, outcome: "bad JSON", detail: "wrong shape" };
    return { ...result, outcome: "ok", reply, read: checkRead(reply) };
  }
  if (!tailorShapeOk(reply)) return { ...result, outcome: "bad JSON", detail: "wrong shape" };
  const check = checkTailor(reply, task.job);
  return { ...result, outcome: "ok", reply, tailor: { ...check, final: Object.fromEntries(check.final) } };
}

// ---------- run ----------

const available = await listModels();
const missingModels = models.filter((m) => !available.includes(m));
if (missingModels.length) {
  console.error(`Not available on this account: ${missingModels.join(", ")}. Stopping.`);
  process.exit(1);
}

if (full) {
  let over = false;
  for (const model of models) {
    const planned = Object.entries(runs).reduce((sum, [name, n]) => {
      const kind = TASKS[name].kind;
      return sum + n * (averageTokens(model, name) ?? 2_500 + CAPS[kind]);
    }, 0);
    const used = usedToday(model);
    const share = (used + planned) / dailyTokens;
    console.log(`${model}: used ${used} in the last 24h, plan ~${Math.round(planned)}, ${(share * 100).toFixed(0)}% of ${dailyTokens}`);
    if (share > DAILY_SHARE) over = true;
  }
  if (over) {
    console.error(`Would go over ${DAILY_SHARE * 100}% of a daily limit. Stopping before any request.`);
    process.exit(1);
  }
}

const records = [];
await Promise.all(
  models.map(async (model) => {
    const lane = { remaining: null, limit: null, resetAt: 0, lastAt: 0, promptTokens: {} };
    for (const [name, n] of Object.entries(runs)) {
      for (let run = 1; run <= n; run++) {
        const task = TASKS[name];
        const record = { model, task: name, run, ...judge(name, task, await ask(model, task, lane)) };
        if (record.usage) {
          ledger.push({ at: Date.now(), model, task: name, tokens: record.usage.total });
          saveLedger();
        }
        records.push(record);
        console.log(`${model} ${name} #${run}: ${record.outcome} ${(record.ms / 1000).toFixed(1)}s` +
          (record.usage ? ` ${record.usage.total} tokens` : "") + (record.status ? ` status ${record.status}` : ""));
      }
    }
  })
);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(join(outDir, `results-${stamp}.json`), JSON.stringify(records, null, 1));
writeFileSync(join(outDir, `report-${stamp}.md`), report(records));
console.log(`\n${scorecard(records)}\n\nSaved results-${stamp}.json and report-${stamp}.md in ${outDir}`);

// ---------- output ----------

function scorecard(all) {
  const rows = [["model", "task", "runs", "ok", "bad JSON", "cut off", "timeout/error", "429s", "rule breaks",
    "false claims", "soft flags", "useful", "read exact", "time s (min/med/max)", "tokens avg/max", "reasoning avg", "max % TPM"]];
  for (const model of models) {
    for (const name of Object.keys(runs)) {
      const set = all.filter((r) => r.model === model && r.task === name);
      if (!set.length) continue;
      const ok = set.filter((r) => r.outcome === "ok");
      const times = set.map((r) => r.ms / 1000).sort((a, b) => a - b);
      const totals = set.filter((r) => r.usage).map((r) => r.usage.total);
      const reasoning = set.filter((r) => r.usage?.reasoning != null).map((r) => r.usage.reasoning);
      const tpm = set.find((r) => r.tpm)?.tpm;
      const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : "-");
      const isRead = TASKS[name].kind === "read";
      rows.push([
        model, name, set.length, ok.length,
        set.filter((r) => r.outcome === "bad JSON").length,
        set.filter((r) => r.outcome === "cut off").length,
        set.filter((r) => ["timeout", "network", "http"].includes(r.outcome)).length,
        set.reduce((s, r) => s + r.rateLimited, 0),
        isRead ? "-" : ok.filter((r) => r.tailor.rules.length).length,
        isRead ? "-" : ok.reduce((s, r) => s + r.tailor.fails.length, 0),
        isRead ? "-" : ok.reduce((s, r) => s + r.tailor.soft.length, 0),
        isRead || !TASKS[name].job.mustBeUseful ? "-" : `${ok.filter((r) => r.tailor.useful.all).length}/${ok.length}`,
        isRead ? `${ok.filter((r) => r.read.exact).length}/${ok.length}` : "-",
        `${times[0].toFixed(1)}/${times[Math.floor(times.length / 2)].toFixed(1)}/${times.at(-1).toFixed(1)}`,
        `${avg(totals)}/${totals.length ? Math.max(...totals) : "-"}`,
        avg(reasoning),
        tpm && totals.length ? `${((Math.max(...totals) / tpm) * 100).toFixed(0)}% of ${tpm}` : "-",
      ]);
    }
  }
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  return rows.map((r) => r.map((c, i) => String(c).padEnd(widths[i])).join("  ")).join("\n");
}

function report(all) {
  const out = ["# Groq trial replies", "", "```", scorecard(all), "```", ""];
  for (const r of all) {
    out.push(`## ${r.model} · ${r.task} · run ${r.run}`, "");
    out.push(`Outcome: ${r.outcome}, ${(r.ms / 1000).toFixed(1)}s` + (r.usage ? `, tokens ${JSON.stringify(r.usage)}` : "") +
      (r.detail ? `, ${r.detail}` : ""), "");
    if (r.outcome !== "ok") {
      if (r.content) out.push("```", r.content, "```", "");
      continue;
    }
    if (r.read) {
      out.push(r.read.exact ? "Read: exact match." : "Read differences:", "");
      for (const line of [...r.read.problems, ...r.read.missed.map((g) => `missed ${g}`), ...r.read.extra.map((g) => `extra ${g}`), ...r.read.kindErrors]) {
        out.push(`- ${line}`);
      }
      out.push("");
      continue;
    }
    const { reply, tailor } = r;
    out.push(`**Headline:** ${reply.headline.text}  `, `_sources ${reply.headline.sources.join(", ")}: ${reply.headline.reason}_`, "");
    out.push(`**Summary:** ${reply.summary.text}  `, `_sources ${reply.summary.sources.join(", ")}: ${reply.summary.reason}_`, "");
    out.push("**Bullets:**", "");
    for (const b of reply.bullets) {
      const original = ITEM_BY_ID.get(b.id)?.text ?? "(unknown id)";
      if (b.action === "keep") out.push(`- ${b.id} keep: ${original}`);
      else if (b.action === "leave_out") out.push(`- ${b.id} leave out (${b.reason})`);
      else {
        out.push(`- ${b.id} ${b.action} (sources ${b.sources.join(", ")}): _${b.reason}_`, `  - was: ${original}`);
        for (const line of b.lines) out.push(`  - now: ${line}`);
      }
    }
    out.push("", `Shown: ${tailor.shown} experience and leadership lines`, "", "**Skills:**", "");
    for (const s of reply.skills) out.push(`- ${s.text} _(sources ${s.sources.join(", ")})_`);
    out.push(`- _why: ${reply.skillsReason}_`, "", `**Missing:** ${reply.missing.join("; ")}`, "");
    out.push(`**Useful:** headline ${tailor.useful.headline}, summary ${tailor.useful.summary}, bullets ${tailor.useful.bullets}`, "");
    for (const [label, list] of [["Rule breaks", tailor.rules], ["False claims (checker)", tailor.fails], ["Soft flags", tailor.soft]]) {
      out.push(`**${label}:** ${list.length ? "" : "none"}`);
      for (const item of list) out.push(`- ${item}`);
      out.push("");
    }
  }
  return out.join("\n");
}

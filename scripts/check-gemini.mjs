// Times each Gemini model on a tiny request and a CV-sized one.
// Run: node --env-file=.env.local scripts/check-gemini.mjs
const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
];
const TESTS = {
  tiny: "Reply with exactly: OK",
  "CV-sized": "Write 25 made-up CV achievements as a JSON array. Each has id, category, tags, text, role, org, dates, metrics and strength.",
};

async function time(model, prompt) {
  const start = Date.now();
  let outcome;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
        },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }),
        signal: AbortSignal.timeout(60_000),
      }
    );
    const body = await response.json();
    outcome = response.ok ? "ok" : `${response.status} ${body.error?.status ?? ""}`;
  } catch (error) {
    outcome = error.name === "TimeoutError" ? "no answer in 60s" : `network: ${error.cause?.code ?? error.name}`;
  }
  return `${outcome}, ${((Date.now() - start) / 1000).toFixed(1)}s`;
}

for (const [name, prompt] of Object.entries(TESTS)) {
  console.log(`\n${name} request`);
  await Promise.all(
    MODELS.map(async (model) => console.log(`  ${model.padEnd(24)}${await time(model, prompt)}`))
  );
}

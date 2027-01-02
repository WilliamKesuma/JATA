// Sends one tiny made-up request through JATA's own Groq code.
// Run: npm run check:groq
import { askGroq, getGroqKey } from "../lib/groq.ts";

const key = getGroqKey();
if (!key) {
  console.error("GROQ_API_KEY is not set in .env.local.");
  process.exit(1);
}

const result = await askGroq(key, {
  system: "Pick the one line that is about cooking. Reply with its ID.",
  user: "L1: Repaired bicycles at a made-up shop\nL2: Baked bread at a made-up cafe",
  name: "pick_line",
  schema: {
    type: "object",
    properties: { id: { type: "string", enum: ["L1", "L2"] } },
    required: ["id"],
    additionalProperties: false,
  },
  maxTokens: 500,
  validate: (value) => (value?.id === "L2" ? value.id : null),
});
console.log(result.ok ? "Groq works." : `Groq failed: ${result.reason}.`);
process.exit(result.ok ? 0 : 1);

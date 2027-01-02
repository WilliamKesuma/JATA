import { defineConfig } from "@playwright/test";

/** Nothing in these tests may reach Groq or Upstash, whatever .env.local holds. */
const noKeys = { GROQ_API_KEY: "", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };

// Tests the production build, because its security policy is the real one.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  fullyParallel: true,
  workers: "50%",
  use: { channel: "chrome", baseURL: "http://localhost:3211" },
  webServer: [
    { command: "npx next start -p 3211", port: 3211, env: { ...noKeys, JATA_OPEN: "true" } },
    { command: "npx next start -p 3212", port: 3212, env: { ...noKeys, JATA_OPEN: "" } },
  ],
});

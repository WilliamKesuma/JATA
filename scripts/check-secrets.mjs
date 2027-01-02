// Searches the files a browser can download for keys and server settings.
// Run after a build: npm run check:secrets
// Prints file names only, never what was found.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".";
const SECRET_SETTINGS = ["GROQ_API_KEY", "UPSTASH_REDIS_REST_TOKEN", "UPSTASH_REDIS_REST_URL"];
const PATTERNS = [/gsk_[A-Za-z0-9]{20,}/, /[a-z0-9-]+\.upstash\.io/];

// The names, and the real values too when .env.local has them.
const words = [
  ...SECRET_SETTINGS,
  "JATA_OPEN",
  ...SECRET_SETTINGS.map((name) => process.env[name]?.trim()).filter((value) => value?.length >= 8),
];

const filesIn = (folder) =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
    : [];

const scripts = filesIn(join(root, ".next/static"));
if (scripts.length === 0) {
  console.error("No built browser files found. Run npm run build first.");
  process.exit(1);
}
const files = [
  ...scripts,
  ...filesIn(join(root, "public")),
  // Pages built ahead of time are sent to the browser as they are.
  ...filesIn(join(root, ".next/server/app")).filter((file) => /\.(html|rsc|body)$/.test(file)),
];

const leaks = files.filter((file) => {
  const text = readFileSync(file, "utf8");
  return words.some((word) => text.includes(word)) || PATTERNS.some((pattern) => pattern.test(text));
});

if (leaks.length > 0) {
  console.error(`Possible secrets in ${leaks.length} browser file(s):`);
  for (const file of leaks) console.error(`  ${file}`);
  process.exit(1);
}
console.log(`No secrets in ${files.length} browser files.`);

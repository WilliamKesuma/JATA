import { describe, expect, it } from "vitest";
import { filterBullets, rankRelevantBullets, type ExperienceBullet } from "@/lib/experience";
import { pickBestResult, toTailorResult, type TailorResult } from "@/lib/tailor";

const bullet = (id: string, extra: Partial<ExperienceBullet> = {}): ExperienceBullet => ({
  id,
  category: "product-operations",
  tags: [],
  text: "Did something",
  context: { role: "Analyst", org: "Acme", dates: "2026" },
  metrics: null,
  strength: "low",
  ...extra,
});

const reply = (words: number): TailorResult => ({
  summary: "Summary.",
  coverEmail: Array(words).fill("word").join(" "),
  selectedBulletIds: [],
});

async function* stream(...results: TailorResult[]) {
  yield* results;
}

describe("toTailorResult", () => {
  it("keeps the AI's order and drops invented or repeated ids", () => {
    const result = toTailorResult(
      { summary: "S", coverEmail: "E", selectedBulletIds: ["c", "ghost", "a", "c"] },
      ["a", "b", "c"]
    );
    expect(result?.selectedBulletIds).toEqual(["c", "a"]);
  });

  it("rejects replies with missing parts", () => {
    expect(toTailorResult({ summary: "S", selectedBulletIds: [] }, [])).toBeNull();
    expect(toTailorResult(null, [])).toBeNull();
  });
});

describe("pickBestResult", () => {
  it("skips an email over 150 words when another reply fits", async () => {
    expect(await pickBestResult(stream(reply(220), reply(120)))).toEqual(reply(120));
  });

  it("settles for the shorter of two when neither fits", async () => {
    expect(await pickBestResult(stream(reply(170), reply(200), reply(120)))).toEqual(reply(170));
  });

  it("returns null when every model failed", async () => {
    expect(await pickBestResult(stream())).toBeNull();
  });
});

describe("experience bank", () => {
  it("shortlists the bullets closest to the job", () => {
    const bullets = [
      ...Array.from({ length: 25 }, (_, i) => bullet(`filler-${i}`)),
      bullet("match", { tags: ["UAT"], text: "Ran user acceptance testing" }),
    ];
    const ranked = rankRelevantBullets(bullets, "Needs UAT and acceptance testing", 20);
    expect(ranked).toHaveLength(20);
    expect(ranked[0].id).toBe("match");
  });

  it("searches metrics as well as text", () => {
    const bullets = [bullet("a", { metrics: "78 client companies" }), bullet("b")];
    expect(filterBullets(bullets, "all", "78 client").map((b) => b.id)).toEqual(["a"]);
  });
});

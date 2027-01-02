import { expect, it } from "vitest";
import { sectionsOf } from "@/lib/cv/sections";
import type { CvLine, Label } from "@/lib/cv/types";
import { asRead, ENGLISH, INDONESIAN, oneColumn } from "./made-up-cvs";

const cv = (...lines: [string, Label | null][]): CvLine[] =>
  lines.map(([text, label], index) => ({ id: `L${index}`, text, label, bullet: false }));

it.each([ENGLISH, INDONESIAN])("uses a $language CV's own titles, each once, and keeps every line in order", (made) => {
  const source = oneColumn(made);
  const sections = sectionsOf(cv(...source.map((line): [string, Label] => [asRead(line), line.label])));
  const titles = source.filter((line) => line.label === "heading").map((line) => line.text);
  expect(sections.map((section) => section.title?.text ?? section.name)).toEqual(["Name and contact", ...titles]);
  expect(sections.flatMap((section) => [section.title, ...section.lines.map(({ line }) => line)]).flatMap((line) => line?.text ?? [])).toEqual(
    source.map(asRead)
  );
  expect(sections.flatMap((section) => section.lines).some((line) => line.unexpected)).toBe(false);
});

it("names parts that have no title of their own", () => {
  const sections = sectionsOf(cv(["Ona Madeup", "name"], ["I bake.", "summary"], ["Cafe, 2019", "job"]));
  expect(sections.map((section) => section.name)).toEqual(["Name and contact", "Summary", "Jobs"]);
});

it("never names two parts the same", () => {
  const sections = sectionsOf(
    cv(["Ona Madeup", "name"], ["Baker", "other"], ["Leeds", "contact"], ["I bake.", "summary"], ["Call me", "contact"])
  );
  expect(sections.map((section) => section.name)).toEqual(["Name and contact", "Summary"]);
});

it("points out lines without a label, or with one that doesn't fit their section", () => {
  const [section] = sectionsOf(
    cv(["Skills", "heading"], ["Excel", "skill"], ["Word", "skill"], ["BSc", "education"], ["Hm", null])
  );
  expect(section.lines.map((line) => line.unexpected)).toEqual([false, false, true, true]);
});

it("copes with an empty CV and a title with nothing under it", () => {
  expect(sectionsOf([])).toEqual([]);
  expect(sectionsOf(cv(["Skills", "heading"]))).toMatchObject([{ title: { text: "Skills" }, lines: [] }]);
});

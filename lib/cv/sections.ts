import type { CvLine, Label } from "./types";

const GROUPS: Record<Exclude<Label, "heading">, string> = {
  name: "Name and contact",
  headline: "Name and contact",
  contact: "Name and contact",
  summary: "Summary",
  job: "Jobs",
  job_point: "Jobs",
  activity: "Activities",
  activity_point: "Activities",
  education: "Education",
  skill: "Skills",
  certificate: "Certificates",
  other: "Other",
};

/**
 * Part of a CV as step 3 shows it. `title` is the CV's own section title; a
 * part without one gets a plain `name`. An `unexpected` line has no label, or
 * one that doesn't fit its section, so the screen points it out.
 */
export type Section = {
  title: CvLine | null;
  name: string;
  lines: { line: CvLine; unexpected: boolean }[];
};

const groupOf = (line: CvLine) => (line.label && line.label !== "heading" ? GROUPS[line.label] : null);

/** The group most of the lines belong to. */
function mainGroup(lines: CvLine[]): string | null {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const group = groupOf(line);
    if (group) counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Splits a CV at its own section titles, keeping its order. */
export function sectionsOf(lines: CvLine[]): Section[] {
  const parts: { title: CvLine | null; lines: CvLine[] }[] = [];
  for (const line of lines) {
    const part = parts.at(-1);
    if (line.label === "heading") {
      parts.push({ title: line, lines: [] });
      continue;
    }
    const group = groupOf(line);
    // Above the first title, a new kind of line starts a part of its own. Each
    // kind does so once, so an odd label can't make the same name show twice.
    const startsPart =
      !part ||
      (!part.title &&
        group !== null &&
        group !== GROUPS.other &&
        !parts.some(({ lines: own }) => own.some((other) => groupOf(other) === group)));
    if (startsPart) parts.push({ title: null, lines: [line] });
    else part.lines.push(line);
  }
  return parts.map(({ title, lines: own }) => {
    const main = mainGroup(own);
    return {
      title,
      name: main ?? "Not sure",
      lines: own.map((line) => ({ line, unexpected: groupOf(line) === null || groupOf(line) !== main })),
    };
  });
}

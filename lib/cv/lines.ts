import { MAX_CV_LINE_CHARS, MAX_TEXT_CHARS } from "../limits";
import { ReadError } from "./read-error";
import type { RawLine } from "./types";

/** Bullet marks, including the private ones Word uses. A dash or "o" needs a space after it. */
const MARK = /^\s*(?:[•◦▪▫●○■□‣⁃∙·➢➤►✓✔❖\uf0b7\uf0a7\uf076\uf0d8\uf0fc]\s*|[-–—*o]\s+)/u;

/** One spelling for spaces, with characters that can't be seen removed. */
export function clean(text: string): string {
  return text
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
    .replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ")
    .trim();
}

/** Takes the bullet mark off a line. */
export function readMark(text: string): { text: string; bullet: boolean } {
  const bullet = MARK.test(text);
  return { text: clean(bullet ? text.replace(MARK, "") : text), bullet };
}

/** Joins two halves of a wrapped line. A word broken at its own hyphen gets no space. */
export function join(first: string, second: string): string {
  return /\p{L}-$/u.test(first) && /^\p{L}/u.test(second) ? first + second : `${first} ${second}`;
}

/** Splits a line that is over the limit, after a sentence where it can. */
function splitLong(line: RawLine): RawLine[] {
  const parts: RawLine[] = [];
  let rest = line.text;
  while (rest.length > MAX_CV_LINE_CHARS) {
    const start = rest.slice(0, MAX_CV_LINE_CHARS);
    const sentence = Math.max(start.lastIndexOf(". "), start.lastIndexOf("; ")) + 1;
    const cut = sentence > 0 ? sentence : Math.max(start.lastIndexOf(" "), 0) || MAX_CV_LINE_CHARS;
    parts.push({ ...line, text: rest.slice(0, cut).trim() });
    rest = rest.slice(cut).trim();
  }
  return [...parts, { ...line, text: rest }];
}

/** The last step for every kind of file. */
export function finishLines(lines: RawLine[]): RawLine[] {
  return lines.filter((line) => /[\p{L}\p{N}]/u.test(line.text)).flatMap(splitLong);
}

const firstWord = (text: string) => text.split(" ")[0].length;

/**
 * Lines from plain text. Text that was wrapped at a fixed width is joined
 * again; text that wasn't is left alone.
 */
export function linesFromText(text: string): RawLine[] {
  if (text.length > MAX_TEXT_CHARS) throw new ReadError("too-big-inside");
  const rows = text.split(/\r\n|[\n\r\f\v\u2028\u2029]/).map((raw) => ({
    ...readMark(raw),
    indent: raw.search(/\S/),
    length: raw.trimEnd().length,
  }));

  const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const nearWidth = rows.filter((row) => row.length > width - 15).length;
  const wrapped = width >= 40 && width <= 120 && nearWidth >= 3;

  const lines: RawLine[] = [];
  let previous: (typeof rows)[number] | null = null;
  // Where the text of the current bullet sits, to recognise its next rows.
  let bulletIndent: number | null = null;

  for (const row of rows) {
    const last = lines.at(-1);
    if (!row.text) {
      previous = null;
      continue;
    }
    const full = previous !== null && previous.length + 1 + firstWord(row.text) > width;
    const continues =
      last !== undefined &&
      previous !== null &&
      !row.bullet &&
      ((bulletIndent !== null && row.indent > bulletIndent) ||
        (wrapped && full));

    if (continues) {
      last.text = join(last.text, row.text);
    } else {
      lines.push({ text: row.text, bullet: row.bullet });
      bulletIndent = row.bullet ? row.indent : null;
    }
    previous = row;
  }
  return finishLines(lines);
}

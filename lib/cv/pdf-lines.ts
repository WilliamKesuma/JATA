import { clean, finishLines, join, readMark } from "./lines";
import type { RawLine } from "./types";

/** A piece of text on a PDF page. `y` grows upwards, as it does in a PDF. */
export type PdfItem = { text: string; x: number; y: number; width: number; size: number; font: string };

type Row = {
  text: string;
  bullet: boolean;
  /** A bullet known only by its indent. See markIndented. */
  indented: boolean;
  /** Left edge, bullet mark included. */
  left: number;
  /** Left edge of the words after the bullet mark. */
  textLeft: number;
  right: number;
  y: number;
  size: number;
  font: string;
  /** Has a wide gap, such as a job title with its dates on the right. */
  gap: boolean;
};

const PAGE_NUMBER =
  /^(?:(?:page|halaman|hal\.?)\s*\d{1,2}(?:\s*(?:of|\/|dari)\s*\d{1,2})?|\d{1,2}\s*(?:of|\/|dari)\s*\d{1,2}|[-–]?\s*\d{1,2}\s*[-–]?)$/i;
const HAS_DATE = /\b(?:19|20)\d\d\b|\b(?:present|now|sekarang|saat ini)\b/i;

/** Groups the pieces that share a baseline, top to bottom. */
function rowsOf(items: PdfItem[]): Row[] {
  const groups: PdfItem[][] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y)) {
    const group = groups.at(-1);
    if (group && group[0].y - item.y <= 0.45 * Math.max(group[0].size, item.size)) group.push(item);
    else groups.push([item]);
  }

  const rows: Row[] = [];
  let mark: Row | null = null;
  for (const group of groups) {
    group.sort((a, b) => a.x - b.x);
    let text = "";
    let gap = false;
    let right = group[0].x;
    const letters = new Map<string, number>();
    for (const item of group) {
      const space = item.x - right;
      if (text && space > 0.15 * item.size && !text.endsWith(" ")) text += " ";
      // A bullet mark also stands apart from its words. That isn't a gap.
      if (space > 2 * item.size && readMark(`${text} x`).text !== "x") gap = true;
      text += item.text;
      right = Math.max(right, item.x + item.width);
      const key = `${item.font}|${item.size.toFixed(1)}`;
      letters.set(key, (letters.get(key) ?? 0) + item.text.length);
    }
    const [font, size] = [...letters].sort((a, b) => b[1] - a[1])[0][0].split("|");
    const marked = readMark(text);
    const markAlone = group.length > 1 && !readMark(`${group[0].text.trim()} x`).text.startsWith(group[0].text.trim());
    const row: Row = {
      ...marked,
      indented: false,
      left: group[0].x,
      textLeft: marked.bullet && markAlone ? group[1].x : group[0].x,
      right,
      y: group[0].y,
      size: Number(size),
      font,
      gap,
    };
    if (readMark(`${clean(text)} x`).text === "x" && clean(text)) {
      // Only a mark: its words sit slightly lower.
      mark = row;
      continue;
    }
    if (mark && mark.y - row.y < row.size) {
      row.bullet = true;
      row.left = mark.left;
    }
    mark = null;
    if (row.text) rows.push(row);
  }
  return rows;
}

/**
 * Some programs draw bullet marks as shapes, so the text has none. Rows that
 * share a small indent, under rows of the same size that have none, are bullets.
 */
function markIndented(rows: Row[]): Row[] {
  const base = Math.min(...rows.map((row) => row.left));
  const near = (row: Row, left: number) => Math.abs(row.left - left) < 1;
  for (const row of rows) {
    const indent = row.left - base;
    row.indented =
      !row.bullet &&
      !row.gap &&
      indent > 0.7 * row.size &&
      indent < 4 * row.size &&
      rows.filter((other) => near(other, row.left)).length >= 3 &&
      rows.filter((other) => near(other, base) && Math.abs(other.size - row.size) < 0.5).length >= 2;
  }
  return rows;
}

/** Some of a page, in one column. `edge` is where its rows wrap, if not at the margin. */
type Part = { items: PdfItem[]; edge?: number };

/**
 * Finds a two-column page: an empty strip with plenty of rows on both sides.
 * Dates on the right and tables such as "Name : Budi" also leave a strip, but
 * they belong to the row they are on. Returns the parts in reading order.
 */
function splitColumns(items: PdfItem[]): Part[] {
  const whole = [{ items }];
  const sorted = [...items].sort((a, b) => b.y - a.y);
  if (sorted.length < 12) return whole;
  const left = Math.min(...items.map((item) => item.x));
  const right = Math.max(...items.map((item) => item.x + item.width));
  const height = sorted[0].y - sorted[sorted.length - 1].y;
  const starts = new Set(items.map((item) => Math.round(item.x) - 2));

  let best: { from: number; to: number; strip: number; gap: number; score: number } | null = null;
  for (const strip of starts) {
    if (strip < left + 0.15 * (right - left) || strip > right - 0.15 * (right - left)) continue;
    let from = 0;
    let edge = left;
    for (let index = 0; index <= sorted.length; index++) {
      const item = sorted[index];
      if (item && !(item.x < strip && item.x + item.width > strip - 6)) {
        if (item.x < strip) edge = Math.max(edge, item.x + item.width);
        continue;
      }
      const score = index - from;
      const gap = strip - edge;
      // The widest gap wins a tie, or bullet marks would land in the left column.
      if (score >= 12 && (!best || score > best.score || (score === best.score && gap > best.gap))) {
        best = { from, to: index, strip, gap, score };
      }
      from = index + 1;
      edge = left;
    }
  }
  if (!best) return whole;

  const { from, to, strip } = best;
  const band = sorted.slice(from, to);
  const sides = [band.filter((item) => item.x < strip), band.filter((item) => item.x >= strip)];
  const [leftRows, rightRows] = sides.map(rowsOf);
  if (leftRows.length < 6 || rightRows.length < 6) return whole;
  if (band[0].y - band[band.length - 1].y < 0.3 * height) return whole;
  if (rightRows.filter((row) => row.text.length < 40 && HAS_DATE.test(row.text)).length > rightRows.length / 2) {
    return whole;
  }
  const paired = (rows: Row[], others: Row[]) =>
    rows.filter((row) => others.some((other) => Math.abs(other.y - row.y) < 0.3 * row.size)).length / rows.length;
  const labelWidth = leftRows.reduce((sum, row) => sum + row.text.length, 0) / leftRows.length;
  if (labelWidth < 25 && paired(leftRows, rightRows) >= 0.8 && paired(rightRows, leftRows) >= 0.8) return whole;

  return [
    { items: sorted.slice(0, from) },
    { items: sides[0], edge: Math.max(...leftRows.map((row) => row.right)) },
    { items: sides[1] },
    { items: sorted.slice(to) },
  ].filter((part) => part.items.length > 0);
}

/** Whether `row` carries on the sentence of the row above it. */
function continues(row: Row, above: Row, line: { bullet: boolean; textLeft: number; spacing: number | null }, edge: number, isList: boolean) {
  if (row.bullet || above.gap || row.gap) return false;
  if (row.font !== above.font || Math.abs(row.size - above.size) > 0.1 * above.size) return false;
  const spacing = above.y - row.y;
  if (spacing > 2 * row.size || (line.spacing !== null && spacing > 1.2 * line.spacing)) return false;

  const letter = (row.right - row.textLeft) / row.text.length;
  const wordWidth = letter * (row.text.split(" ")[0].length + 1);
  const overflow = above.right + wordWidth - edge;
  const startsLower = /^[\p{Ll}(&]/u.test(row.text);
  if (line.bullet) {
    // The next rows of a bullet sit under its words, not under its mark.
    const hangs = line.textLeft - above.size * 0.3 <= row.left && row.left <= line.textLeft + 0.5 * row.size;
    return hangs || overflow > -row.size;
  }
  if (Math.abs(row.left - above.left) >= 0.5 * row.size) return false;
  if (startsLower) return overflow > -row.size;
  // A capital can start a new item. Without a mark to tell, look for a finished sentence.
  if (row.indented && /[.;]$/.test(above.text)) return false;
  // A side column is mostly short items, where a row can fill the column by chance.
  if (isList && !/[,&/(-]$/.test(above.text) && !(above.text.includes(",") && !row.text.includes(" "))) return false;
  return overflow > 0;
}

/** Lines from the text of a PDF, one list of pieces per page. */
export function linesFromPdf(pages: PdfItem[][]): RawLine[] {
  const lines: RawLine[] = [];
  const margin = pages
    .flat()
    .filter((item) => item.text.trim())
    .reduce((most, item) => Math.max(most, item.x + item.width), 0);

  for (const page of pages) {
    const items = page.filter((item) => item.text.trim());
    if (items.length === 0) continue;

    for (const part of splitColumns(items)) {
      const rows = markIndented(rowsOf(part.items)).filter(
        (row, index, all) => !((index === 0 || index === all.length - 1) && PAGE_NUMBER.test(row.text))
      );
      const edge = part.edge ?? margin;
      let above: Row | null = null;
      let current = { bullet: false, textLeft: 0, spacing: null as number | null };

      for (const row of rows) {
        const last = lines.at(-1);
        // A sentence can run over to the next column or page.
        const carriesOver =
          !above && last && !row.bullet && /^\p{Ll}/u.test(row.text) && !/[.!?:]$/.test(last.text);
        if (last && (carriesOver || (above && continues(row, above, current, edge, part.edge !== undefined)))) {
          last.text = join(last.text, row.text);
          if (above) current.spacing = above.y - row.y;
        } else {
          lines.push({ text: row.text, bullet: row.bullet || row.indented, size: row.size });
          current = { bullet: row.bullet, textLeft: row.textLeft, spacing: null };
        }
        above = row;
      }
    }
  }
  return finishLines(lines);
}

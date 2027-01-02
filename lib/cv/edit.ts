import { join } from "./lines";
import type { PrivateItem } from "./private";
import type { CvLine } from "./types";

/** What the user is working on. Edits return a new draft. */
export type Draft = { lines: CvLine[]; privateItems: PrivateItem[] };

const nextId = (names: string[], letter: string) =>
  `${letter}${Math.max(0, ...names.map((name) => Number(name.slice(1)) || 0)) + 1}`;

export function changeLine(draft: Draft, id: string, change: Partial<Omit<CvLine, "id">>): Draft {
  return { ...draft, lines: draft.lines.map((line) => (line.id === id ? { ...line, ...change } : line)) };
}

export function deleteLine(draft: Draft, id: string): Draft {
  return {
    lines: draft.lines.filter((line) => line.id !== id),
    privateItems: draft.privateItems.filter((item) => item.lineId !== id),
  };
}

/** Adds a line to the end of the one above it. Its private details move with it. */
export function joinWithAbove(draft: Draft, id: string): Draft {
  const index = draft.lines.findIndex((line) => line.id === id);
  if (index < 1) return draft;
  const above = draft.lines[index - 1];
  const lines = draft.lines.filter((line) => line.id !== id);
  lines[index - 1] = { ...above, text: join(above.text, draft.lines[index].text) };
  return {
    lines,
    privateItems: draft.privateItems.map((item) => (item.lineId === id ? { ...item, lineId: above.id } : item)),
  };
}

/** Splits a line in two. Both halves keep its label and its private details. */
export function splitLine(draft: Draft, id: string, at: number): Draft {
  const index = draft.lines.findIndex((line) => line.id === id);
  const line = draft.lines[index];
  const first = line?.text.slice(0, at).trim();
  const second = line?.text.slice(at).trim();
  if (!first || !second) return draft;

  const newId = nextId(draft.lines.map((other) => other.id), "L");
  const lines = [...draft.lines];
  lines.splice(index, 1, { ...line, text: first }, { ...line, id: newId, text: second });
  let privateItems = draft.privateItems;
  for (const item of draft.privateItems.filter((other) => other.lineId === id)) {
    privateItems = [
      ...privateItems,
      { ...item, id: nextId(privateItems.map((other) => other.id), "P"), lineId: newId },
    ];
  }
  return { lines, privateItems };
}

/** Hides text the finder missed, everywhere it appears. */
export function addPrivate(draft: Draft, text: string): Draft {
  const id = nextId(draft.privateItems.map((item) => item.id), "P");
  return {
    ...draft,
    privateItems: [...draft.privateItems, { id, kind: "removed", text, lineId: null, allowed: false }],
  };
}

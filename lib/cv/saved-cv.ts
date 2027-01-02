import { LABELS, type CvLine } from "./types";
import { PRIVATE_KINDS, type PrivateItem } from "./private";

/** The CV as it is kept in this browser. */
export type SavedCv = { version: 1; lines: CvLine[]; privateItems: PrivateItem[] };

const KEY = "jata.cv";

function isSavedCv(value: unknown): value is SavedCv {
  const cv = value as SavedCv | null;
  return (
    cv?.version === 1 &&
    Array.isArray(cv.lines) &&
    cv.lines.every(
      (line) =>
        typeof line?.id === "string" &&
        typeof line.text === "string" &&
        typeof line.bullet === "boolean" &&
        (line.label === null || LABELS.includes(line.label))
    ) &&
    Array.isArray(cv.privateItems) &&
    cv.privateItems.every(
      (item) =>
        typeof item?.id === "string" &&
        typeof item.text === "string" &&
        typeof item.allowed === "boolean" &&
        (item.lineId === null || typeof item.lineId === "string") &&
        PRIVATE_KINDS.includes(item.kind)
    )
  );
}

/** The saved CV, or null if there is none or it can't be read. */
export function parseSavedCv(json: string | null): SavedCv | null {
  try {
    const value: unknown = JSON.parse(json ?? "null");
    return isSavedCv(value) ? value : null;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** For useSyncExternalStore. Also hears about changes made in another tab. */
export function subscribeToSavedCv(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The raw text, which stays the same value until something changes. */
export function readSavedCv(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Returns false if the browser won't store it. */
export function saveCv(cv: SavedCv): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(cv));
  } catch {
    return false;
  }
  changed();
  return true;
}

export function deleteSavedCv(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage is switched off, so nothing was saved.
  }
  changed();
}

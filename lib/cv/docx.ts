import { Unzip, UnzipInflate } from "fflate";
import { MAX_DOCX_TEXT_BYTES } from "../limits";
import { clean, finishLines, readMark } from "./lines";
import { ReadError } from "./read-error";
import type { RawLine } from "./types";

const PART = /^word\/(?:document|header\d*)\.xml$/;
/** Deflate can grow 1,000 times, so small bites keep one bite from filling memory. */
const BITE_BYTES = 4 * 1024;

/**
 * Unpacks the text parts of a DOCX. The size written in the file can be a lie,
 * so the bytes that really come out are counted, and unpacking stops at the
 * limit. Pictures and everything else are never unpacked.
 */
export function unpackDocx(file: Uint8Array, maxBytes = MAX_DOCX_TEXT_BYTES): Map<string, string> {
  const parts = new Map<string, Uint8Array[]>();
  const finished = new Set<string>();
  let total = 0;
  let tooBig = false;

  const unzip = new Unzip((entry) => {
    if (!PART.test(entry.name) || parts.has(entry.name)) return;
    const chunks: Uint8Array[] = [];
    parts.set(entry.name, chunks);
    entry.ondata = (error, chunk, final) => {
      if (error) throw error;
      total += chunk.length;
      if (total > maxBytes) {
        tooBig = true;
        throw new ReadError("too-big-inside");
      }
      chunks.push(chunk.slice());
      if (final) finished.add(entry.name);
    };
    entry.start();
  });
  unzip.register(UnzipInflate);

  try {
    for (let at = 0; at < file.length; at += BITE_BYTES) {
      unzip.push(file.subarray(at, at + BITE_BYTES), at + BITE_BYTES >= file.length);
    }
  } catch {
    throw new ReadError(tooBig ? "too-big-inside" : "broken");
  }
  if (!finished.has("word/document.xml")) throw new ReadError("broken");

  const decoder = new TextDecoder();
  return new Map(
    [...parts].map(([name, chunks]) => [
      name,
      chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode(),
    ])
  );
}

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function parseXml(xml: string): Document {
  // Word never writes a DOCTYPE. It can define text that expands without end.
  if (/<!DOCTYPE/i.test(xml)) throw new ReadError("broken");
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.getElementsByTagName("parsererror").length > 0) throw new ReadError("broken");
  return document;
}

const isWord = (node: Element | null, name: string): boolean =>
  node !== null && node.localName === name && node.namespaceURI === WORD;

function parentParagraph(node: Element): Element | null {
  let parent = node.parentElement;
  while (parent && !isWord(parent, "p")) parent = parent.parentElement;
  return parent;
}

/** Paragraphs in reading order. A short table row, such as "Agama | : Islam", is one line. */
function paragraphsOf(document: Document): RawLine[] {
  // Fallback repeats a text box for old versions of Word. The others are deleted text.
  for (const name of ["Fallback", "moveFrom", "del"]) {
    for (const node of [...document.getElementsByTagNameNS("*", name)]) node.remove();
  }

  const rowOf = new Map<Element, Element>();
  for (const row of [...document.getElementsByTagNameNS(WORD, "tr")]) {
    const cells = [...row.children].filter((child) => isWord(child, "tc"));
    const filled = cells.map((cell) =>
      [...cell.getElementsByTagNameNS(WORD, "p")].filter((paragraph) => paragraph.textContent?.trim())
    );
    if (cells.length > 1 && filled.every((paragraphs) => paragraphs.length <= 1)) {
      for (const [paragraph] of filled) if (paragraph) rowOf.set(paragraph, row);
    }
  }

  const texts = new Map<Element, { text: string; bullet: boolean }>();
  for (const node of document.getElementsByTagNameNS(WORD, "*")) {
    const paragraph = isWord(node, "p") ? node : parentParagraph(node);
    if (!paragraph) continue;
    const owner = rowOf.get(paragraph) ?? paragraph;
    let entry = texts.get(owner);
    if (!entry) texts.set(owner, (entry = { text: "", bullet: false }));

    if (node === paragraph) entry.text += owner === paragraph ? "" : " ";
    else if (node.localName === "t") entry.text += node.textContent ?? "";
    else if (node.localName === "noBreakHyphen") entry.text += "-";
    else if (node.localName === "tab" && isWord(node.parentElement, "r")) entry.text += " ";
    else if (node.localName === "br" || node.localName === "cr") entry.text += "\n";
    else if (node.localName === "numPr") entry.bullet = true;
    else if (node.localName === "pStyle" && /listbullet/i.test(node.getAttributeNS(WORD, "val") ?? "")) entry.bullet = true;
  }

  return [...texts.values()].flatMap(({ text, bullet }) =>
    text.split("\n").map((part, index) => {
      const marked = readMark(part);
      return { text: clean(marked.text), bullet: marked.bullet || (bullet && index === 0) };
    })
  );
}

export function readDocx(file: Uint8Array): RawLine[] {
  const parts = unpackDocx(file);
  // Contact details are often in the page header. Word keeps several copies of it.
  const header = new Map(
    [...parts.keys()]
      .filter((name) => name !== "word/document.xml")
      .sort()
      .flatMap((name) => paragraphsOf(parseXml(parts.get(name)!)))
      .map((line) => [line.text, line])
  );
  return finishLines([...header.values(), ...paragraphsOf(parseXml(parts.get("word/document.xml")!))]);
}

import { MAX_FILE_BYTES } from "../limits";
import { linesFromText } from "./lines";
import { ReadError } from "./read-error";
import type { RawLine } from "./types";

const startsWith = (bytes: Uint8Array, start: number[]) => start.every((byte, index) => bytes[index] === byte);

function decodeText(bytes: Uint8Array): string {
  if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder("utf-16le").decode(bytes);
  if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder("utf-16be").decode(bytes);
  if (bytes.includes(0)) throw new ReadError("wrong-type");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Reads a CV file in the browser. What the file holds decides how it is read,
 * because its name can be wrong. Throws only ReadError.
 */
export async function readCvFile(file: File): Promise<RawLine[]> {
  if (file.size > MAX_FILE_BYTES) throw new ReadError("too-big");
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length === 0) throw new ReadError("empty");
    let lines: RawLine[];
    // "%PDF-" can come after a few stray bytes.
    if (new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
      lines = await (await import("./pdf")).readPdf(bytes);
    } else if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
      lines = (await import("./docx")).readDocx(bytes);
    } else if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
      throw new ReadError("old-word");
    } else if (/\.(?:txt|text|md)$/i.test(file.name)) {
      lines = linesFromText(decodeText(bytes));
    } else {
      throw new ReadError(/\.(?:pdf|docx)$/i.test(file.name) ? "broken" : "wrong-type");
    }
    if (lines.length === 0) throw new ReadError("empty");
    return lines;
  } catch (error) {
    throw error instanceof ReadError ? error : new ReadError("broken");
  }
}

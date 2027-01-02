import { MAX_PDF_ITEMS, MAX_PDF_PAGES, READ_TIMEOUT_MS } from "../limits";
import { linesFromPdf, type PdfItem } from "./pdf-lines";
import { ReadError } from "./read-error";
import type { RawLine } from "./types";

/**
 * Reads a PDF in a browser worker. The worker has no network access (see
 * next.config.ts) and is stopped after a time limit, so a harmful file can't
 * send anything or freeze the page.
 */
export async function readPdf(file: Uint8Array): Promise<RawLine[]> {
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stopped = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ReadError("slow")), READ_TIMEOUT_MS);
  });

  try {
    const pdfjs = await Promise.race([import("pdfjs-dist/legacy/build/pdf.mjs"), stopped]).catch((error) => {
      throw error instanceof ReadError ? error : new ReadError("failed");
    });
    worker = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).href, {
      type: "module",
    });
    const crashed = new Promise<never>((_, reject) => {
      worker!.onerror = (event) => {
        event.preventDefault();
        reject(new ReadError("failed"));
      };
    });
    return await Promise.race([readPages(pdfjs, worker, file), crashed, stopped]);
  } finally {
    clearTimeout(timer);
    worker?.terminate();
  }
}

async function readPages(
  pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs"),
  port: Worker,
  file: Uint8Array
): Promise<RawLine[]> {
  try {
    const document = await pdfjs.getDocument({
      data: file,
      worker: pdfjs.PDFWorker.create({ port }),
      // Only the text is needed: no fonts, scripts or picture decoders.
      disableFontFace: true,
      useSystemFonts: false,
      useWasm: false,
      useWorkerFetch: false,
      enableXfa: false,
      // Warnings can quote the file.
      verbosity: pdfjs.VerbosityLevel.ERRORS,
    }).promise;
    if (document.numPages > MAX_PDF_PAGES) throw new ReadError("too-many-pages");

    const pages: PdfItem[][] = [];
    let count = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const reader = page.streamTextContent().getReader();
      const items: PdfItem[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        count += value.items.length;
        if (count > MAX_PDF_ITEMS) throw new ReadError("too-big-inside");
        for (const item of value.items) {
          if (!("str" in item) || !item.str) continue;
          const [, , c, d, x, y] = item.transform as number[];
          items.push({ text: item.str, x, y, width: item.width, size: Math.hypot(c, d) || 1, font: item.fontName });
        }
      }
      pages.push(items);
    }
    const lines = linesFromPdf(pages);
    if (lines.reduce((sum, line) => sum + line.text.length, 0) < 20) throw new ReadError("scanned");
    return lines;
  } catch (error) {
    if (error instanceof ReadError) throw error;
    throw new ReadError(error instanceof Error && error.name === "PasswordException" ? "locked" : "broken");
  }
}

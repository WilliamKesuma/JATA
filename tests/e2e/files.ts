import { deflateSync, strToU8, zipSync } from "fflate";
import type { Browser } from "@playwright/test";
import { nameLine, type MadeUpCv, type MadeUpLine } from "../made-up-cvs";

/** Builds CV files while the tests run, so none are kept in the project. */
export type TestFile = { name: string; mimeType: string; buffer: Buffer };

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
export const file = (name: string, content: Uint8Array | string): TestFile => ({
  name,
  mimeType: "application/octet-stream",
  buffer: Buffer.from(content),
});

// ---- PDF ----

function html(lines: MadeUpLine[]): string {
  let result = "";
  for (const line of lines) {
    if (line.label === "name") result += `<h1>${escape(line.text)}</h1>`;
    else if (line.label === "heading") result += `<h2>${escape(line.text)}</h2>`;
    else if (line.bullet) result += `<ul><li>${escape(line.text)}</li></ul>`;
    else if (line.right) result += `<p class="row"><b>${escape(line.text)}</b><span>${escape(line.right)}</span></p>`;
    else result += `<p>${escape(line.text)}</p>`;
  }
  return result;
}

const STYLE = `<style>
  body { font: 10.5pt/1.4 Georgia, serif; margin: 0 } h1 { font-size: 22pt; margin: 0 }
  h2 { font-size: 13pt; margin: 12pt 0 3pt; border-bottom: 1px solid } p { margin: 0 }
  ul { margin: 0; padding-left: 14pt } .row { display: flex; justify-content: space-between }
  .two { display: grid; grid-template-columns: 30% 1fr; gap: 24pt }
</style>`;

export async function printPdf(browser: Browser, body: string): Promise<Buffer> {
  const page = await browser.newPage();
  await page.setContent(STYLE + body);
  const pdf = await page.pdf({ format: "A4", margin: { top: "15mm", bottom: "15mm", left: "16mm", right: "16mm" } });
  await page.close();
  return pdf;
}

export const pdfOneColumn = (browser: Browser, cv: MadeUpCv) =>
  printPdf(browser, html([nameLine(cv), ...cv.top, ...cv.main, ...cv.side]));

export const pdfTwoColumns = (browser: Browser, cv: MadeUpCv) =>
  printPdf(
    browser,
    `${html([nameLine(cv), ...cv.top])}<div class="two"><div>${html(cv.side)}</div><div>${html(cv.main)}</div></div>`
  );

/** A bare PDF around one page's content, for files no normal program would write. */
export function rawPdf(content: Uint8Array, options: { encrypt?: boolean; flate?: boolean } = {}): Buffer {
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [];
  const size = () => parts.reduce((sum, part) => sum + part.length, 0);
  const object = (body: (string | Uint8Array)[]) => {
    offsets.push(size());
    parts.push(Buffer.from(`${offsets.length} 0 obj\n`), ...body.map((part) => Buffer.from(part)), Buffer.from("\nendobj\n"));
  };
  object(["<< /Type /Catalog /Pages 2 0 R >>"]);
  object(["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"]);
  object(["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>"]);
  object([`<< /Length ${content.length}${options.flate ? " /Filter /FlateDecode" : ""} >>\nstream\n`, content, "\nendstream"]);
  object(["<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]);
  const key = "00".repeat(32);
  if (options.encrypt) object([`<< /Filter /Standard /V 1 /R 2 /O <${key}> /U <${key}> /P -4 >>`]);
  const start = size();
  const rows = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  const encrypt = options.encrypt ? `/Encrypt 6 0 R /ID [<${key}> <${key}>]` : "";
  parts.push(
    Buffer.from(
      `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R ${encrypt} >>\nstartxref\n${start}\n%%EOF`
    )
  );
  return Buffer.concat(parts);
}

/** A small PDF whose page unpacks to about 200 MB of text commands. */
export function pdfBomb(): Buffer {
  const command = "BT /F 10 Tf 10 10 Td (Made-up words) Tj ET\n";
  return rawPdf(zlib(strToU8(command.repeat(Math.floor((200 * 1024 * 1024) / command.length)))), { flate: true });
}

function zlib(data: Uint8Array): Uint8Array {
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const end = Buffer.alloc(4);
  end.writeUInt32BE(((b << 16) | a) >>> 0);
  return Buffer.concat([Buffer.from([0x78, 0x9c]), deflateSync(data, { level: 1 }), end]);
}

// ---- DOCX ----

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const run = (text: string) => `<w:r><w:t xml:space="preserve">${escape(text)}</w:t></w:r>`;

function paragraph(line: MadeUpLine): string {
  const list = line.bullet ? '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' : "";
  // Word often breaks one sentence into several runs.
  const middle = Math.floor(line.text.length / 2);
  const right = line.right ? `<w:r><w:tab/></w:r>${run(line.right)}` : "";
  return `<w:p>${list}${run(line.text.slice(0, middle))}${run(line.text.slice(middle))}${right}</w:p>`;
}
const cell = (lines: MadeUpLine[]) => `<w:tc>${lines.map(paragraph).join("")}</w:tc>`;

export function docx(body: string, header = ""): Uint8Array {
  return zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "word/document.xml": strToU8(`<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`),
    ...(header && { "word/header1.xml": strToU8(`<w:hdr ${W}>${header}</w:hdr>`) }),
  });
}

export const docxOneColumn = (cv: MadeUpCv) =>
  docx([...cv.main, ...cv.side].map(paragraph).join(""), [nameLine(cv), ...cv.top].map(paragraph).join(""));

/** Two-column templates in Word are usually a table. */
export const docxTwoColumns = (cv: MadeUpCv) =>
  docx(
    `${[nameLine(cv), ...cv.top].map(paragraph).join("")}<w:tbl><w:tr>${cell(cv.side)}${cell(cv.main)}</w:tr></w:tbl>`
  );

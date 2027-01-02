import { MAX_FILE_BYTES, MAX_PDF_PAGES } from "../limits";

const MESSAGES = {
  "too-big": `This file is over ${MAX_FILE_BYTES / 1024 / 1024} MB. Save a smaller copy, or paste the text instead.`,
  "too-big-inside": "This holds far more than a CV should, so JATA stopped reading it. Paste only the text of your CV.",
  "too-many-pages": `This PDF has more than ${MAX_PDF_PAGES} pages. Save only the CV pages, or paste the text instead.`,
  "wrong-type": "JATA can read PDF, DOCX and TXT files. Choose one of those, or paste the text instead.",
  "old-word": "JATA can't open this Word file. It may be locked or in the old .doc format. Save it as a DOCX without a password.",
  locked: "This PDF needs a password. Save a copy without one, or paste the text instead.",
  scanned: "This PDF has no text, so it's probably a scan. Choose a DOCX, or paste the text instead.",
  empty: "This file has no text in it. Choose another file, or paste the text instead.",
  broken: "This file is damaged, so JATA can't read it. Save it again, or paste the text instead.",
  slow: "This file took too long to read, so JATA stopped. Save it again, or paste the text instead.",
  failed: "JATA couldn't start its PDF reader. Check your connection, or paste the text instead.",
} as const;

/** A file that can't be read, with a message for the user. Holds nothing from the file. */
export class ReadError extends Error {
  constructor(readonly reason: keyof typeof MESSAGES) {
    super(MESSAGES[reason]);
    this.name = "ReadError";
  }
}

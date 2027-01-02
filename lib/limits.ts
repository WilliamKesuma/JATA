/**
 * Size limits, shared by the server (which enforces them) and the browser
 * (which can warn early). The CV limits come from measured labelling requests,
 * where the number of lines costs the most. Picking may need less: see
 * docs/plan.md.
 */
export const MAX_CV_CHARS = 10_000;
export const MAX_CV_LINES = 100;
export const MAX_CV_LINE_CHARS = 600;
export const MAX_JOB_CHARS = 6_000;

/**
 * The raw request, in bytes. Room for the largest valid CV and job in a script
 * that takes 3 bytes a character, plus the JSON around them.
 */
export const MAX_BODY_BYTES = 64 * 1024;

/** The AI sees only this much of a line: enough to tell what the line is. */
export const LINE_START_CHARS = 60;

/** Limits on a CV file. It is read in the browser, so only the browser checks. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;
/** Plain text longer than this is not a CV, so JATA does not try to read it. */
export const MAX_TEXT_CHARS = 200_000;
export const MAX_PDF_ITEMS = 20_000;
/** Text unpacked from a DOCX, counted while unpacking. */
export const MAX_DOCX_TEXT_BYTES = 4 * 1024 * 1024;
export const READ_TIMEOUT_MS = 15_000;

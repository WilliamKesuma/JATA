/**
 * Size limits, shared by the server (which enforces them) and the browser
 * (which can warn early). A full-size CV may not fit in one Groq request, so
 * these are measured again before they are final: see docs/plan.md.
 */
export const MAX_CV_CHARS = 12_000;
export const MAX_CV_LINES = 300;
export const MAX_CV_LINE_CHARS = 600;
export const MAX_JOB_CHARS = 6_000;

/**
 * The raw request, in bytes. Room for the largest valid CV and job in a script
 * that takes 3 bytes a character, plus the JSON around them.
 */
export const MAX_BODY_BYTES = 64 * 1024;

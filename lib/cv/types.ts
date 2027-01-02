/** What a line of a CV can be. The AI may only choose from these. */
export const AI_LABELS = [
  "headline",
  "summary",
  "heading",
  "job",
  "job_point",
  "activity",
  "activity_point",
  "education",
  "skill",
  "certificate",
  "contact",
  "other",
] as const;

/** JATA finds the name itself, so the AI is never asked about it. */
export const LABELS = ["name", ...AI_LABELS] as const;

export type AiLabel = (typeof AI_LABELS)[number];
export type Label = (typeof LABELS)[number];

/** One line as it was read, after wrapped lines are joined. */
export type RawLine = { text: string; bullet: boolean; size?: number };

/** A line of the CV. `label` is null while nobody knows what it is. */
export type CvLine = { id: string; text: string; bullet: boolean; label: Label | null };

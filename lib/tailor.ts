export const MAX_JOB_DESCRIPTION_CHARS = 8000;
export const MAX_EMAIL_WORDS = 150;

export type TailorResult = {
  summary: string;
  /** Bullet ids, best match first. */
  selectedBulletIds: string[];
  coverEmail: string;
};

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Checks a tailoring reply and drops any bullet id the AI made up. */
export function toTailorResult(
  value: unknown,
  knownIds: Iterable<string>
): TailorResult | null {
  if (!value || typeof value !== "object") return null;

  const { summary, coverEmail, selectedBulletIds } = value as Record<string, unknown>;
  if (
    typeof summary !== "string" ||
    !summary.trim() ||
    typeof coverEmail !== "string" ||
    !coverEmail.trim() ||
    !Array.isArray(selectedBulletIds)
  ) {
    return null;
  }

  const known = new Set(knownIds);
  const ids = selectedBulletIds.filter(
    (id): id is string => typeof id === "string" && known.has(id)
  );

  return {
    summary: summary.trim(),
    coverEmail: coverEmail.trim(),
    selectedBulletIds: [...new Set(ids)],
  };
}

/** Takes the first reply whose email fits the word limit, else the shorter of two. */
export async function pickBestResult(
  results: AsyncIterable<TailorResult>
): Promise<TailorResult | null> {
  let shortest: TailorResult | null = null;
  let tries = 0;
  for await (const result of results) {
    if (countWords(result.coverEmail) <= MAX_EMAIL_WORDS) return result;
    if (!shortest || countWords(result.coverEmail) < countWords(shortest.coverEmail)) {
      shortest = result;
    }
    if (++tries === 2) break;
  }
  return shortest;
}

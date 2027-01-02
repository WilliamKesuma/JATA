import "server-only";

/**
 * Whether JATA accepts AI requests. Closed unless JATA_OPEN is exactly "true",
 * so a missing, empty or misspelled setting keeps it closed.
 */
export function isOpen(): boolean {
  return process.env.JATA_OPEN === "true";
}

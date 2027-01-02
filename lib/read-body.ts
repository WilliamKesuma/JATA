import "server-only";

export type BodyResult =
  | { ok: true; value: unknown }
  | { ok: false; reason: "too-big" | "not-json" };

/**
 * Reads a request as JSON without ever holding more than `maxBytes`. The size
 * the sender declares is checked first, but it can be missing or untrue, so
 * the bytes are counted as they arrive and reading stops at the limit.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult> {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return { ok: false, reason: "too-big" };
  }
  if (!request.body) return { ok: false, reason: "not-json" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        // Not awaited: a sender that never finishes must not hold us here.
        reader.cancel().catch(() => {});
        return { ok: false, reason: "too-big" };
      }
      chunks.push(value);
    }
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    // The error can quote the text it failed on, so it is dropped, not logged.
    return { ok: false, reason: "not-json" };
  }
}

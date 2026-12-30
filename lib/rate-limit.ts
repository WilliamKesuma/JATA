import { isIP } from "node:net";

export const IP_LIMIT_PER_HOUR = 10;
export const USER_LIMIT_PER_DAY = 25;
export const GLOBAL_LIMIT_PER_DAY = 150;
export const MIN_INTERVAL_MS = 10_000;

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;
const REDIS_TIMEOUT_MS = 1_500;

export type RateLimitAction = "parse" | "tailor";

export type RateLimitDecision =
  | { ok: true }
  | { ok: false; status: 429; message: string };

/** The two operations the limiter needs. Redis and memory both provide them. */
type CounterStore = {
  /** Claims a key for `ttlMs`. Returns false if someone already holds it. */
  claim(key: string, ttlMs: number): Promise<boolean>;
  /** Adds one to a counter that resets `ttlSeconds` after its first hit. */
  increment(key: string, ttlSeconds: number): Promise<number>;
};

function deny(message: string): RateLimitDecision {
  return { ok: false, status: 429, message };
}

function getClientIp(request: Request): string {
  const candidates = [
    request.headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim(),
    request.headers.get("x-real-ip")?.trim(),
    request.headers.get("x-forwarded-for")?.split(",").pop()?.trim(),
  ];

  return candidates.find((value) => value && isIP(value)) ?? "127.0.0.1";
}

async function redisPipeline(commands: (string | number)[][]): Promise<unknown[]> {
  const response = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Redis responded with ${response.status}`);
  }

  const replies = (await response.json()) as { result?: unknown; error?: string }[];
  return replies.map((reply) => {
    if (reply.error) {
      throw new Error(reply.error);
    }
    return reply.result;
  });
}

const redisStore: CounterStore = {
  async claim(key, ttlMs) {
    const [reply] = await redisPipeline([["SET", key, "1", "PX", ttlMs, "NX"]]);
    return reply === "OK";
  },
  async increment(key, ttlSeconds) {
    // Creating the key with its expiry first means a counter can never get
    // stuck without one.
    const [, count] = await redisPipeline([
      ["SET", key, 0, "EX", ttlSeconds, "NX"],
      ["INCR", key],
    ]);
    return Number(count);
  },
};

const memory = new Map<string, { value: number; expiresAt: number }>();

function readMemory(key: string) {
  const now = Date.now();
  if (memory.size > 5_000) {
    for (const [storedKey, entry] of memory) {
      if (entry.expiresAt <= now) memory.delete(storedKey);
    }
  }
  const entry = memory.get(key);
  return entry && entry.expiresAt > now ? entry : null;
}

const memoryStore: CounterStore = {
  async claim(key, ttlMs) {
    if (readMemory(key)) return false;
    memory.set(key, { value: 1, expiresAt: Date.now() + ttlMs });
    return true;
  },
  async increment(key, ttlSeconds) {
    const entry = readMemory(key) ?? {
      value: 0,
      expiresAt: Date.now() + ttlSeconds * 1000,
    };
    entry.value += 1;
    memory.set(key, entry);
    return entry.value;
  },
};

async function check(
  store: CounterStore,
  visitor: string,
  action: RateLimitAction,
  signedIn: boolean
): Promise<RateLimitDecision> {
  if (!(await store.claim(`jata:cooldown:${action}:${visitor}`, MIN_INTERVAL_MS))) {
    return deny("Please wait a few seconds before trying again.");
  }

  if (signedIn) {
    const used = await store.increment(`jata:day:${visitor}`, DAY_SECONDS);
    if (used > USER_LIMIT_PER_DAY) {
      return deny(`You've used all ${USER_LIMIT_PER_DAY} of today's AI requests. Try again tomorrow.`);
    }
  } else {
    const used = await store.increment(`jata:hour:${visitor}`, HOUR_SECONDS);
    if (used > IP_LIMIT_PER_HOUR) {
      return deny(`You've used all ${IP_LIMIT_PER_HOUR} AI requests for this hour. Try again later.`);
    }
  }

  // The daily cap covers everyone, so the Gemini bill has a ceiling.
  const total = await store.increment("jata:day:all", DAY_SECONDS);
  if (total > GLOBAL_LIMIT_PER_DAY) {
    return deny("This demo has reached today's limit. Please try again tomorrow.");
  }

  return { ok: true };
}

/**
 * Counts one AI request and says whether it may go ahead.
 *
 * Redis is the shared counter across Vercel instances. If it is missing or
 * unreachable, the app keeps working on per-instance memory: weaker limits are
 * better than a site that is down.
 */
export async function enforceRateLimit(
  request: Request,
  action: RateLimitAction,
  userId?: string | null
): Promise<RateLimitDecision> {
  const visitor = userId ? `user:${userId}` : `ip:${getClientIp(request)}`;
  const signedIn = Boolean(userId);

  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      return await check(redisStore, visitor, action, signedIn);
    } catch (error) {
      console.error("Redis is unreachable, using in-memory rate limits:", error);
    }
  }

  return check(memoryStore, visitor, action, signedIn);
}

import "server-only";
import { isIP } from "node:net";

export const VISITOR_LIMIT_PER_HOUR = 6;
export const SITE_LIMIT_PER_DAY = 60;
export const MIN_INTERVAL_MS = 10_000;

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;
const REDIS_TIMEOUT_MS = 1_500;

export type RateLimitAction = "label" | "pick" | "suggest";

export type RateLimitDecision = { ok: true } | { ok: false; message: string };

/** The two operations the limiter needs. Redis and memory both provide them. */
type CounterStore = {
  /** Claims a key for `ttlMs`. Returns false if someone already holds it. */
  claim(key: string, ttlMs: number): Promise<boolean>;
  /** Adds one to a counter that resets `ttlSeconds` after its first hit. */
  increment(key: string, ttlSeconds: number): Promise<number>;
};

function deny(message: string): RateLimitDecision {
  return { ok: false, message };
}

function getClientIp(request: Request): string {
  const candidates = [
    request.headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim(),
    request.headers.get("x-real-ip")?.trim(),
    request.headers.get("x-forwarded-for")?.split(",").pop()?.trim(),
  ];

  return candidates.find((value) => value && isIP(value)) ?? "127.0.0.1";
}

/**
 * Names the visitor behind an address. A home or phone on IPv6 is given a
 * whole /64 network and can change address inside it at will, so the network
 * counts as one visitor. IPv4 written as IPv6 counts as the IPv4 address.
 */
export function visitorFromIp(ip: string): string {
  if (isIP(ip) !== 6) return ip;

  // URL rewrites any spelling of an address into the one standard form.
  const standard = new URL(`http://[${ip.split("%")[0]}]`).hostname.slice(1, -1);
  const [head, tail] = standard.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = [...start, ...Array(8 - start.length - end.length).fill("0"), ...end];

  if (groups.slice(0, 5).every((group) => group === "0") && groups[5] === "ffff") {
    return groups
      .slice(6)
      .flatMap((group) => [parseInt(group, 16) >> 8, parseInt(group, 16) & 255])
      .join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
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
      throw new Error("Redis refused a command");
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
  action: RateLimitAction
): Promise<RateLimitDecision> {
  if (!(await store.claim(`jata:cooldown:${action}:${visitor}`, MIN_INTERVAL_MS))) {
    return deny("Please wait a few seconds before trying again.");
  }

  const used = await store.increment(`jata:hour:${visitor}`, HOUR_SECONDS);
  if (used > VISITOR_LIMIT_PER_HOUR) {
    return deny(`You've used all ${VISITOR_LIMIT_PER_HOUR} AI requests for this hour. Try again later.`);
  }

  // The daily cap covers everyone, so JATA stays inside Groq's free plan.
  const total = await store.increment("jata:day:all", DAY_SECONDS);
  if (total > SITE_LIMIT_PER_DAY) {
    return deny("JATA has reached today's limit. Please try again tomorrow.");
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
  action: RateLimitAction
): Promise<RateLimitDecision> {
  const visitor = `ip:${visitorFromIp(getClientIp(request))}`;

  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      return await check(redisStore, visitor, action);
    } catch {
      // The error itself stays out of the log: it can hold the visitor's address.
      console.error("Redis is unreachable, using in-memory rate limits.");
    }
  }

  return check(memoryStore, visitor, action);
}

import { NextResponse } from "next/server.js";
import { getRedis } from "./redis.js";

const memFallback = new Map();

export function getClientIp(request) {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim().slice(0, 64);
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);
  return "unknown";
}

function checkMemLimit(key, limit, windowSeconds) {
  const now = Date.now();
  const entry = memFallback.get(key);
  if (!entry || entry.expiresAt <= now) {
    memFallback.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
    return { allowed: true, count: 1, retryAfter: 0 };
  }
  entry.count += 1;
  const retryAfter = Math.max(1, Math.ceil((entry.expiresAt - now) / 1000));
  return {
    allowed: entry.count <= limit,
    count: entry.count,
    retryAfter,
  };
}

/**
 * Checks and increments a sliding fixed-window rate limit counter.
 * Uses Upstash Redis when configured (works across Vercel serverless instances)
 * and falls back safely to an in-memory map.
 */
export async function checkRateLimit(key, { limit = 10, windowSeconds = 900 } = {}) {
  const redisKey = `mailcompass:rl:${key}`;
  try {
    const redis = getRedis();
    const count = await redis.incr(redisKey);
    if (count === 1) {
      await redis.expire(redisKey, windowSeconds);
    }
    if (count > limit) {
      const ttl = await redis.ttl(redisKey).catch(() => windowSeconds);
      return {
        allowed: false,
        count,
        retryAfter: ttl > 0 ? ttl : windowSeconds,
      };
    }
    return { allowed: true, count, retryAfter: 0 };
  } catch {
    return checkMemLimit(redisKey, limit, windowSeconds);
  }
}

export async function resetRateLimit(key) {
  const redisKey = `mailcompass:rl:${key}`;
  memFallback.delete(redisKey);
  try {
    const redis = getRedis();
    await redis.del(redisKey);
  } catch {
    // ignore
  }
}

export function rateLimitResponse(message, retryAfterSeconds) {
  return NextResponse.json(
    {
      detail: message || "Too many attempts. Please wait and try again.",
      code: "rate_limited",
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds || 60))),
      },
    }
  );
}

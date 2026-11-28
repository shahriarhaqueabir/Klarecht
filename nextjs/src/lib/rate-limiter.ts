/**
 * Simple in-memory rate limiter for API endpoints.
 * Uses a sliding window approach per IP address.
 */

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const store = new Map<string, RateLimitEntry>();

// Clean up expired entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt < now) {
      store.delete(key);
    }
  }
}, 5 * 60 * 1000);

export interface RateLimitConfig {
  /** Maximum requests per window */
  maxRequests: number;
  /** Window size in milliseconds */
  windowMs: number;
}

export const RATE_LIMITS: Record<string, RateLimitConfig> = {
  download: { maxRequests: 5, windowMs: 60 * 60 * 1000 }, // 5 downloads per hour
  translate: { maxRequests: 100, windowMs: 60 * 1000 }, // 100 translations per minute
  chat: { maxRequests: 30, windowMs: 60 * 1000 }, // 30 chat requests per minute
  embed: { maxRequests: 60, windowMs: 60 * 1000 }, // 60 embeddings per minute
  default: { maxRequests: 200, windowMs: 60 * 1000 }, // 200 requests per minute
};

export function checkRateLimit(
  ip: string,
  endpoint: string,
): { allowed: boolean; remaining: number; resetAt: number } {
  const config = RATE_LIMITS[endpoint] || RATE_LIMITS.default;
  const key = `${ip}:${endpoint}`;
  const now = Date.now();

  let entry = store.get(key);
  if (!entry || entry.resetAt < now) {
    entry = { count: 0, resetAt: now + config.windowMs };
    store.set(key, entry);
  }

  entry.count++;
  const allowed = entry.count <= config.maxRequests;
  const remaining = Math.max(0, config.maxRequests - entry.count);

  return { allowed, remaining, resetAt: entry.resetAt };
}

export function getRateLimitHeaders(
  remaining: number,
  resetAt: number,
): Record<string, string> {
  return {
    "X-RateLimit-Remaining": String(remaining),
    "X-RateLimit-Reset": String(Math.ceil(resetAt / 1000)),
  };
}
// Best-effort per-isolate token buckets for Edge routes (mirrors the Rust
// backend limits in backend_rust/src/ratelimit.rs). Serverless isolates are
// not shared across regions, so also enforce limits at the platform edge
// (Cloudflare WAF rate limiting / Vercel Firewall) for global protection.

type Bucket = { tokens: number; lastRefill: number };

const MAX_TRACKED_KEYS = 10_000;
const STALE_MS = 600_000;

function isValidIp(value: string): boolean {
  const v = value.trim();
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(v)) {
    return v.split(".").every((octet) => Number(octet) <= 255);
  }
  return v.includes(":") && /^[0-9a-fA-F:.\[\]]+$/.test(v);
}

function firstValidIp(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  for (const part of headerValue.split(",")) {
    const ip = part.trim();
    if (isValidIp(ip)) return ip;
  }
  return null;
}

export function clientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp && isValidIp(cfIp)) return cfIp;

  const vercelIp = firstValidIp(headers.get("x-vercel-forwarded-for"));
  if (vercelIp) return vercelIp;

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && isValidIp(realIp)) return realIp;

  // x-forwarded-for: rightmost valid entry is appended by trusted proxies.
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(isValidIp);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return "unknown";
}

export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local");
}

export function createTokenBucketLimiter(burst: number, refillPerMinute: number) {
  const buckets = new Map<string, Bucket>();
  const refillPerMs = refillPerMinute / 60_000;

  function prune(now: number) {
    if (buckets.size <= MAX_TRACKED_KEYS) return;
    for (const [key, bucket] of buckets) {
      if (now - bucket.lastRefill > STALE_MS) buckets.delete(key);
    }
    while (buckets.size > MAX_TRACKED_KEYS) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  return {
    consume(key: string): boolean {
      const now = Date.now();
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { tokens: burst, lastRefill: now };
        buckets.set(key, bucket);
      }
      bucket.tokens = Math.min(burst, bucket.tokens + (now - bucket.lastRefill) * refillPerMs);
      bucket.lastRefill = now;
      prune(now);
      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return true;
      }
      return false;
    },
  };
}

/** AI endpoints: 5/min per IP (mirrors Rust limit_ai per-IP bucket). */
export const aiIpLimiter = createTokenBucketLimiter(5, 5);
/** AI endpoints: 10/min global ceiling per isolate (mirrors Rust GLOBAL_AI_LIMITER). */
export const aiGlobalLimiter = createTokenBucketLimiter(10, 10);
/** Non-AI POST proxy endpoints: 20/min per IP. */
export const generalIpLimiter = createTokenBucketLimiter(20, 20);
/** City search / health GETs: 15/min per IP (mirrors Rust limit_search). */
export const searchIpLimiter = createTokenBucketLimiter(15, 15);
/** Turnstile verification POSTs: 10/min per IP. */
export const turnstileIpLimiter = createTokenBucketLimiter(10, 10);

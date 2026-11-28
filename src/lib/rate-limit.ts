import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { reportDegradedDependency } from "@/lib/operational-log";

type Bucket = { count: number; resetAt: number };
export interface RateLimitStore {
  consume(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; retryAfter: number }>;
}

export function memoryRateLimitStore(now = Date.now): RateLimitStore {
  const buckets = new Map<string, Bucket>();
  let nextSweep = 0;
  return {
    async consume(key, limit, windowMs) {
      const timestamp = now();
      if (timestamp >= nextSweep) {
        for (const [candidate, bucket] of buckets) if (bucket.resetAt <= timestamp) buckets.delete(candidate);
        nextSweep = timestamp + 60_000;
      }
      const existing = buckets.get(key);
      const bucket = existing && existing.resetAt > timestamp ? existing : { count: 0, resetAt: timestamp + windowMs };
      bucket.count = Math.min(bucket.count + 1, limit + 1);
      buckets.set(key, bucket);
      return { allowed: bucket.count <= limit, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000)) };
    },
  };
}

export const postgresRateLimitStore: RateLimitStore = {
  async consume(key, limit, windowMs) {
    // Requires the separately approved rate-limit table. One statement serializes each bucket across instances.
    const [bucket] = await db.$queryRaw<Array<{ hits: number; retryAfter: number }>>`
      INSERT INTO money_coder_rate_limit AS bucket (bucket_key, hits, expires_at)
      VALUES (${key}, 1, statement_timestamp() + (${windowMs}::double precision * INTERVAL '1 millisecond'))
      ON CONFLICT (bucket_key) DO UPDATE SET
        hits = CASE WHEN bucket.expires_at <= statement_timestamp() THEN 1 ELSE LEAST(bucket.hits + 1, ${limit + 1}::integer) END,
        expires_at = CASE WHEN bucket.expires_at <= statement_timestamp() THEN EXCLUDED.expires_at ELSE bucket.expires_at END
      RETURNING hits, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expires_at - statement_timestamp()))))::integer AS "retryAfter"
    `;
    if (!bucket) throw new Error("Rate limit bucket was not persisted");
    return { allowed: bucket.hits <= limit, retryAfter: bucket.retryAfter };
  },
};

const memoryStore = memoryRateLimitStore();
export function clientIp(request: Request, trustedHeader = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : process.env.RATE_LIMIT_TRUSTED_IP_HEADER) {
  const value = trustedHeader ? request.headers.get(trustedHeader)?.trim() : undefined;
  const version = value ? isIP(value) : 0;
  if (version === 6) return new URL(`http://[${value}]/`).hostname.slice(1, -1);
  return version === 4 ? value : undefined;
}

type RateLimitOptions = { limit: number; windowMs: number; identity?: string; identityLimit?: number };

export async function enforceRateLimit(request: Request, scope: string, options: RateLimitOptions, store?: RateLimitStore) {
  const backend = store ?? (process.env.RATE_LIMIT_BACKEND === "postgresql" ? postgresRateLimitStore : process.env.NODE_ENV !== "production" ? memoryStore : undefined);
  if (!backend) return unavailable(request);

  const quotas: [string, number][] = [[`ip:${clientIp(request) ?? "unknown"}`, options.limit]];
  if (options.identity) quotas.push([`account:${options.identity}`, options.identityLimit ?? options.limit]);
  try {
    for (const [identity, limit] of quotas) {
      const result = await backend.consume(sha256(`${scope}:${identity}`), limit, options.windowMs);
      if (!result.allowed) return NextResponse.json({ error: "محاولات كثيرة. حاول لاحقًا." }, {
        status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(result.retryAfter) },
      });
    }
    return null;
  } catch {
    return unavailable(request);
  }
}

function unavailable(request: Request) {
  reportDegradedDependency("rate_limit_unavailable", request);
  return NextResponse.json({ error: "الخدمة غير متاحة مؤقتًا. حاول لاحقًا." }, {
    status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" },
  });
}

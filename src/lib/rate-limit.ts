import { getRedis } from "@/lib/redis";

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

/** INCR + EXPIRE；Redis 不可用时回退进程内计数 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSec: number,
): Promise<{ ok: boolean; remaining: number }> {
  const r = getRedis();
  if (r) {
    try {
      const count = await r.incr(key);
      if (count === 1) await r.expire(key, windowSec);
      return { ok: count <= limit, remaining: Math.max(0, limit - count) };
    } catch {
      // 回退
    }
  }
  const now = Date.now();
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return { ok: true, remaining: limit - 1 };
  }
  bucket.count += 1;
  if (memoryBuckets.size > 5000) {
    for (const [k, v] of memoryBuckets) if (v.resetAt < now) memoryBuckets.delete(k);
  }
  return { ok: bucket.count <= limit, remaining: Math.max(0, limit - bucket.count) };
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

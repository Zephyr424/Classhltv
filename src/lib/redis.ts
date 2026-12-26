import { Redis } from "@upstash/redis";

let client: Redis | null | undefined;

/** Redis 完全可选：未配置或不可用时返回 null，主流程回退 Neon */
export function getRedis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    client = null;
    return null;
  }
  client = new Redis({ url, token });
  return client;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const r = getRedis();
    return r ? await r.get<T>(key) : null;
  } catch {
    return null;
  }
}

const KEY_INDEX = "ch:cache-keys";

export async function cacheSet(key: string, value: unknown, ttlSec = 3600): Promise<void> {
  try {
    const r = getRedis();
    if (r) {
      await r.set(key, value, { ex: ttlSec });
      await r.sadd(KEY_INDEX, key);
    }
  } catch {
    // 降级：不阻塞主流程
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  try {
    const r = getRedis();
    if (r && keys.length) {
      await r.del(...keys);
      await r.srem(KEY_INDEX, ...keys);
    }
  } catch {
    // 降级
  }
}

/** 按前缀主动失效（发布/撤回榜单时调用，不依赖 TTL） */
export async function cacheDelPrefix(prefix: string): Promise<void> {
  try {
    const r = getRedis();
    if (!r) return;
    const keys = await r.smembers<string[]>(KEY_INDEX);
    const targets = keys.filter((k) => typeof k === "string" && k.startsWith(prefix));
    if (targets.length) {
      await r.del(...targets);
      await r.srem(KEY_INDEX, ...targets);
    }
  } catch {
    // 降级
  }
}

/** AI 解析串行幂等锁；返回 false 表示已有任务在跑 */
export async function acquireLock(key: string, ttlSec = 55): Promise<boolean> {
  try {
    const r = getRedis();
    if (!r) return true; // 无 Redis 时由数据库原子抢占保证
    const res = await r.set(key, "1", { nx: true, ex: ttlSec });
    return res === "OK" || (res as unknown) === true;
  } catch {
    return true;
  }
}

export async function releaseLock(key: string): Promise<void> {
  await cacheDel(key);
}

export function leaderboardCacheKey(examId: string, board: string, subject = ""): string {
  // v2：领奖台新增 total/average/subjectCount 字段，换 key 避免命中旧结构缓存
  return `ch:board:v2:${examId}:${board}:${subject}`;
}

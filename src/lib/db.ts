import { neon } from "@neondatabase/serverless";

declare global {
  // eslint-disable-next-line no-var
  var __classhltvSql: ReturnType<typeof neon> | undefined;
}

/** Neon HTTP 驱动：无状态 Serverless 友好，不占用长连接池 */
export function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL 未配置，请先连接 Neon 数据库");
  if (!global.__classhltvSql) {
    global.__classhltvSql = neon(url);
  }
  return global.__classhltvSql;
}

export type QueryExecutor = {
  query: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
};

/** 便于在事务或批量写入中复用同一个执行器 */
export async function withDb<T>(fn: (db: QueryExecutor) => Promise<T>): Promise<T> {
  const conn = sql();
  return fn({
    query: async <R = Record<string, unknown>>(text: string, params: unknown[] = []) => {
      return (await conn(text, params)) as unknown as R[];
    },
  });
}

/** 便捷查询：返回行数组 */
export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await sql()(text, params)) as unknown as T[];
}

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AuthError) return fail(err.message, err.status);
    if (err instanceof ZodError) {
      return fail(`参数校验失败：${err.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("；")}`, 400);
    }
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string } | null)?.code;
    if (code === "42P01" || /relation .* does not exist/i.test(message)) {
      console.error("[api] schema missing:", message);
      return fail("数据库尚未初始化，请先在 Neon SQL Editor 执行 db/schema.sql，或重新登录触发自动建表", 500);
    }
    console.error("[api]", message);
    const status = /不存在|缺少|找不到/.test(message) ? 404 : 400;
    return fail(message, status);
  }
}

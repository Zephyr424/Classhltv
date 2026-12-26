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
    const status = /不存在|缺少|找不到/.test(message) ? 404 : 400;
    console.error("[api]", message);
    return fail(message, status);
  }
}

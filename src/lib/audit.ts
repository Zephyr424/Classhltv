import { query } from "@/lib/db";

export async function writeAudit(
  actor: { id?: string | null; name?: string | null },
  action: string,
  target?: string,
  result: "ok" | "fail" = "ok",
  note?: string,
): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (actor_id, actor_name, action, target, result, note)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [actor.id ?? null, actor.name ?? null, action, target ?? null, result, note ?? null],
    );
  } catch {
    // 审计失败不阻塞主流程，但应通过 Vercel 日志排查
    console.error("audit write failed", action, note);
  }
}

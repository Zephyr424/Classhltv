import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { query } from "@/lib/db";
import { settlePk, type AbsentRule } from "@/lib/pk";
import { invalidateExamCache } from "@/lib/rank-service";

export const runtime = "nodejs";

const Schema = z.object({
  examId: z.string().uuid(),
  type: z.enum(["total", "subject"]).default("total"),
  subject: z.string().max(60).nullable().optional(),
  absentRule: z.enum(["lose", "void"]).default("lose"),
});

/** 系统自动匹配：按名次相邻两两配对，赛后即时结算 */
export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const body = Schema.parse(await req.json());
    if (body.type === "subject" && !body.subject) return fail("单科 PK 需指定科目");

    const pub = await query<{ published: boolean }>("SELECT published FROM exams WHERE id = $1", [body.examId]);
    if (!pub.length || !pub[0].published) return fail("仅可对已发布批次自动匹配");

    const rows = await query<{
      student_id: string; total_score: string | number | null; subject_stats: Record<string, { score: number | null; absent: boolean }>;
    }>(
      `SELECT student_id, total_score, subject_stats FROM rank_snapshots
       WHERE exam_id = $1 ORDER BY total_rank ASC NULLS LAST`,
      [body.examId],
    );
    const list = rows.map((r) => ({
      id: r.student_id,
      score: body.type === "total"
        ? (r.total_score === null ? null : Number(r.total_score))
        : (r.subject_stats?.[body.subject!]?.score ?? null),
      absent: body.type === "total"
        ? r.total_score === null
        : (r.subject_stats?.[body.subject!]?.absent ?? true),
    })).filter((x) => x.score !== null);

    let created = 0;
    for (let i = 0; i + 1 < list.length; i += 2) {
      const a = list[i];
      const b = list[i + 1];
      const exists = await query(
        `SELECT 1 FROM pk_battles WHERE exam_id = $1 AND challenger_id = $2 AND opponent_id = $3
         AND type = $4 AND COALESCE(subject,'') = $5 LIMIT 1`,
        [body.examId, a.id, b.id, body.type, body.subject || ""],
      );
      if (exists.length) continue;
      const result = settlePk(a.score, b.score, a.absent, b.absent, body.absentRule as AbsentRule);
      await query(
        `INSERT INTO pk_battles (exam_id, challenger_id, opponent_id, type, subject,
          challenger_score, opponent_score, result, mode, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'post','settled',$9)`,
        [body.examId, a.id, b.id, body.type, body.subject || null, a.score, b.score, result, teacher.id],
      );
      created++;
    }
    await writeAudit(teacher, "auto_match_pk", body.examId, "ok", `created=${created}`);
    await invalidateExamCache(body.examId);
    return ok({ created });
  });
}

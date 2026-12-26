import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { query } from "@/lib/db";
import { invalidateExamCache } from "@/lib/rank-service";

export const runtime = "nodejs";

const Schema = z.object({
  examId: z.string().uuid(),
  target: z.enum(["exam", "board"]).default("exam"),
  boardType: z.enum(["total", "subject", "pk"]).optional(),
  subject: z.string().max(60).nullable().optional(),
  publish: z.boolean(),
});

export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const body = Schema.parse(await req.json());
    const exam = await query<{ name: string }>("SELECT name FROM exams WHERE id = $1", [body.examId]);
    if (!exam.length) return fail("批次不存在", 404);

    if (body.target === "exam") {
      await query(
        "UPDATE exams SET published = $2, published_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1",
        [body.examId, body.publish],
      );
      await query("UPDATE leaderboards SET published = $2, published_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE exam_id = $1", [
        body.examId,
        body.publish,
      ]);
      await writeAudit(teacher, body.publish ? "publish_exam" : "unpublish_exam", exam[0].name);
    } else {
      if (!body.boardType) return fail("缺少榜单类型");
      const res = await query(
        `UPDATE leaderboards SET published = $2, published_at = CASE WHEN $2 THEN now() ELSE NULL END
         WHERE exam_id = $1 AND board_type = $3 AND COALESCE(subject,'') = $4 RETURNING id`,
        [body.examId, body.publish, body.boardType, body.subject || ""],
      );
      if (!res.length) return fail("榜单不存在，请先确认成绩入库", 404);
      await writeAudit(teacher, body.publish ? "publish_board" : "unpublish_board", `${exam[0].name}/${body.boardType}/${body.subject || ""}`);
    }
    await invalidateExamCache(body.examId);
    return ok({ updated: true });
  });
}

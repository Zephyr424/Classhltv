import { z } from "zod";
import { handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { query } from "@/lib/db";

export const runtime = "nodejs";

const Schema = z.object({
  name: z.string().min(1).max(120),
  examDate: z.string().max(30).nullable().optional(),
});

/** 创建空批次：用于提前发起赛前约定（pre）PK */
export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const { name, examDate } = Schema.parse(await req.json());
    const rows = await query<{ id: string }>(
      "INSERT INTO exams (name, exam_date, created_by) VALUES ($1, $2, $3) RETURNING id",
      [name.trim(), examDate || null, teacher.id],
    );
    await writeAudit(teacher, "create_exam", name.trim());
    return ok({ id: rows[0].id });
  });
}

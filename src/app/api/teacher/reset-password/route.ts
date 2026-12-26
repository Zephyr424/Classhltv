import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { hashPassword, randomPassword, requireTeacher } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { query } from "@/lib/db";

export const runtime = "nodejs";

const Schema = z.object({
  studentId: z.string().uuid(),
  newPassword: z.string().min(8).max(128).optional(),
});

export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const { studentId, newPassword } = Schema.parse(await req.json());
    const rows = await query<{ username: string; name: string; role: string }>(
      "SELECT username, name, role FROM users WHERE id = $1",
      [studentId],
    );
    if (!rows.length || rows[0].role !== "student") return fail("学生不存在", 404);
    const password = newPassword || randomPassword(10);
    await query(
      "UPDATE users SET password_hash = $2, must_change_password = true WHERE id = $1",
      [studentId, await hashPassword(password)],
    );
    await writeAudit(teacher, "reset_password", rows[0].username);
    return ok({ username: rows[0].username, name: rows[0].name, password });
  });
}

import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { query } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

const Schema = z.object({
  oldPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8, "新密码至少 8 位").max(128),
});

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const { oldPassword, newPassword } = Schema.parse(await req.json());
    const rows = await query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [user.id],
    );
    if (!rows.length || !(await verifyPassword(oldPassword, rows[0].password_hash))) {
      return fail("原密码错误", 400);
    }
    await query(
      "UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1",
      [user.id, await hashPassword(newPassword)],
    );
    await writeAudit(user, "change_password", user.username);
    return ok({ changed: true });
  });
}

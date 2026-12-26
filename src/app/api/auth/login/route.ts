import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { createSession, ensureSeedTeacher, verifyPassword } from "@/lib/auth";
import { query } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const LoginSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  username: z.string().trim().min(1).max(64).optional(),
  password: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  return handle(async () => {
    const rl = await rateLimit(`ch:login:${clientIp(req)}`, 10, 300);
    if (!rl.ok) return fail("登录尝试过于频繁，请 5 分钟后再试", 429);

    const body = LoginSchema.parse(await req.json());
    const name = body.name || body.username || "";
    if (!name) return fail("请输入名字", 400);
    const password = body.password;

    await ensureSeedTeacher();
    // 支持用姓名 / 昵称 / 学号（老师为账号名）登录
    const rows = await query<{
      id: string;
      password_hash: string;
      status: string;
      role: string;
      must_change_password: boolean;
    }>(
      `SELECT id, password_hash, status, role, must_change_password
       FROM users WHERE (name = $1 OR nickname = $1 OR username = $1) AND status = 'active' LIMIT 20`,
      [name],
    );
    if (!rows.length) return fail("名字或密码错误", 401);

    const matched = [];
    for (const u of rows) {
      if (await verifyPassword(password, u.password_hash)) matched.push(u);
    }
    if (!matched.length) return fail("名字或密码错误", 401);
    if (matched.length > 1) return fail("班级里存在同名同学，请改用学号登录", 409);

    await createSession(matched[0].id);
    return ok({
      role: matched[0].role,
      mustChangePassword: matched[0].must_change_password,
    });
  });
}

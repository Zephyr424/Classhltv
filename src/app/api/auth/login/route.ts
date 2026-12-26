import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { createSession, ensureSeedTeacher, verifyPassword } from "@/lib/auth";
import { query } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const LoginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  return handle(async () => {
    const rl = await rateLimit(`ch:login:${clientIp(req)}`, 10, 300);
    if (!rl.ok) return fail("登录尝试过于频繁，请 5 分钟后再试", 429);

    const { username, password } = LoginSchema.parse(await req.json());
    await ensureSeedTeacher();
    const rows = await query<{
      id: string;
      password_hash: string;
      status: string;
      role: string;
      must_change_password: boolean;
    }>("SELECT id, password_hash, status, role, must_change_password FROM users WHERE username = $1", [username]);

    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return fail("用户名或密码错误", 401);
    }
    if (user.status !== "active") return fail("账号已停用，请联系老师", 403);

    await createSession(user.id);
    return ok({
      role: user.role,
      mustChangePassword: user.must_change_password,
    });
  });
}

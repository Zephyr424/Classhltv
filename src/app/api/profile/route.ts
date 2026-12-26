import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { checkSensitiveWords, requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

const Schema = z.object({
  nickname: z.string().max(20).optional(),
  signature: z.string().max(80).optional(),
  avatar_url: z.string().max(500).nullable().optional(),
});

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const patch = Schema.parse(await req.json());
    for (const text of [patch.nickname, patch.signature]) {
      if (text) {
        const hit = checkSensitiveWords(text);
        if (hit) return fail(`昵称或签名包含敏感词「${hit}」，请修改`, 400);
      }
    }
    if (patch.avatar_url && !patch.avatar_url.startsWith("https://")) {
      return fail("头像地址必须是 https:// 链接", 400);
    }
    const sets: string[] = [];
    const vals: unknown[] = [user.id];
    for (const k of ["nickname", "signature", "avatar_url"] as const) {
      if (patch[k] !== undefined) {
        vals.push(patch[k]);
        sets.push(`${k} = $${vals.length}`);
      }
    }
    if (!sets.length) return ok({ updated: true });
    await query(`UPDATE users SET ${sets.join(", ")} WHERE id = $1`, vals);
    await writeAudit(user, "update_profile", user.username);
    return ok({ updated: true });
  });
}

import { z } from "zod";
import { handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

const Bool = z.boolean();
const Schema = z.object({
  allow_profile: Bool.optional(),
  show_total_tier: Bool.optional(),
  show_total_rank: Bool.optional(),
  show_total_score: Bool.optional(),
  show_subject_scores: Bool.optional(),
  show_subject_tiers: Bool.optional(),
  show_pk_summary: Bool.optional(),
  show_pk_detail: Bool.optional(),
  show_history: Bool.optional(),
  show_honors: Bool.optional(),
  show_comparison: Bool.optional(),
});

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const patch = Schema.parse(await req.json());
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    if (!keys.length) return ok({ updated: true });
    const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
    await query(
      `INSERT INTO privacy_settings (user_id, ${keys.join(", ")})
       VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")})
       ON CONFLICT (user_id) DO UPDATE SET ${sets}, updated_at = now()`,
      [user.id, ...keys.map((k) => patch[k])],
    );
    await writeAudit(user, "update_privacy", user.username);
    return ok({ updated: true });
  });
}

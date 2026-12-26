import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { query } from "@/lib/db";
import { computePkStats, settlePk, type AbsentRule, type PkMode, type PkResult } from "@/lib/pk";
import { TIER_RANK, type Tier } from "@/lib/ranks";
import { invalidateExamCache } from "@/lib/rank-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const examId = new URL(req.url).searchParams.get("examId") || "";
    if (!examId) return ok({ battles: [], myStats: null });
    const pub = await query<{ name: string }>(
      `SELECT e.name FROM exams e JOIN leaderboards l ON l.exam_id = e.id
       WHERE e.id = $1 AND e.published = true AND l.board_type = 'pk' AND l.published = true`,
      [examId],
    );
    if (!pub.length) return ok({ battles: [], myStats: null, examName: "" });

    const rows = await query<{
      id: string; challenger_id: string; opponent_id: string;
      challenger_name: string; opponent_name: string;
      challenger_nickname: string; opponent_nickname: string;
      challenger_tier: Tier | null; opponent_tier: Tier | null;
      type: string; subject: string | null;
      challenger_score: string | number | null; opponent_score: string | number | null;
      result: PkResult | null; status: string; mode: string; created_at: string;
    }>(
      `SELECT p.*, uc.name AS challenger_name, uo.name AS opponent_name,
              uc.nickname AS challenger_nickname, uo.nickname AS opponent_nickname,
              rc.total_tier AS challenger_tier, ro.total_tier AS opponent_tier
       FROM pk_battles p
       JOIN users uc ON uc.id = p.challenger_id
       JOIN users uo ON uo.id = p.opponent_id
       LEFT JOIN rank_snapshots rc ON rc.exam_id = p.exam_id AND rc.student_id = p.challenger_id
       LEFT JOIN rank_snapshots ro ON ro.exam_id = p.exam_id AND ro.student_id = p.opponent_id
       WHERE p.exam_id = $1 AND p.status = 'settled'
       ORDER BY p.created_at DESC`,
      [examId],
    );
    const battles = rows.map((p) => {
      const cs = p.challenger_score === null ? null : Number(p.challenger_score);
      const os = p.opponent_score === null ? null : Number(p.opponent_score);
      const diff = cs !== null && os !== null ? Math.round((cs - os) * 10) / 10 : null;
      const tierDiff = p.challenger_tier && p.opponent_tier
        ? TIER_RANK[p.opponent_tier] - TIER_RANK[p.challenger_tier] : null;
      return {
        id: p.id,
        challengerId: p.challenger_id,
        opponentId: p.opponent_id,
        challenger: p.challenger_nickname || p.challenger_name,
        opponent: p.opponent_nickname || p.opponent_name,
        challengerTier: p.challenger_tier,
        opponentTier: p.opponent_tier,
        type: p.type,
        subject: p.subject,
        challengerScore: cs,
        opponentScore: os,
        diff,
        tierDiff,
        result: p.result,
        mode: p.mode,
        upset: p.result === "win" && tierDiff !== null && tierDiff > 0,
        createdAt: p.created_at,
      };
    });

    const viewer = await getCurrentUser();
    const myStats = viewer
      ? computePkStats(
          rows.map((p) => ({
            challenger_id: p.challenger_id,
            opponent_id: p.opponent_id,
            result: p.result,
            status: "settled",
            challenger_tier: p.challenger_tier,
            opponent_tier: p.opponent_tier,
          })),
          viewer.id,
        )
      : null;
    return ok({ examName: pub[0].name, battles, myStats });
  });
}

const CreatePkSchema = z.object({
  examId: z.string().min(1),
  challengerId: z.string().min(1),
  opponentId: z.string().min(1),
  type: z.enum(["total", "subject"]),
  subject: z.string().max(60).nullable().optional(),
  mode: z.enum(["post", "pre"]).default("post"),
  absentRule: z.enum(["lose", "void"]).default("lose"),
});

async function getEffectiveScore(examId: string, studentId: string, type: "total" | "subject", subject?: string | null) {
  const snap = await query<{
    total_score: string | number | null;
    total_tier: Tier | null;
    subject_stats: Record<string, { score: number | null; absent: boolean }>;
  }>("SELECT total_score, total_tier, subject_stats FROM rank_snapshots WHERE exam_id = $1 AND student_id = $2", [examId, studentId]);
  if (!snap.length) return { score: null, absent: true, tier: null };
  if (type === "total") {
    return { score: snap[0].total_score === null ? null : Number(snap[0].total_score), absent: snap[0].total_score === null, tier: snap[0].total_tier };
  }
  const st = subject ? snap[0].subject_stats?.[subject] : undefined;
  return { score: st?.score ?? null, absent: st?.absent ?? true, tier: null };
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = CreatePkSchema.parse(await req.json());
    const isStaff = user.role === "teacher" || user.role === "admin";
    if (!isStaff && body.challengerId !== user.id) return fail("学生只能以本人名义发起 PK", 403);
    if (!isStaff && body.mode === "pre") return fail("赛前约定由老师发起", 403);
    if (body.challengerId === body.opponentId) return fail("不能与自己 PK", 400);
    if (body.type === "subject" && !body.subject) return fail("单科 PK 必须指定科目", 400);

    const exam = await query<{ published: boolean }>("SELECT published FROM exams WHERE id = $1", [body.examId]);
    if (!exam.length) return fail("考试批次不存在", 404);
    if (body.mode === "post" && !exam[0].published) return fail("赛后 PK 仅可对已发布批次发起", 400);
    if (body.mode === "pre" && exam[0].published) return fail("赛前约定请选尚未发布成绩的批次", 400);

    const a = await getEffectiveScore(body.examId, body.challengerId, body.type, body.subject);
    const b = await getEffectiveScore(body.examId, body.opponentId, body.type, body.subject);
    const mode: PkMode = body.mode;
    let result: PkResult | null = null;
    let status: "pending" | "settled" = "pending";

    if (mode === "post") {
      if (a.score === null && b.score === null) return fail("双方均无有效成绩，无法 PK", 400);
      result = settlePk(a.score, b.score, a.absent, b.absent, body.absentRule as AbsentRule);
      status = "settled";
    }

    await query(
      `INSERT INTO pk_battles (exam_id, challenger_id, opponent_id, type, subject,
        challenger_score, opponent_score, result, mode, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        body.examId, body.challengerId, body.opponentId, body.type, body.subject || null,
        mode === "post" ? a.score : null, mode === "post" ? b.score : null,
        result, mode, status, user.id,
      ],
    );
    await writeAudit(user, "create_pk", body.examId, "ok", `${mode}:${result ?? "pending"}`);
    await invalidateExamCache(body.examId);
    return ok({ result, status, mode });
  });
}

import { maskStudentNo, type SessionUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { computePkStats, type PkLike, type PkResult, type PkStatus } from "@/lib/pk";
import { TIER_RANK, type Tier } from "@/lib/ranks";
import type { SubjectStat } from "@/lib/rank-service";

export interface PrivacySettings {
  allow_profile: boolean;
  show_total_tier: boolean;
  show_total_rank: boolean;
  show_total_score: boolean;
  show_subject_scores: boolean;
  show_subject_tiers: boolean;
  show_pk_summary: boolean;
  show_pk_detail: boolean;
  show_history: boolean;
  show_honors: boolean;
  show_comparison: boolean;
}

export const DEFAULT_PRIVACY: PrivacySettings = {
  allow_profile: true,
  show_total_tier: true,
  show_total_rank: true,
  show_total_score: false,
  show_subject_scores: false,
  show_subject_tiers: false,
  show_pk_summary: true,
  show_pk_detail: false,
  show_history: false,
  show_honors: true,
  show_comparison: false,
};

export async function getPrivacy(userId: string): Promise<PrivacySettings> {
  const rows = await query<PrivacySettings>(
    "SELECT * FROM privacy_settings WHERE user_id = $1",
    [userId],
  );
  return rows[0] ?? DEFAULT_PRIVACY;
}

export interface ProfileData {
  blocked: boolean;
  isSelf: boolean;
  studentId: string;
  displayName: string;
  realName: string | null;
  nickname: string;
  studentNoMasked: string;
  className: string;
  avatarUrl: string | null;
  signature: string;
  currentExam: { id: string; name: string; date: string | null } | null;
  totalScore: number | null;
  totalRank: number | null;
  totalTier: Tier | null;
  subjects: { subject: string; score: number | null; rank: number | null; tier: Tier | null; absent: boolean }[];
  pkStats: ReturnType<typeof computePkStats> | null;
  pkBattles: Record<string, unknown>[];
  history: { examId: string; examName: string; date: string | null; totalScore: number | null; totalRank: number | null; totalTier: Tier | null }[];
  honors: { icon: string; title: string; detail: string }[];
  comparison: { averageScore: number | null; diff: number | null; classSize: number } | null;
  privacy: PrivacySettings | null;
}

export async function getStudentProfile(
  targetId: string,
  viewer: SessionUser | null,
): Promise<ProfileData> {
  const users = await query<{
    id: string; name: string; nickname: string; student_no: string | null;
    class_name: string; avatar_url: string | null; signature: string; role: string;
  }>("SELECT id, name, nickname, student_no, class_name, avatar_url, signature, role FROM users WHERE id = $1", [targetId]);
  if (!users.length) throw new Error("学生不存在");
  const u = users[0];
  const privacy = await getPrivacy(targetId);
  const isSelf = viewer?.id === targetId;
  const isStaff = viewer?.role === "teacher" || viewer?.role === "admin";
  const full = isSelf || isStaff;

  if (!privacy.allow_profile && !full) {
    return emptyProfile(false, u.nickname || u.name, u.class_name);
  }

  const exams = await query<{ id: string; name: string; date: string | null }>(
    `SELECT id, name, to_char(exam_date, 'YYYY-MM-DD') AS date
     FROM exams WHERE published = true
     ORDER BY exam_date DESC NULLS LAST, created_at DESC`,
  );
  const currentExam = exams[0] ?? null;

  const snapshots = await query<{
    exam_id: string; exam_name: string; date: string | null;
    total_score: string | number | null; total_rank: number | null; total_tier: Tier | null;
    subject_stats: Record<string, SubjectStat>;
  }>(
    `SELECT r.exam_id, e.name AS exam_name, to_char(e.exam_date, 'YYYY-MM-DD') AS date,
            r.total_score, r.total_rank, r.total_tier, r.subject_stats
     FROM rank_snapshots r JOIN exams e ON e.id = r.exam_id
     WHERE r.student_id = $1 AND e.published = true
     ORDER BY e.exam_date DESC NULLS LAST, e.created_at DESC`,
    [targetId],
  );
  const current = snapshots.find((s) => s.exam_id === currentExam?.id) ?? snapshots[0] ?? null;

  const totalScore = current?.total_score === null || current?.total_score === undefined
    ? null : Number(current.total_score);
  const stats = current?.subject_stats ?? {};
  const subjects = Object.entries(stats).map(([subject, st]) => ({
    subject,
    score: full || privacy.show_subject_scores ? st.score : null,
    rank: full || privacy.show_subject_tiers ? st.rank : null,
    tier: full || privacy.show_subject_tiers ? st.tier : null,
    absent: st.absent,
  }));

  const pkRows = await query<{
    id: string; exam_id: string; exam_name: string; challenger_id: string; opponent_id: string;
    challenger_name: string; opponent_name: string; challenger_nickname: string; opponent_nickname: string;
    challenger_tier: Tier | null; opponent_tier: Tier | null;
    type: string; subject: string | null; challenger_score: string | number | null;
    opponent_score: string | number | null; result: PkResult | null; status: PkStatus;
    mode: string; created_at: string;
  }>(
    `SELECT p.*, ec.name AS exam_name,
            uc.name AS challenger_name, uo.name AS opponent_name,
            uc.nickname AS challenger_nickname, uo.nickname AS opponent_nickname,
            rc.total_tier AS challenger_tier, ro.total_tier AS opponent_tier
     FROM pk_battles p
     JOIN exams ec ON ec.id = p.exam_id AND ec.published = true
     JOIN users uc ON uc.id = p.challenger_id
     JOIN users uo ON uo.id = p.opponent_id
     LEFT JOIN rank_snapshots rc ON rc.exam_id = p.exam_id AND rc.student_id = p.challenger_id
     LEFT JOIN rank_snapshots ro ON ro.exam_id = p.exam_id AND ro.student_id = p.opponent_id
     WHERE (p.challenger_id = $1 OR p.opponent_id = $1) AND p.status = 'settled'
     ORDER BY p.created_at DESC`,
    [targetId],
  );

  const pkLike: PkLike[] = pkRows.map((p) => ({
    challenger_id: p.challenger_id,
    opponent_id: p.opponent_id,
    result: p.result,
    status: p.status,
    challenger_tier: p.challenger_tier,
    opponent_tier: p.opponent_tier,
  }));
  const pkStats = full || privacy.show_pk_summary ? computePkStats(pkLike, targetId) : null;
  const pkBattles = full || privacy.show_pk_detail
    ? pkRows.slice(0, 30).map((p) => {
        const isChallenger = p.challenger_id === targetId;
        const myTier = isChallenger ? p.challenger_tier : p.opponent_tier;
        const foeTier = isChallenger ? p.opponent_tier : p.challenger_tier;
        const myScore = isChallenger ? p.challenger_score : p.opponent_score;
        const foeScore = isChallenger ? p.opponent_score : p.challenger_score;
        const result = p.result === "draw" ? "draw"
          : (isChallenger ? p.result : p.result === "win" ? "lose" : "win");
        return {
          id: p.id,
          examName: p.exam_name,
          opponent: isChallenger ? (p.opponent_nickname || p.opponent_name) : (p.challenger_nickname || p.challenger_name),
          type: p.type,
          subject: p.subject,
          myScore: myScore === null ? null : Number(myScore),
          foeScore: foeScore === null ? null : Number(foeScore),
          result,
          upset: result === "win" && myTier && foeTier && TIER_RANK[myTier] < TIER_RANK[foeTier],
          createdAt: p.created_at,
        };
      })
    : [];

  const history = (full || privacy.show_history)
    ? snapshots.map((s) => ({
        examId: s.exam_id,
        examName: s.exam_name,
        date: s.date,
        totalScore: s.total_score === null ? null : Number(s.total_score),
        totalRank: s.total_rank,
        totalTier: s.total_tier,
      }))
    : [];

  const honors: { icon: string; title: string; detail: string }[] = [];
  if (full || privacy.show_honors) {
    const kingCount = snapshots.filter((s) => s.total_tier === "魔王S").length;
    const firstCount = snapshots.filter((s) => s.total_rank === 1).length;
    const subjectFirst = snapshots.reduce((acc, s) =>
      acc + Object.values(s.subject_stats ?? {}).filter((st) => st.rank === 1).length, 0);
    if (kingCount) honors.push({ icon: "👑", title: "魔王S", detail: `${kingCount} 次跻身总分前三` });
    if (firstCount) honors.push({ icon: "🏆", title: "班级首富", detail: `${firstCount} 次总分第一` });
    if (subjectFirst) honors.push({ icon: "🥇", title: "单科霸主", detail: `${subjectFirst} 次单科第一` });
    if (pkStats && pkStats.upsets) honors.push({ icon: "⚔️", title: "以下克上", detail: `${pkStats.upsets} 次越级取胜` });
    if (pkStats && pkStats.streak >= 3) honors.push({ icon: "🔥", title: "连胜王", detail: `当前 ${pkStats.streak} 连胜` });
  }

  let comparison: ProfileData["comparison"] = null;
  if (current && (full || privacy.show_comparison)) {
    const classRows = await query<{ total_score: string | number | null }>(
      "SELECT total_score FROM rank_snapshots WHERE exam_id = $1 AND total_score IS NOT NULL",
      [current.exam_id],
    );
    const vals = classRows.map((r) => Number(r.total_score));
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    comparison = {
      averageScore: avg === null ? null : Math.round(avg * 10) / 10,
      diff: avg === null || totalScore === null ? null : Math.round((totalScore - avg) * 10) / 10,
      classSize: vals.length,
    };
  }

  return {
    blocked: false,
    isSelf,
    studentId: u.id,
    displayName: u.nickname || u.name,
    realName: full ? u.name : null,
    nickname: u.nickname || u.name,
    studentNoMasked: full ? (u.student_no || "") : maskStudentNo(u.student_no),
    className: u.class_name,
    avatarUrl: u.avatar_url,
    signature: u.signature,
    currentExam,
    totalScore: full || privacy.show_total_score ? totalScore : null,
    totalRank: full || privacy.show_total_rank ? current?.total_rank ?? null : null,
    totalTier: full || privacy.show_total_tier ? current?.total_tier ?? null : null,
    subjects: full || privacy.show_subject_scores || privacy.show_subject_tiers ? subjects : [],
    pkStats,
    pkBattles,
    history,
    honors,
    comparison,
    privacy: full ? privacy : null,
  };
}

function emptyProfile(blocked: boolean, displayName: string, className: string): ProfileData {
  return {
    blocked,
    isSelf: false,
    studentId: "",
    displayName,
    realName: null,
    nickname: displayName,
    studentNoMasked: "",
    className,
    avatarUrl: null,
    signature: "",
    currentExam: null,
    totalScore: null,
    totalRank: null,
    totalTier: null,
    subjects: [],
    pkStats: null,
    pkBattles: [],
    history: [],
    honors: [],
    comparison: null,
    privacy: null,
  };
}

import { query, sql } from "@/lib/db";
import { maskStudentNo } from "@/lib/auth";
import { assignRanks, RULE_VERSION, type Tier } from "@/lib/ranks";
import { cacheDelPrefix, cacheGet, cacheSet, leaderboardCacheKey } from "@/lib/redis";

export interface SubjectStat {
  score: number | null;
  rank: number | null;
  tier: Tier | null;
  absent: boolean;
}

export interface SnapshotRow {
  student_id: string;
  total_score: number | null;
  total_rank: number | null;
  total_tier: Tier | null;
  subject_stats: Record<string, SubjectStat>;
  name: string;
  nickname: string;
  student_no: string | null;
  class_name: string;
  avatar_url: string | null;
}

export interface BoardEntry {
  studentId: string;
  name: string;
  nickname: string;
  studentNoMasked: string;
  className: string;
  avatarUrl: string | null;
  score: number | null;
  rank: number | null;
  tier: Tier | null;
  absent: boolean;
  /** 总分（领奖台展示用） */
  total: number | null;
  /** 有效科目均分 */
  average: number | null;
  /** 参与计分的科目数 */
  subjectCount: number;
}

/** 依据成绩表重算批次段位快照与榜单草稿（不自动发布，历史批次禁止覆盖） */
export async function rebuildExamRanks(examId: string): Promise<{ students: number; subjects: string[] }> {
  const exam = await query<{ published: boolean }>("SELECT published FROM exams WHERE id = $1", [examId]);
  if (!exam.length) throw new Error("考试批次不存在");
  if (exam[0].published) throw new Error("该批次已发布，不能重算或覆盖历史段位快照");

  const scoreRows = await query<{
    student_id: string;
    subject: string;
    score: string | number | null;
    absent: boolean;
  }>(
    `SELECT s.student_id, s.subject, s.score, s.absent
     FROM scores s JOIN users u ON u.id = s.student_id
     WHERE s.exam_id = $1 AND u.status = 'active'`,
    [examId],
  );

  const byStudent = new Map<string, Map<string, { value: number | null; absent: boolean }>>();
  const subjects = new Set<string>();
  for (const r of scoreRows) {
    subjects.add(r.subject);
    if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, new Map());
    byStudent.get(r.student_id)!.set(r.subject, {
      value: r.score === null ? null : Number(r.score),
      absent: r.absent,
    });
  }
  const subjectList = [...subjects].sort();
  const studentIds = [...byStudent.keys()];

  const totalItems = studentIds.map((id) => {
    const map = byStudent.get(id)!;
    let sum = 0;
    let anyAbsent = false;
    for (const [, v] of map) {
      if (v.absent || v.value === null) anyAbsent = true;
      else sum += v.value;
    }
    return { id, value: anyAbsent ? null : sum, absent: anyAbsent };
  });
  const totalRanks = new Map(assignRanks(totalItems).map((r) => [r.id, r]));

  const subjectRanks = new Map<string, Map<string, { rank: number; tier: Tier; value: number }>>();
  for (const subject of subjectList) {
    const items = studentIds.map((id) => {
      const v = byStudent.get(id)!.get(subject);
      return { id, value: v?.value ?? null, absent: v?.absent ?? true };
    });
    subjectRanks.set(subject, new Map(assignRanks(items).map((r) => [r.id, r])));
  }

  const conn = sql();
  const snapshotQueries = studentIds.map((id) => {
    const total = totalRanks.get(id);
    const stats: Record<string, SubjectStat> = {};
    for (const subject of subjectList) {
      const v = byStudent.get(id)!.get(subject);
      const sr = subjectRanks.get(subject)!.get(id);
      stats[subject] = {
        score: sr?.value ?? null,
        rank: sr?.rank ?? null,
        tier: sr?.tier ?? null,
        absent: v?.absent ?? true,
      };
    }
    return conn(
      `INSERT INTO rank_snapshots (exam_id, student_id, total_score, total_rank, total_tier, subject_stats, rule_version)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
       ON CONFLICT (exam_id, student_id) DO UPDATE SET
         total_score = EXCLUDED.total_score, total_rank = EXCLUDED.total_rank,
         total_tier = EXCLUDED.total_tier, subject_stats = EXCLUDED.subject_stats,
         rule_version = EXCLUDED.rule_version, created_at = now()`,
      [examId, id, total?.value ?? null, total?.rank ?? null, total?.tier ?? null, JSON.stringify(stats), RULE_VERSION],
    );
  });
  for (let i = 0; i < snapshotQueries.length; i += 50) {
    await conn.transaction(snapshotQueries.slice(i, i + 50));
  }

  await conn("UPDATE exams SET subjects = $2::jsonb WHERE id = $1", [examId, JSON.stringify(subjectList)]);
  await conn(
    `INSERT INTO leaderboards (exam_id, board_type, subject) VALUES ($1, 'total', NULL)
     ON CONFLICT (exam_id, board_type, COALESCE(subject, '')) DO NOTHING`,
    [examId],
  );
  for (const subject of subjectList) {
    await conn(
      `INSERT INTO leaderboards (exam_id, board_type, subject) VALUES ($1, 'subject', $2)
       ON CONFLICT (exam_id, board_type, COALESCE(subject, '')) DO NOTHING`,
      [examId, subject],
    );
  }
  await conn(
    `INSERT INTO leaderboards (exam_id, board_type, subject) VALUES ($1, 'pk', NULL)
     ON CONFLICT (exam_id, board_type, COALESCE(subject, '')) DO NOTHING`,
    [examId],
  );
  await cacheDelPrefix(`ch:board:`);
  return { students: studentIds.length, subjects: subjectList };
}

export async function getPublishedExams() {
  return query<{
    id: string;
    name: string;
    exam_date: string | null;
    subjects: string[];
    published_at: string | null;
  }>(
    `SELECT id, name, to_char(exam_date, 'YYYY-MM-DD') AS exam_date, subjects, published_at
     FROM exams WHERE published = true ORDER BY exam_date DESC NULLS LAST, created_at DESC`,
  );
}

export async function getLeaderboardData(
  examId: string,
  boardType: "total" | "subject" | "pk",
  subject = "",
): Promise<{ examName: string; entries: BoardEntry[] } | null> {
  const cacheKey = leaderboardCacheKey(examId, boardType, subject);
  const cached = await cacheGet<{ examName: string; entries: BoardEntry[] }>(cacheKey);
  if (cached) return cached;

  const pub = await query<{ exam_name: string; published: boolean }>(
    `SELECT e.name AS exam_name, l.published
     FROM exams e JOIN leaderboards l ON l.exam_id = e.id
     WHERE e.id = $1 AND e.published = true AND l.board_type = $2
       AND COALESCE(l.subject, '') = $3 LIMIT 1`,
    [examId, boardType, subject],
  );
  if (!pub.length || !pub[0].published) return null;

  const rows = await query<SnapshotRow>(
    `SELECT r.student_id, r.total_score, r.total_rank, r.total_tier, r.subject_stats,
            u.name, u.nickname, u.student_no, u.class_name, u.avatar_url
     FROM rank_snapshots r JOIN users u ON u.id = r.student_id
     WHERE r.exam_id = $1 ORDER BY r.total_rank ASC NULLS LAST, u.name ASC`,
    [examId],
  );

  const entries: BoardEntry[] = rows
    .map((r) => {
      const st = subject ? r.subject_stats?.[subject] : undefined;
      const score = subject ? (st?.score ?? null) : (r.total_score === null ? null : Number(r.total_score));
      const rank = subject ? (st?.rank ?? null) : r.total_rank;
      const tier = subject ? (st?.tier ?? null) : r.total_tier;
      const absent = subject ? (st?.absent ?? true) : r.total_score === null;
      const stats = r.subject_stats ? Object.values(r.subject_stats) : [];
      const valid = stats.filter((s) => !s.absent && s.score !== null);
      const sum = valid.reduce((a, s) => a + Number(s.score), 0);
      const totalNum = r.total_score === null ? null : Number(r.total_score);
      return {
        studentId: r.student_id,
        name: r.name,
        nickname: r.nickname || r.name,
        studentNoMasked: maskStudentNo(r.student_no),
        className: r.class_name,
        avatarUrl: r.avatar_url,
        score,
        rank,
        tier,
        absent,
        total: totalNum,
        average: valid.length ? Math.round((sum / valid.length) * 10) / 10 : null,
        subjectCount: valid.length,
      };
    })
    .filter((e) => (subject ? !e.absent : true))
    .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999) || a.name.localeCompare(b.name, "zh"));

  const data = { examName: pub[0].exam_name, entries };
  await cacheSet(cacheKey, data, 3600);
  return data;
}

export async function invalidateExamCache(examId: string): Promise<void> {
  await cacheDelPrefix(`ch:board:`);
}

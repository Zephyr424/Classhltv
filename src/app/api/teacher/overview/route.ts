import { handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    await requireTeacher();
    const [exams, jobs, students, audits, boards, pendingPk] = await Promise.all([
      query(
        `SELECT e.id, e.name, to_char(e.exam_date,'YYYY-MM-DD') AS exam_date, e.subjects,
                e.published, e.created_at,
                (SELECT COUNT(*)::int FROM scores s WHERE s.exam_id = e.id) AS score_rows,
                (SELECT COUNT(*)::int FROM rank_snapshots r WHERE r.exam_id = e.id) AS snapshot_rows
         FROM exams e ORDER BY e.created_at DESC LIMIT 30`,
      ),
      query(
        `SELECT j.id, j.exam_id, e.name AS exam_name, j.file_name, j.status, j.error,
                j.mapping_json, j.preview_json, j.created_at, j.updated_at
         FROM parse_jobs j LEFT JOIN exams e ON e.id = j.exam_id
         ORDER BY j.created_at DESC LIMIT 20`,
      ),
      query(
        `SELECT id, username, name, nickname, student_no, class_name, status, must_change_password
         FROM users WHERE role = 'student' ORDER BY student_no NULLS LAST, name LIMIT 200`,
      ),
      query(
        "SELECT id, actor_name, action, target, result, note, created_at FROM audit_logs ORDER BY id DESC LIMIT 40",
      ),
      query(
        "SELECT exam_id, board_type, subject, published, generated_at FROM leaderboards ORDER BY generated_at DESC LIMIT 100",
      ),
      query(
        `SELECT p.id, p.exam_id, e.name AS exam_name, uc.name AS challenger_name, uo.name AS opponent_name,
                p.type, p.subject, p.mode, p.status, p.created_at
         FROM pk_battles p JOIN exams e ON e.id = p.exam_id
         JOIN users uc ON uc.id = p.challenger_id JOIN users uo ON uo.id = p.opponent_id
         WHERE p.status = 'pending' ORDER BY p.created_at DESC LIMIT 50`,
      ),
    ]);
    return ok({ exams, jobs, students, audits, boards, pendingPk });
  });
}

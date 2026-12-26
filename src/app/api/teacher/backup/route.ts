import { handle } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET() {
  return handle(async () => {
    await requireTeacher();
    const rows = await query<Record<string, unknown>>(
      `SELECT e.name AS exam_name, to_char(e.exam_date,'YYYY-MM-DD') AS exam_date,
              u.student_no, u.name, u.class_name, s.subject, s.score, s.absent, s.import_source, r.total_rank, r.total_tier
       FROM scores s
       JOIN exams e ON e.id = s.exam_id
       JOIN users u ON u.id = s.student_id
       LEFT JOIN rank_snapshots r ON r.exam_id = s.exam_id AND r.student_id = s.student_id
       ORDER BY e.created_at DESC, u.student_no, s.subject`,
    );
    const header = ["exam_name", "exam_date", "student_no", "name", "class_name", "subject", "score", "absent", "import_source", "total_rank", "total_tier"];
    const lines = [header.join(","), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(","))];
    const csv = "\uFEFF" + lines.join("\r\n");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="classhltv-backup-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  });
}

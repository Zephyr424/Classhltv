import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import { query, sql } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hashPassword, randomPassword, type SessionUser } from "@/lib/auth";
import {
  buildStructureForAi,
  extractScoreRows,
  validateExcelBuffer,
  type ExtractResult,
} from "@/lib/excel";
import { requestColumnMapping } from "@/lib/glm-mapping";
import { MappingSchema, type Mapping } from "@/lib/mapping-schema";
import { settlePk } from "@/lib/pk";
import { rebuildExamRanks } from "@/lib/rank-service";
import { acquireLock, releaseLock } from "@/lib/redis";

export interface ParseJobRow {
  id: string;
  exam_id: string | null;
  file_name: string;
  file_url: string;
  file_data: Buffer | string | null;
  file_hash: string;
  status: "pending" | "processing" | "done" | "failed" | "confirmed";
  mapping_json: Mapping | null;
  preview_json: ExtractResult | null;
  error: string | null;
}

export const MAX_API_BODY_BYTES = 4.5 * 1024 * 1024;

async function storeFile(buffer: Buffer, fileName: string): Promise<{ url: string; data: Buffer | null }> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`imports/${Date.now()}-${fileName}`, buffer, {
      access: "public",
      token: process.env.BLOB_READ_WRITE_TOKEN,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    return { url: blob.url, data: null };
  }
  // 无 Blob 时降级：<=5MB 原文件存 Neon bytea，仅用于后续确认时按映射重读
  return { url: "db:bytea", data: buffer };
}

async function loadJobFile(job: ParseJobRow): Promise<Buffer> {
  if (job.file_data) {
    return typeof job.file_data === "string"
      ? Buffer.from(job.file_data.replace(/^\\x/, ""), "hex")
      : Buffer.from(job.file_data);
  }
  if (job.file_url.startsWith("db:")) throw new Error("原文件丢失，请重新上传");
  const res = await fetch(job.file_url);
  if (!res.ok) throw new Error("无法从 Blob 读取原文件");
  return Buffer.from(await res.arrayBuffer());
}

export async function createParseJob(params: {
  buffer?: Buffer;
  fileUrl?: string;
  fileName: string;
  examName?: string;
  examDate?: string;
  examId?: string;
  teacher: SessionUser;
}) {
  const { fileName, teacher } = params;
  let examId = params.examId || null;
  let buffer: Buffer | undefined = params.buffer;

  if (params.fileUrl && !buffer) {
    if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("未配置 Vercel Blob，无法读取直传文件");
    const res = await fetch(params.fileUrl);
    if (!res.ok) throw new Error("无法读取 Blob 文件");
    buffer = Buffer.from(await res.arrayBuffer());
  }
  if (!buffer) throw new Error("缺少文件内容");
  const invalid = validateExcelBuffer(buffer, fileName);
  if (invalid) throw new Error(invalid);

  const fileHash = createHash("sha256").update(buffer).digest("hex");
  if (examId) {
    const exam = await query<{ published: boolean }>("SELECT published FROM exams WHERE id = $1", [examId]);
    if (!exam.length) throw new Error("考试批次不存在");
    if (exam[0].published) throw new Error("已发布批次不可重新导入");
    const dup = await query<ParseJobRow>(
      "SELECT * FROM parse_jobs WHERE exam_id = $1 AND file_hash = $2 LIMIT 1",
      [examId, fileHash],
    );
    if (dup.length) return { job: dup[0], reused: true };
  } else {
    const name = (params.examName || fileName.replace(/\.xlsx$/i, "")).trim().slice(0, 120);
    const created = await query<{ id: string }>(
      "INSERT INTO exams (name, exam_date, created_by) VALUES ($1, $2, $3) RETURNING id",
      [name, params.examDate || null, teacher.id],
    );
    examId = created[0].id;
  }

  const stored = await storeFile(buffer, fileName);
  const rows = await query<ParseJobRow>(
    `INSERT INTO parse_jobs (exam_id, file_name, file_url, file_data, file_hash, status, created_by)
     VALUES ($1, $2, $3, $4, $5, 'pending', $6) RETURNING *`,
    [examId, fileName, stored.url, stored.data ? "\\x" + stored.data.toString("hex") : null, fileHash, teacher.id],
  );
  await writeAudit(teacher, "upload_excel", fileName, "ok", `exam=${examId}`);
  return { job: rows[0], reused: false };
}

/** 串行队列：数据库原子抢占 + 可选 Upstash 全局锁 */
export async function runParseJob(jobId: string): Promise<ParseJobRow> {
  const locked = await acquireLock("ch:glm:parse", 55);
  if (!locked) {
    await query("UPDATE parse_jobs SET status = 'pending', updated_at = now() WHERE id = $1 AND status = 'processing'", [jobId]);
    throw new Error("AI 解析队列忙碌，请稍后重试");
  }
  try {
    const claimed = await query<ParseJobRow>(
      "UPDATE parse_jobs SET status = 'processing', updated_at = now() WHERE id = $1 AND status IN ('pending','failed') RETURNING *",
      [jobId],
    );
    if (!claimed.length) {
      const existing = await query<ParseJobRow>("SELECT * FROM parse_jobs WHERE id = $1", [jobId]);
      if (!existing.length) throw new Error("解析任务不存在");
      return existing[0];
    }
    const job = claimed[0];
    try {
      const buffer = await loadJobFile(job);
      if (!job.exam_id) throw new Error("任务缺少考试批次");
      const structure = buildStructureForAi(buffer, job.file_name);
      const ai = await requestColumnMapping(structure);
      const students = await query<{ id: string; name: string; student_no: string | null; nickname: string | null }>(
        "SELECT id, name, student_no, nickname FROM users WHERE status = 'active'",
      );
      const preview = extractScoreRows(buffer, ai.mapping, students);
      const updated = await query<ParseJobRow>(
        `UPDATE parse_jobs SET status = 'done', mapping_json = $2::jsonb, preview_json = $3::jsonb,
         error = NULL, updated_at = now() WHERE id = $1 RETURNING *`,
        [job.id, JSON.stringify(ai.mapping), JSON.stringify(preview)],
      );
      await writeAudit({ name: "system" }, "ai_mapping", job.file_name, "ok", `model=${ai.model} repaired=${ai.repaired}`);
      return updated[0];
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await query(
        "UPDATE parse_jobs SET status = 'failed', error = $2, updated_at = now() WHERE id = $1",
        [job.id, message.slice(0, 1000)],
      );
      await writeAudit({ name: "system" }, "ai_mapping", job.file_name, "fail", message.slice(0, 500));
      throw err;
    }
  } finally {
    await releaseLock("ch:glm:parse");
  }
}

/** 人工确认并按映射从原始单元格重新读取、校验、入库 */
export async function confirmParseJob(
  jobId: string,
  teacher: SessionUser,
  mappingOverride?: unknown,
  acknowledgedWarnings = false,
) {
  const rows = await query<ParseJobRow>("SELECT * FROM parse_jobs WHERE id = $1", [jobId]);
  if (!rows.length) throw new Error("解析任务不存在");
  const job = rows[0];
  if (job.status === "confirmed") throw new Error("该任务已确认入库");
  if (!job.exam_id) throw new Error("任务缺少考试批次");
  const exam = await query<{ published: boolean }>("SELECT published FROM exams WHERE id = $1", [job.exam_id]);
  if (exam[0]?.published) throw new Error("已发布批次不可覆盖");

  const mapping = mappingOverride
    ? MappingSchema.parse(mappingOverride)
    : job.mapping_json
      ? MappingSchema.parse(job.mapping_json)
      : null;
  if (!mapping) throw new Error("尚无列映射，请先解析或提交人工映射");

  const buffer = await loadJobFile(job);
  const students = await query<{ id: string; name: string; student_no: string | null; nickname: string | null }>(
    "SELECT id, name, student_no, nickname FROM users WHERE status = 'active'",
  );
  const preview = extractScoreRows(buffer, mapping, students);
  if (preview.errors.length) {
    throw new Error(`校验未通过（${preview.errors.length} 项错误）：${preview.errors.slice(0, 5).join("；")}`);
  }
  if (!preview.rows.length) throw new Error("映射未读取到任何成绩行，请检查表头行/数据行范围");
  if (preview.requireManual && !mappingOverride) throw new Error("AI 置信度较低，请先人工核对映射后确认");
  if (preview.warnings.length && !acknowledgedWarnings) {
    throw new Error(`存在 ${preview.warnings.length} 项警告：${preview.warnings.slice(0, 3).join("；")}。确认无误请勾选忽略警告`);
  }

  const conn = sql();
  const BATCH = 60;
  for (let i = 0; i < preview.rows.length; i += BATCH) {
    const chunk = preview.rows.slice(i, i + BATCH);
    await conn.transaction((txn) =>
      chunk.map((r) =>
        txn(
          `INSERT INTO scores (exam_id, student_id, subject, score, absent, import_source)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (exam_id, student_id, subject) DO UPDATE SET
             score = EXCLUDED.score, absent = EXCLUDED.absent, import_source = EXCLUDED.import_source,
             imported_at = now()`,
          [job.exam_id, r.student_id, r.subject, r.score, r.absent, job.file_name],
        ),
      ),
    );
  }
  await conn(
    "UPDATE parse_jobs SET status = 'confirmed', mapping_json = $2::jsonb, preview_json = $3::jsonb, updated_at = now() WHERE id = $1",
    [job.id, JSON.stringify(mapping), JSON.stringify(preview)],
  );
  const summary = await rebuildExamRanks(job.exam_id);
  const settled = await settlePendingPks(job.exam_id);
  await writeAudit(teacher, "confirm_scores", job.file_name, "ok", `rows=${preview.rows.length} students=${summary.students} settledPre=${settled}`);
  return {
    jobId: job.id,
    examId: job.exam_id,
    rows: preview.rows.length,
    warnings: preview.warnings.length,
    subjects: summary.subjects,
    settledPrePk: settled,
  };
}

/** 赛前约定型 PK 在成绩导入后自动结算 */
async function settlePendingPks(examId: string): Promise<number> {
  const conn = sql();
  const pending = await query<{
    id: string; challenger_id: string; opponent_id: string; type: string; subject: string | null;
  }>("SELECT id, challenger_id, opponent_id, type, subject FROM pk_battles WHERE exam_id = $1 AND status = 'pending' AND mode = 'pre'", [examId]);
  let count = 0;
  for (const p of pending) {
    const snapRows = await query<{
      student_id: string; total_score: string | number | null;
      subject_stats: Record<string, { score: number | null; absent: boolean }>;
    }>(
      "SELECT student_id, total_score, subject_stats FROM rank_snapshots WHERE exam_id = $1 AND student_id = ANY($2::uuid[])",
      [examId, [p.challenger_id, p.opponent_id]],
    );
    const pick = (sid: string) => {
      const row = snapRows.find((r) => r.student_id === sid);
      if (!row) return { score: null, absent: true };
      if (p.type === "total") return { score: row.total_score === null ? null : Number(row.total_score), absent: row.total_score === null };
      const st = p.subject ? row.subject_stats?.[p.subject] : undefined;
      return { score: st?.score ?? null, absent: st?.absent ?? true };
    };
    const a = pick(p.challenger_id);
    const b = pick(p.opponent_id);
    if (a.score === null && b.score === null) continue;
    const result = settlePk(a.score, b.score, a.absent, b.absent, "lose");
    await conn(
      "UPDATE pk_battles SET challenger_score = $2, opponent_score = $3, result = $4, status = 'settled' WHERE id = $1",
      [p.id, a.score, b.score, result],
    );
    count++;
  }
  return count;
}

/** 老师批量导入学生名单，生成随机初始密码并导出一次性密码表 */
export async function importStudents(
  teacher: SessionUser,
  entries: { name: string; student_no: string; nickname?: string; class_name?: string }[],
) {
  if (!entries.length) throw new Error("名单为空");
  if (entries.length > 200) throw new Error("单次最多导入 200 人");
  const conn = sql();
  const credentials: { username: string; password: string; name: string; student_no: string }[] = [];
  for (const e of entries) {
    if (!e.name?.trim() || !e.student_no?.trim()) continue;
    const username = e.student_no.trim();
    const password = randomPassword(10);
    const hash = await hashPassword(password);
    await conn(
      `INSERT INTO users (username, password_hash, role, name, nickname, student_no, class_name, must_change_password)
       VALUES ($1, $2, 'student', $3, $4, $5, $6, true)
       ON CONFLICT (username) DO UPDATE SET
         name = EXCLUDED.name, student_no = EXCLUDED.student_no,
         class_name = EXCLUDED.class_name, status = 'active', must_change_password = true`,
      [username, hash, e.name.trim(), (e.nickname || e.name).trim(), username, (e.class_name || "本班").trim()],
    );
    await conn(
      "INSERT INTO privacy_settings (user_id) SELECT id FROM users WHERE username = $1 ON CONFLICT (user_id) DO NOTHING",
      [username],
    );
    credentials.push({ username, password, name: e.name.trim(), student_no: username });
  }
  await writeAudit(teacher, "import_students", "students", "ok", `count=${credentials.length}`);
  return credentials;
}

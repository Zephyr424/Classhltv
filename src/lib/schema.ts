import { sql } from "@/lib/db";

declare global {
  // eslint-disable-next-line no-var
  var __classhltvSchemaReady: boolean | undefined;
}

/**
 * 与 db/schema.sql 保持一致（幂等 DDL）。
 * 首次访问自动建表，避免部署后忘记在 Neon SQL Editor 执行 schema 导致 relation "users" does not exist。
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE EXTENSION IF NOT EXISTS pgcrypto`,
  `CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('teacher', 'student', 'admin')),
  name text NOT NULL,
  nickname text NOT NULL DEFAULT '',
  student_no text,
  class_name text NOT NULL DEFAULT '',
  avatar_url text,
  signature text NOT NULL DEFAULT '',
  must_change_password boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now()
)`,
  `CREATE INDEX IF NOT EXISTS idx_users_student_no ON users(student_no)`,
  `CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  exam_date date,
  subjects jsonb NOT NULL DEFAULT '[]'::jsonb,
  published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
  `CREATE TABLE IF NOT EXISTS scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  score numeric(8, 2),
  absent boolean NOT NULL DEFAULT false,
  import_source text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, student_id, subject)
)`,
  `CREATE INDEX IF NOT EXISTS idx_scores_exam ON scores(exam_id)`,
  `CREATE TABLE IF NOT EXISTS leaderboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  board_type text NOT NULL CHECK (board_type IN ('total', 'subject', 'pk')),
  subject text,
  published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  published_scope text NOT NULL DEFAULT 'class',
  generated_at timestamptz NOT NULL DEFAULT now()
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_leaderboard ON leaderboards(exam_id, board_type, COALESCE(subject, ''))`,
  `CREATE TABLE IF NOT EXISTS pk_battles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  challenger_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('total', 'subject')),
  subject text,
  challenger_score numeric(8, 2),
  opponent_score numeric(8, 2),
  result text CHECK (result IN ('win', 'lose', 'draw', 'void')),
  mode text NOT NULL DEFAULT 'post' CHECK (mode IN ('post', 'pre')),
  status text NOT NULL DEFAULT 'settled' CHECK (status IN ('pending', 'settled', 'void')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (challenger_id <> opponent_id)
)`,
  `CREATE INDEX IF NOT EXISTS idx_pk_exam ON pk_battles(exam_id)`,
  `CREATE TABLE IF NOT EXISTS rank_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  total_score numeric(8, 2),
  total_rank integer,
  total_tier text CHECK (total_tier IN ('C', 'B', 'A', 'S', '魔王S') OR total_tier IS NULL),
  subject_stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  rule_version text NOT NULL DEFAULT 'dynamic-v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, student_id)
)`,
  `CREATE TABLE IF NOT EXISTS privacy_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  allow_profile boolean NOT NULL DEFAULT true,
  show_total_tier boolean NOT NULL DEFAULT true,
  show_total_rank boolean NOT NULL DEFAULT true,
  show_total_score boolean NOT NULL DEFAULT false,
  show_subject_scores boolean NOT NULL DEFAULT false,
  show_subject_tiers boolean NOT NULL DEFAULT false,
  show_pk_summary boolean NOT NULL DEFAULT true,
  show_pk_detail boolean NOT NULL DEFAULT false,
  show_history boolean NOT NULL DEFAULT false,
  show_honors boolean NOT NULL DEFAULT true,
  show_comparison boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_name text,
  action text NOT NULL,
  target text,
  result text NOT NULL DEFAULT 'ok',
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS parse_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid REFERENCES exams(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  file_url text NOT NULL DEFAULT '',
  file_data bytea,
  file_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed', 'confirmed')),
  mapping_json jsonb,
  preview_json jsonb,
  result_json jsonb,
  error text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, file_hash)
)`,
  `CREATE INDEX IF NOT EXISTS idx_jobs_status ON parse_jobs(status, created_at)`,
];

/** 首次访问自动建表（幂等）。已建过则跳过，不产生额外读写开销。 */
export async function ensureSchema(): Promise<void> {
  if (global.__classhltvSchemaReady) return;
  const conn = sql();
  try {
    const rows = (await conn("SELECT to_regclass('public.users') AS t")) as unknown as { t: string | null }[];
    if (!rows[0]?.t) {
      for (const stmt of SCHEMA_STATEMENTS) {
        try {
          await conn(stmt);
        } catch (err) {
          // 并发冷启动时可能重复建表/建索引，忽略“已存在”类错误
          const code = (err as { code?: string } | null)?.code;
          if (code !== "42P07" && code !== "42710" && code !== "23505") throw err;
        }
      }
    }
    global.__classhltvSchemaReady = true;
  } catch (err) {
    // 不缓存失败态，下次请求重试
    console.error("[schema] ensureSchema failed:", err);
    throw err;
  }
}

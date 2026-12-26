import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { query, sql } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";

const scryptAsync = promisify(scrypt);
export const SESSION_COOKIE = "ch_session";
const SESSION_DAYS = 30;

export type Role = "teacher" | "student" | "admin";

export interface SessionUser {
  id: string;
  username: string;
  role: Role;
  name: string;
  nickname: string;
  student_no: string | null;
  class_name: string;
  avatar_url: string | null;
  signature: string;
  must_change_password: boolean;
  status: string;
}

const SENSITIVE_WORDS = [
  "傻逼", "蠢货", "去死", "日你", "妈的", "废物", "滚蛋", "操你", "贱人", "垃圾人",
  "赌博", "代考", "作弊群", "色情", "裸照", "自杀",
];

export function checkSensitiveWords(text: string): string | null {
  const lower = text.toLowerCase();
  for (const word of SENSITIVE_WORDS) {
    if (lower.includes(word)) return word;
  }
  return null;
}

export function maskStudentNo(no: string | null | undefined): string {
  if (!no) return "";
  const s = String(no);
  if (s.length <= 4) return s.slice(0, 1) + "***";
  return s.slice(0, 2) + "*".repeat(Math.max(2, s.length - 4)) + s.slice(-2);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  const expected = Buffer.from(hex, "hex");
  const actual = (await scryptAsync(password, salt, expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function randomPassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** 首次部署自动创建老师账号（仅当 users 表为空） */
export async function ensureSeedTeacher(): Promise<void> {
  await ensureSchema();
  const existing = await query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users");
  if (Number(existing[0]?.count ?? 0) > 0) return;
  const username = process.env.SEED_TEACHER_USERNAME || "teacher";
  const password = process.env.SEED_TEACHER_PASSWORD || "admin123456";
  const hash = await hashPassword(password);
  await sql()(
    `INSERT INTO users (username, password_hash, role, name, nickname, must_change_password)
     VALUES ($1, $2, 'teacher', '班主任', '班主任', true)
     ON CONFLICT (username) DO NOTHING`,
    [username, hash],
  );
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql()(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [sha256(token), userId, expiresAt.toISOString()],
  );
  cookies().set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (token) {
    await sql()("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]).catch(() => {});
  }
  cookies().delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await query<SessionUser>(
    `SELECT u.id, u.username, u.role, u.name, u.nickname, u.student_no, u.class_name,
            u.avatar_url, u.signature, u.must_change_password, u.status
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'
     LIMIT 1`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("请先登录", 401);
  return user;
}

export async function requireTeacher(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "teacher" && user.role !== "admin") throw new AuthError("需要老师权限", 403);
  return user;
}

export class AuthError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

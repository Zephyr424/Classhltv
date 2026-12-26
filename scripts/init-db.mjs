/**
 * 手动建表脚本：node --env-file=.env scripts/init-db.mjs
 * （不跑也行：登录接口会自动建表）
 */
import { readFileSync, existsSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
  }
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL 未配置（写入 .env.local 或运行 node --env-file=.env scripts/init-db.mjs）");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const statements = readFileSync("db/schema.sql", "utf8")
  .split(/;\s*\n/)
  .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
  .filter(Boolean);

for (const stmt of statements) {
  await sql(stmt);
}
console.log(`schema 初始化完成，共执行 ${statements.length} 条语句`);

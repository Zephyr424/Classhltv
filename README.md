# classhltv · 班级成绩「福布斯榜」

47 人班级成绩展示与趣味竞争网站：首富榜、单科首富榜、PK 竞技场、五档段位（C / B / A / S / 魔王S）与学生自主管理的个人主页。

**技术栈**：Next.js 14 (App Router) · TypeScript · Tailwind CSS · Neon Free (Serverless Postgres) · 智谱 `glm-4.7-flash` · 可选 Upstash Redis / Vercel Blob · Vercel Hobby

## 核心设计

- **AI 只输出列映射，不转录成绩**：GLM 读取脱敏后的 Excel 结构摘要，输出严格 JSON 列映射；成绩数值由后端用 SheetJS 按映射从原始单元格直接读取，消除数字幻觉。
- **串行解析队列**：`parse_jobs` 表 + 数据库原子抢占 + 可选 Upstash 锁 + `exam_id + file_hash` 幂等；失败可重试、降级 `glm-4-flash-250414` 或转人工映射。
- **动态比例段位**：47 人基准 `魔王S 3 / S 6 / A 10 / B 13 / C 15`，按有效人数比例重算；同分并列跨段位整组归高段位、从最低档扣减；缺考不参与排名；按考试批次保留快照。
- **PK**：赛后自动结算、赛前约定（成绩导入后自动结算）、系统自动匹配、学生发起；胜负由成绩自动判定，同分判平，标记「以下克上」。
- **隐私**：学生自主控制访客可见项，默认保守公开；完整学号固定不对访客公开；老师后台不含个人主页展示配置。
- **全免费额度**：Redis 与 Blob 均为可选，缺失时自动回退 Neon / 应用层计数 / 数据库 bytea 存储。

## 本地运行

```bash
npm ci
cp .env.example .env.local   # 填 DATABASE_URL / SESSION_SECRET / ZHIPU_API_KEY
npm run dev                  # http://localhost:3000
```

登录页输入**名字**（姓名 / 昵称，老师可输入「班主任」或账号名）与密码。首次登录会自动创建老师账号（默认 `teacher` / `admin123456`，可用 `SEED_TEACHER_USERNAME` / `SEED_TEACHER_PASSWORD` 覆盖），登录后强制改密；若班级存在同名同学，系统会提示改用学号登录。

## 部署到 Vercel

1. 在 [Neon](https://neon.tech) 创建 Free 数据库，区域选 `hkg1` 或 `sin1`；在 SQL Editor 整段执行 [`db/schema.sql`](db/schema.sql)。
2. 在 [Vercel](https://vercel.com) 从 GitHub 导入本仓库，函数区域与 Neon 保持一致。
3. 配置环境变量（见 [`.env.example`](.env.example)）：
   - 必填：`DATABASE_URL`、`SESSION_SECRET`（`openssl rand -base64 32`）、`ZHIPU_API_KEY`
   - 可选：`UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN`、`BLOB_READ_WRITE_TOKEN`、`SEED_TEACHER_USERNAME`、`SEED_TEACHER_PASSWORD`
4. 部署后使用流程：老师后台导入学生名单并导出一次性密码表 → 上传多 Sheet `.xlsx` → 开始 AI 解析 → 核对/编辑列映射 → 确认入库 → 发布批次与榜单。

> `vercel.json` 已为解析与确认接口配置 `maxDuration: 60`。模型名必须精确为 `glm-4.7-flash`（`glm-4.7-flashx` 为付费模型）。

## 校验

```bash
npm run typecheck
npm run build
```

## 目录结构

```
db/schema.sql               Neon 建表脚本（幂等）
src/lib/                    db / auth / ranks / pk / excel / glm-mapping / import-service / rank-service / profile-service
src/app/api/                认证、榜单、PK、隐私、老师后台等 API
src/app/                    首页、登录、榜单、PK、个人主页、设置、老师后台
.github/workflows/ci.yml    push / PR 自动类型检查与构建
```

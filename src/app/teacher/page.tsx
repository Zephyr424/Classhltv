"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import * as XLSX from "xlsx";
import {
  CheckCircle2, Download, FileSpreadsheet, KeyRound, Play, RefreshCw,
  ShieldCheck, Swords, Upload, Users,
} from "lucide-react";
import { api, downloadText } from "@/lib/client";
import { MappingSchema, type Mapping } from "@/lib/mapping-schema";

type Tab = "import" | "publish" | "students" | "pk" | "audit";

interface ExamRow {
  id: string; name: string; exam_date: string | null; subjects: string[];
  published: boolean; score_rows: number; snapshot_rows: number; created_at: string;
}
interface JobRow {
  id: string; exam_id: string | null; exam_name: string | null; file_name: string;
  status: string; error: string | null; mapping_json: Mapping | null;
  preview_json: Preview | null; created_at: string;
}
interface Preview {
  rows: unknown[]; errors: string[]; warnings: string[];
  requireManual: boolean; lowConfidence: boolean; detectedSubjects: string[];
}
interface StudentRow {
  id: string; username: string; name: string; nickname: string;
  student_no: string | null; class_name: string; status: string; must_change_password: boolean;
}
interface BoardRow { exam_id: string; board_type: string; subject: string | null; published: boolean }
interface AuditRow { id: number; actor_name: string | null; action: string; target: string | null; result: string; note: string | null; created_at: string }

const TABS: { key: Tab; label: string; icon: any }[] = [
  { key: "import", label: "导入成绩", icon: FileSpreadsheet },
  { key: "publish", label: "发布与榜单", icon: CheckCircle2 },
  { key: "students", label: "学生名单", icon: Users },
  { key: "pk", label: "PK 管理", icon: Swords },
  { key: "audit", label: "审计与备份", icon: ShieldCheck },
];

export default function TeacherPage() {
  const [tab, setTab] = useState<Tab>("import");
  const [data, setData] = useState<{
    exams: ExamRow[]; jobs: JobRow[]; students: StudentRow[]; audits: AuditRow[]; boards: BoardRow[]; pendingPk: any[];
  } | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [examName, setExamName] = useState("");
  const [examDate, setExamDate] = useState("");
  const [activeJob, setActiveJob] = useState<JobRow | null>(null);
  const [mappingText, setMappingText] = useState("");
  const [ackWarnings, setAckWarnings] = useState(false);
  const [rosterText, setRosterText] = useState("");
  const [credentials, setCredentials] = useState<{ username: string; password: string; name: string }[]>([]);
  const [pkExamId, setPkExamId] = useState("");
  const [pkType, setPkType] = useState<"total" | "subject">("total");
  const [pkSubject, setPkSubject] = useState("");
  const [newExamName, setNewExamName] = useState("");
  const [preExamId, setPreExamId] = useState("");
  const [preA, setPreA] = useState("");
  const [preB, setPreB] = useState("");
  const [preType, setPreType] = useState<"total" | "subject">("total");
  const [preSubject, setPreSubject] = useState("");
  const [resetTarget, setResetTarget] = useState<StudentRow | null>(null);
  const pollRef = useRef<number | null>(null);

  async function refresh() {
    try {
      const d = await api<typeof data>("/api/teacher/overview");
      setData(d);
      if (d?.jobs?.length) {
        setActiveJob((prev) => prev ? (d.jobs.find((j) => j.id === prev.id) ?? prev) : d.jobs[0]);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载后台失败");
    }
  }

  useEffect(() => {
    refresh();
    return () => { if (pollRef.current) window.clearInterval(pollRef.current); };
  }, []);

  useEffect(() => {
    if (activeJob?.mapping_json) setMappingText(JSON.stringify(activeJob.mapping_json, null, 2));
    if (activeJob?.status === "processing") {
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => refresh(), 2500);
    } else if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, [activeJob?.id, activeJob?.status]);

  function notice(message: string, isError = false) {
    setMsg(isError ? "" : message);
    setErr(isError ? message : "");
  }

  async function uploadExcel(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); notice("");
    try {
      let res: { job: JobRow; reused: boolean };
      if (file.size > 4.5 * 1024 * 1024) {
        const blob = await upload(`imports/${Date.now()}-${file.name}`, file, {
          access: "public",
          handleUploadUrl: "/api/blob/upload-token",
        });
        res = await api("/api/teacher/import", {
          method: "POST",
          body: JSON.stringify({
            fileUrl: blob.url,
            fileName: file.name,
            examName: examName || undefined,
            examDate: examDate || undefined,
          }),
        });
      } else {
        const form = new FormData();
        form.append("file", file);
        if (examName) form.append("examName", examName);
        if (examDate) form.append("examDate", examDate);
        res = await api("/api/teacher/import", { method: "POST", body: form });
      }
      setActiveJob(res.job);
      notice(res.reused ? "文件幂等命中，已复用既有解析任务" : "上传成功，点击「开始 AI 解析」生成列映射");
      await refresh();
    } catch (e2) {
      notice(e2 instanceof Error ? e2.message : "上传失败", true);
    } finally { setBusy(false); }
  }

  async function startParse(jobId: string) {
    setBusy(true); notice("");
    try {
      const res = await api<{ job: JobRow }>("/api/teacher/parse", {
        method: "POST", body: JSON.stringify({ jobId }),
      });
      setActiveJob(res.job);
      notice("解析完成，请核对列映射与预览结果");
      await refresh();
    } catch (e) {
      notice(e instanceof Error ? e.message : "解析失败", true);
      await refresh();
    } finally { setBusy(false); }
  }

  async function confirmJob(jobId: string, useManual: boolean) {
    setBusy(true); notice("");
    try {
      const mapping = useManual ? MappingSchema.parse(JSON.parse(mappingText)) : undefined;
      const res = await api<{ rows: number; subjects: string[] }>("/api/teacher/confirm", {
        method: "POST",
        body: JSON.stringify({ jobId, mapping, acknowledgedWarnings: ackWarnings }),
      });
      notice(`已入库 ${res.rows} 条成绩记录，生成 ${res.subjects.length} 个单科榜单草稿`);
      await refresh();
    } catch (e) {
      notice(e instanceof Error ? e.message : "确认失败", true);
    } finally { setBusy(false); }
  }

  async function setPublish(examId: string, publish: boolean, target: "exam" | "board" = "exam", boardType?: string, subject?: string | null) {
    setBusy(true); notice("");
    try {
      await api("/api/teacher/publish", {
        method: "POST",
        body: JSON.stringify({ examId, target, boardType, subject, publish }),
      });
      notice(publish ? "已发布，学生端立即可见" : "已撤回，学生端立即不可见");
      await refresh();
    } catch (e) {
      notice(e instanceof Error ? e.message : "操作失败", true);
    } finally { setBusy(false); }
  }

  async function importRoster(fileList: FileList | null) {
    if (!fileList?.[0]) return;
    setBusy(true); notice("");
    try {
      const wb = XLSX.read(await fileList[0].arrayBuffer(), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: "" });
      const header = (rows[0] || []).map((x: any) => String(x).trim());
      const find = (names: string[]) => header.findIndex((h: string) => names.some((n) => h.includes(n)));
      const iNo = Math.max(0, find(["学号", "考号"]));
      const iName = Math.max(0, find(["姓名", "名字"]));
      const iNick = find(["昵称", "别名"]);
      const iClass = find(["班级"]);
      const entries = rows.slice(1).map((r: any[]) => ({
        student_no: String(r[iNo] ?? "").trim(),
        name: String(r[iName] ?? "").trim(),
        nickname: iNick >= 0 ? String(r[iNick] ?? "").trim() : undefined,
        class_name: iClass >= 0 ? String(r[iClass] ?? "").trim() : undefined,
      })).filter((x) => x.student_no && x.name);
      if (!entries.length) throw new Error("未解析到有效学生行，请确保包含学号与姓名列");
      setRosterText(JSON.stringify(entries, null, 2));
      notice(`已解析 ${entries.length} 名学生，点击「确认导入名单」生成初始密码`);
    } catch (e) {
      notice(e instanceof Error ? e.message : "名单解析失败", true);
    } finally { setBusy(false); }
  }

  async function submitRoster() {
    setBusy(true); notice("");
    try {
      const entries = JSON.parse(rosterText);
      const res = await api<{ count: number; credentials: { username: string; password: string; name: string }[] }>(
        "/api/teacher/students", { method: "POST", body: JSON.stringify({ entries }) },
      );
      setCredentials(res.credentials);
      notice(`已导入 ${res.count} 名学生，请立即导出一次性密码表线下分发`);
      await refresh();
    } catch (e) {
      notice(e instanceof Error ? e.message : "导入失败", true);
    } finally { setBusy(false); }
  }

  async function resetPassword(student: StudentRow) {
    setBusy(true); notice("");
    try {
      const res = await api<{ username: string; password: string }>("/api/teacher/reset-password", {
        method: "POST", body: JSON.stringify({ studentId: student.id }),
      });
      setResetTarget({ ...student, username: res.username });
      setCredentials([{ username: res.username, password: res.password, name: student.name }]);
      notice(`已重置 ${student.name} 的密码`);
    } catch (e) {
      notice(e instanceof Error ? e.message : "重置失败", true);
    } finally { setBusy(false); }
  }

  async function autoMatch() {
    if (!pkExamId) return;
    setBusy(true); notice("");
    try {
      const res = await api<{ created: number }>("/api/teacher/auto-pk", {
        method: "POST",
        body: JSON.stringify({ examId: pkExamId, type: pkType, subject: pkType === "subject" ? pkSubject : null }),
      });
      notice(`已自动匹配并结算 ${res.created} 场 PK`);
    } catch (e) {
      notice(e instanceof Error ? e.message : "匹配失败", true);
    } finally { setBusy(false); }
  }

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    if (!newExamName.trim()) return;
    setBusy(true); notice("");
    try {
      await api("/api/teacher/exams", { method: "POST", body: JSON.stringify({ name: newExamName.trim() }) });
      setNewExamName("");
      notice("已创建空批次，可用于赛前约定 PK");
      await refresh();
    } catch (e2) {
      notice(e2 instanceof Error ? e2.message : "创建失败", true);
    } finally { setBusy(false); }
  }

  async function createPrePk(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); notice("");
    try {
      await api("/api/pk", {
        method: "POST",
        body: JSON.stringify({
          examId: preExamId,
          challengerId: preA,
          opponentId: preB,
          type: preType,
          subject: preType === "subject" ? preSubject : null,
          mode: "pre",
        }),
      });
      notice("赛前约定已创建，待该批次成绩导入后自动结算");
      await refresh();
    } catch (e2) {
      notice(e2 instanceof Error ? e2.message : "创建失败", true);
    } finally { setBusy(false); }
  }

  function exportCredentials() {
    const lines = ["学号,姓名,初始密码", ...credentials.map((c) => `${c.username},${c.name},${c.password}`)];
    downloadText(`classhltv-passwords-${new Date().toISOString().slice(0, 10)}.csv`, "\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8");
  }

  const publishedExams = data?.exams.filter((e) => e.published) ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">老师后台</h1>
          <p className="text-xs text-slate-400">Excel 导入 · AI 列映射确认 · 榜单发布 · 账号与审计</p>
        </div>
        <button className="btn-ghost !py-1.5 text-xs" onClick={refresh}><RefreshCw size={13} /> 刷新</button>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-white/10 pb-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium sm:text-sm ${tab === t.key ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-500/25" : "text-slate-300 hover:bg-white/10"}`}>
              <Icon size={14} />{t.label}
            </button>
          );
        })}
      </div>

      {msg && <div className="rounded-xl bg-emerald-400/10 border border-emerald-400/30 px-4 py-2.5 text-sm text-emerald-300">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-300">{err}</div>}

      {tab === "import" && (
        <div className="space-y-5">
          <form onSubmit={uploadExcel} className="card space-y-3 p-5">
            <h2 className="font-bold">上传多 Sheet 成绩 Excel（.xlsx）</h2>
            <p className="text-xs text-slate-400">
              AI 只输出列映射 JSON，成绩数值由后端按映射直接读取原始单元格；&gt;4.5 MB 自动走 Vercel Blob 客户端直传。
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="btn-ghost w-full cursor-pointer justify-start">
                  <Upload size={15} /> {file ? `${file.name} (${(file.size / 1024).toFixed(1)} KB)` : "选择 .xlsx 文件"}
                  <input type="file" accept=".xlsx" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </label>
              </div>
              <div><label className="label">考试名称（留空取文件名）</label><input className="input" value={examName} onChange={(e) => setExamName(e.target.value)} /></div>
              <div><label className="label">考试日期</label><input className="input" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} /></div>
            </div>
            <button className="btn-primary" disabled={busy || !file}>上传并创建解析任务</button>
          </form>

          <div className="card p-5">
            <h2 className="font-bold">解析任务（串行队列 · 幂等）</h2>
            {!data?.jobs.length ? (
              <p className="mt-3 text-sm text-slate-400">暂无任务</p>
            ) : (
              <div className="mt-3 divide-y divide-white/5">
                {data.jobs.map((j) => (
                  <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <div className="text-sm font-medium">{j.file_name} <span className="ml-1 text-xs text-slate-400">{j.exam_name || ""}</span></div>
                      <div className="text-xs text-slate-400">{new Date(j.created_at).toLocaleString("zh-CN")} · {j.status}</div>
                      {j.error && <div className="mt-1 text-xs text-rose-400">{j.error}</div>}
                    </div>
                    <div className="flex gap-2">
                      {j.status === "pending" && <button className="btn-gold !py-1.5 text-xs" onClick={() => startParse(j.id)} disabled={busy}><Play size={12} />开始 AI 解析</button>}
                      {j.status === "processing" && <span className="pill bg-amber-400/20 text-amber-200">解析中…</span>}
                      {j.status === "failed" && <button className="btn-ghost !py-1.5 text-xs" onClick={() => startParse(j.id)} disabled={busy}>重新解析</button>}
                      <button className="btn-ghost !py-1.5 text-xs" onClick={() => setActiveJob(j)}>查看映射</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {activeJob && (
            <div className="card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold">列映射与数据校验 · {activeJob.file_name}</h2>
                <span className="pill bg-white/10 text-slate-300">{activeJob.status}</span>
              </div>

              {activeJob.preview_json && (
                <div className="space-y-2 rounded-xl bg-white/5 p-4 text-xs">
                  <div>读取到 <b>{activeJob.preview_json.rows.length}</b> 条成绩单元格 · 识别科目：{activeJob.preview_json.detectedSubjects.join("、") || "无"}</div>
                  {activeJob.preview_json.requireManual && <div className="font-medium text-amber-300">⚠ 置信度低或映射不完整，必须人工核对后确认</div>}
                  {activeJob.preview_json.errors.slice(0, 10).map((e, i) => <div key={i} className="text-rose-300">✗ {e}</div>)}
                  {activeJob.preview_json.warnings.slice(0, 10).map((w, i) => <div key={i} className="text-amber-300">! {w}</div>)}
                  {activeJob.preview_json.errors.length > 10 && <div className="text-rose-300">…另有 {activeJob.preview_json.errors.length - 10} 项错误</div>}
                </div>
              )}

              {activeJob.mapping_json && (
                <>
                  <div>
                    <label className="label">列映射 JSON（可直接编辑做人工映射：sheet/role/headerRow/学号列/姓名列/科目列/rowRange/absentMarks）</label>
                    <textarea className="input min-h-[240px] font-mono text-xs" value={mappingText} onChange={(e) => setMappingText(e.target.value)} />
                  </div>
                  {activeJob.preview_json?.warnings.length ? (
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input type="checkbox" checked={ackWarnings} onChange={(e) => setAckWarnings(e.target.checked)} />
                      已核对总分不一致等 {activeJob.preview_json.warnings.length} 项警告，仍确认入库
                    </label>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-primary" disabled={busy} onClick={() => confirmJob(activeJob.id, false)}>按当前映射确认入库</button>
                    <button className="btn-ghost" disabled={busy} onClick={() => confirmJob(activeJob.id, true)}>保存 JSON 并按人工映射确认</button>
                  </div>
                </>
              )}
              {activeJob.status === "failed" && (
                <p className="text-xs text-slate-400">AI 解析失败可点「重新解析」；连续失败可直接编辑 JSON 做人工映射（GLM 连续失败时降级 glm-4-flash-250414，仍失败转人工）。</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "publish" && (
        <div className="space-y-4">
          {!data?.exams.length ? <div className="card p-8 text-center text-sm text-slate-400">暂无批次</div> : data.exams.map((e) => {
            const boards = (data?.boards ?? []).filter((b) => b.exam_id === e.id);
            return (
              <div key={e.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold">{e.name} {e.published && <span className="pill bg-emerald-400/20 text-emerald-300 ml-1">已发布</span>}</div>
                    <div className="text-xs text-slate-400">{e.exam_date || "无日期"} · {e.score_rows} 条成绩 · {e.snapshot_rows} 份段位快照 · 科目：{e.subjects?.join("、") || "未生成"}</div>
                  </div>
                  <button className={e.published ? "btn-ghost !py-1.5 text-xs" : "btn-gold !py-1.5 text-xs"} disabled={busy}
                    onClick={() => setPublish(e.id, !e.published)}>
                    {e.published ? "撤回全部榜单" : "发布批次与全部榜单"}
                  </button>
                </div>
                {boards.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                    {boards.map((b, i) => (
                      <button key={i} disabled={busy}
                        onClick={() => setPublish(e.id, !b.published, "board", b.board_type, b.subject)}
                        className={`pill ${b.published ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-slate-400"} hover:brightness-95`}>
                        {b.board_type === "total" ? "首富榜" : b.board_type === "subject" ? `单科·${b.subject}` : "PK榜"} · {b.published ? "已发布" : "草稿"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === "students" && (
        <div className="space-y-5">
          <div className="card space-y-3 p-5">
            <h2 className="font-bold">批量导入学生名单（Excel 或 JSON）</h2>
            <p className="text-xs text-slate-400">需含「学号」「姓名」列；系统生成随机初始密码，首次登录强制改密。</p>
            <label className="btn-ghost cursor-pointer">
              <Upload size={14} /> 选择名单 .xlsx
              <input type="file" accept=".xlsx" className="hidden" onChange={(e) => importRoster(e.target.files)} />
            </label>
            {rosterText && (
              <>
                <textarea className="input min-h-[140px] font-mono text-xs" value={rosterText} onChange={(e) => setRosterText(e.target.value)} />
                <button className="btn-primary" disabled={busy} onClick={submitRoster}>确认导入名单</button>
              </>
            )}
          </div>

          {credentials.length > 0 && (
            <div className="card space-y-3 border-amber-400/40 bg-amber-400/10 p-5">
              <h2 className="font-bold">一次性初始密码表（仅显示本次）</h2>
              <div className="max-h-48 overflow-auto text-xs font-mono">
                {credentials.map((c) => <div key={c.username}>{c.username} · {c.name} · <b>{c.password}</b></div>)}
              </div>
              <button className="btn-gold" onClick={exportCredentials}><Download size={14} /> 导出密码表 CSV</button>
            </div>
          )}

          <div className="card p-5">
            <h2 className="font-bold">学生账号（{data?.students.length ?? 0}）</h2>
            <div className="mt-3 max-h-[420px] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white/5 text-left text-xs text-slate-400">
                  <tr><th className="px-3 py-2">学号</th><th className="px-3 py-2">姓名</th><th className="px-3 py-2">昵称</th><th className="px-3 py-2">状态</th><th className="px-3 py-2 text-right">操作</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data?.students.map((s) => (
                    <tr key={s.id}>
                      <td className="px-3 py-2 font-mono text-xs">{s.student_no || s.username}</td>
                      <td className="px-3 py-2">{s.name}</td>
                      <td className="px-3 py-2 text-xs text-slate-400">{s.nickname}</td>
                      <td className="px-3 py-2 text-xs text-slate-400">{s.must_change_password ? "待改密" : s.status}</td>
                      <td className="px-3 py-2 text-right">
                        <button className="btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => resetPassword(s)}>
                          <KeyRound size={12} /> 重置密码
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {resetTarget && <p className="mt-2 text-xs text-slate-400">已为 {resetTarget.name} 生成新密码，见上方密码表。</p>}
          </div>
        </div>
      )}

      {tab === "pk" && (
        <div className="space-y-5">
          <div className="card space-y-3 p-5">
            <h2 className="font-bold">赛后自动匹配（按名次相邻两两配对，即时结算）</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">已发布批次</label>
                <select className="input" value={pkExamId} onChange={(e) => setPkExamId(e.target.value)}>
                  <option value="">选择批次</option>
                  {publishedExams.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">类型</label>
                <select className="input" value={pkType} onChange={(e) => setPkType(e.target.value as any)}>
                  <option value="total">总分 PK</option>
                  <option value="subject">单科 PK</option>
                </select>
              </div>
              {pkType === "subject" && (
                <div>
                  <label className="label">科目</label>
                  <select className="input" value={pkSubject} onChange={(e) => setPkSubject(e.target.value)}>
                    <option value="">选择科目</option>
                    {(publishedExams.find((e) => e.id === pkExamId)?.subjects ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              )}
            </div>
            <button className="btn-primary" disabled={busy || !pkExamId} onClick={autoMatch}><Swords size={14} /> 生成自动匹配对战</button>
          </div>

          <div className="card space-y-3 p-5">
            <h2 className="font-bold">赛前约定（待成绩导入后自动结算）</h2>
            <form onSubmit={createExam} className="flex flex-wrap gap-2">
              <input className="input !w-auto flex-1" placeholder="新建未发布考试批次名称，如：期中考试" value={newExamName} onChange={(e) => setNewExamName(e.target.value)} />
              <button className="btn-ghost" disabled={busy}>创建空批次</button>
            </form>
            <form onSubmit={createPrePk} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">目标批次（未发布）</label>
                <select className="input" value={preExamId} onChange={(e) => setPreExamId(e.target.value)} required>
                  <option value="">选择批次</option>
                  {(data?.exams ?? []).filter((e) => !e.published).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">类型</label>
                <select className="input" value={preType} onChange={(e) => setPreType(e.target.value as any)}>
                  <option value="total">总分 PK</option>
                  <option value="subject">单科 PK</option>
                </select>
              </div>
              {preType === "subject" && (
                <div>
                  <label className="label">科目</label>
                  <input className="input" value={preSubject} onChange={(e) => setPreSubject(e.target.value)} placeholder="如：数学" required />
                </div>
              )}
              <div>
                <label className="label">发起方</label>
                <select className="input" value={preA} onChange={(e) => setPreA(e.target.value)} required>
                  <option value="">选择学生</option>
                  {(data?.students ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}({s.student_no})</option>)}
                </select>
              </div>
              <div>
                <label className="label">应战方</label>
                <select className="input" value={preB} onChange={(e) => setPreB(e.target.value)} required>
                  <option value="">选择学生</option>
                  {(data?.students ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}({s.student_no})</option>)}
                </select>
              </div>
              <div className="flex items-end"><button className="btn-gold w-full" disabled={busy}>创建约定</button></div>
            </form>
            {(data?.pendingPk.length ?? 0) > 0 && (
              <div className="border-t border-white/10 pt-3 text-xs">
                <div className="font-semibold">待结算（{data?.pendingPk.length}）</div>
                {data?.pendingPk.map((p: any) => (
                  <div key={p.id} className="py-1.5 text-slate-400">
                    {p.exam_name} · {p.challenger_name} vs {p.opponent_name} · {p.type === "total" ? "总分" : p.subject}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="space-y-5">
          <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="font-bold">数据冷备份</h2>
              <p className="text-xs text-slate-400">每学期结束导出成绩与段位快照，不把 Neon PITR 当唯一备份</p>
            </div>
            <a className="btn-gold" href="/api/teacher/backup"><Download size={14} /> 导出成绩 CSV</a>
          </div>
          <div className="card p-5">
            <h2 className="font-bold">审计日志</h2>
            <div className="mt-3 max-h-[480px] overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white/5 text-left text-slate-400">
                  <tr><th className="px-3 py-2">时间</th><th className="px-3 py-2">操作人</th><th className="px-3 py-2">动作</th><th className="px-3 py-2">对象</th><th className="px-3 py-2">结果</th><th className="px-3 py-2">备注</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data?.audits.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 whitespace-nowrap">{new Date(a.created_at).toLocaleString("zh-CN")}</td>
                      <td className="px-3 py-2">{a.actor_name || "system"}</td>
                      <td className="px-3 py-2 font-mono">{a.action}</td>
                      <td className="px-3 py-2">{a.target}</td>
                      <td className="px-3 py-2">{a.result}</td>
                      <td className="px-3 py-2 text-slate-400">{a.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

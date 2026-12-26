"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Flame, Swords, Zap } from "lucide-react";
import { api } from "@/lib/client";
import { TierBadge } from "@/components/TierBadge";
import type { SessionUser } from "@/lib/auth";

interface Exam { id: string; name: string; exam_date: string | null; subjects: string[] }
interface Battle {
  id: string; challengerId: string; opponentId: string; challenger: string; opponent: string;
  challengerTier: string | null; opponentTier: string | null;
  type: string; subject: string | null; challengerScore: number | null; opponentScore: number | null;
  diff: number | null; tierDiff: number | null; result: string; upset: boolean; mode: string;
}
interface Stats { win: number; draw: number; lose: number; total: number; winRate: number; streak: number; upsets: number }

export default function PkPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [examId, setExamId] = useState("");
  const [battles, setBattles] = useState<Battle[]>([]);
  const [myStats, setMyStats] = useState<Stats | null>(null);
  const [me, setMe] = useState<SessionUser | null>(null);
  const [students, setStudents] = useState<{ studentId: string; nickname: string }[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [opponentId, setOpponentId] = useState("");
  const [type, setType] = useState<"total" | "subject">("total");
  const [subject, setSubject] = useState("");
  const [mode, setMode] = useState<"post" | "pre">("post");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ exams: Exam[] }>("/api/exams").then((d) => setExams(d.exams)).catch(() => {});
    api<{ user: SessionUser | null }>("/api/auth/me").then((d) => setMe(d.user)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!examId) return;
    setMsg("");
    api<{ battles: Battle[]; myStats: Stats | null }>(`/api/pk?examId=${examId}`)
      .then((d) => { setBattles(d.battles); setMyStats(d.myStats); })
      .catch(() => {});
    api<{ data: { entries: { studentId: string; nickname: string }[] } | null }>(
      `/api/rankings?examId=${examId}&board=total`,
    ).then((d) => setStudents(d.data?.entries ?? [])).catch(() => {});
  }, [examId]);

  async function createPk(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    setBusy(true);
    setMsg("");
    try {
      const d = await api<{ status: string; result: string | null }>("/api/pk", {
        method: "POST",
        body: JSON.stringify({
          examId,
          challengerId: me.id,
          opponentId,
          type,
          subject: type === "subject" ? subject : null,
          mode,
        }),
      });
      setMsg(d.status === "pending" ? "已发起赛前约定，待成绩导入后自动结算" : `PK 已自动结算：${d.result}`);
      setShowForm(false);
      const refreshed = await api<{ battles: Battle[]; myStats: Stats | null }>(`/api/pk?examId=${examId}`);
      setBattles(refreshed.battles);
      setMyStats(refreshed.myStats);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "发起失败");
    } finally {
      setBusy(false);
    }
  }

  const currentExam = exams.find((e) => e.id === examId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">PK 竞技场</h1>
          <p className="text-xs text-slate-400">胜负由成绩自动判定，同分判平，段位不决定胜负</p>
        </div>
        <div className="flex gap-2">
          <select className="input !w-auto" value={examId} onChange={(e) => setExamId(e.target.value)}>
            <option value="">选择考试批次</option>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          {me && examId && (
            <button className="btn-gold" onClick={() => setShowForm(!showForm)}><Swords size={15} />发起 PK</button>
          )}
        </div>
      </div>

      {myStats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ["战绩", `${myStats.win}胜 ${myStats.draw}平 ${myStats.lose}负`],
            ["胜率", `${myStats.winRate}%`],
            ["当前连胜", `${myStats.streak}`],
            ["以下克上", `${myStats.upsets}`],
            ["总场次", `${myStats.total}`],
          ].map(([k, v]) => (
            <div key={k} className="card p-4">
              <div className="text-xs text-slate-400">{k}</div>
              <div className="mt-1 text-lg font-bold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <form onSubmit={createPk} className="card space-y-3 p-5">
          <h2 className="font-bold">发起 1v1 PK</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">对手</label>
              <select className="input" value={opponentId} onChange={(e) => setOpponentId(e.target.value)} required>
                <option value="">选择对手</option>
                {students.filter((s) => s.studentId !== me?.id).map((s) => (
                  <option key={s.studentId} value={s.studentId}>{s.nickname}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">PK 类型</label>
              <select className="input" value={type} onChange={(e) => setType(e.target.value as any)}>
                <option value="total">总分 PK</option>
                <option value="subject">单科 PK</option>
              </select>
            </div>
            {type === "subject" && (
              <div>
                <label className="label">科目</label>
                <select className="input" value={subject} onChange={(e) => setSubject(e.target.value)} required>
                  <option value="">选择科目</option>
                  {(currentExam?.subjects ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="label">模式</label>
              <select className="input" value={mode} onChange={(e) => setMode(e.target.value as any)}>
                <option value="post">赛后对比（即时出结果）</option>
                <option value="pre">赛前约定（待结算）</option>
              </select>
            </div>
          </div>
          <button className="btn-primary" disabled={busy}>{busy ? "提交中…" : "确认发起"}</button>
        </form>
      )}

      {msg && <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 px-4 py-2.5 text-sm text-amber-200">{msg}</div>}

      <div className="card overflow-hidden">
        {!examId ? (
          <p className="p-8 text-center text-sm text-slate-400">请先选择考试批次</p>
        ) : battles.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400">暂无已结算的 PK 对战</p>
        ) : (
          <div className="divide-y divide-white/5">
            {battles.map((b) => {
              const isChallenger = me?.id === b.challengerId;
              const myResult = b.result === "draw" ? "draw" : (isChallenger ? b.result : b.result === "win" ? "lose" : "win");
              return (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="text-right min-w-[90px]">
                      <Link href={`/students/${b.challengerId}`} className="text-sm font-semibold hover:text-amber-300">
                        {b.challenger}
                      </Link>
                      <div className="mt-0.5"><TierBadge tier={b.challengerTier as any} /></div>
                    </div>
                    <div className="rounded-lg bg-white/10 px-2 py-1 text-xs font-bold text-slate-400">VS</div>
                    <div className="min-w-[90px]">
                      <Link href={`/students/${b.opponentId}`} className="text-sm font-semibold hover:text-amber-300">
                        {b.opponent}
                      </Link>
                      <div className="mt-0.5"><TierBadge tier={b.opponentTier as any} /></div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="text-xs text-slate-400">{b.type === "total" ? "总分" : b.subject}</span>
                    <span className="tabular-nums font-medium">{b.challengerScore} : {b.opponentScore}</span>
                    <span className={`pill ${myResult === "win" ? "bg-emerald-400/20 text-emerald-300" : myResult === "lose" ? "bg-rose-400/20 text-rose-300" : "bg-white/10 text-slate-300"}`}>
                      {myResult === "win" ? "胜" : myResult === "lose" ? "负" : "平"}
                    </span>
                    {b.upset && <span className="pill bg-amber-400/20 text-amber-200"><Zap size={11} /> 以下克上</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="text-center text-xs text-slate-400"><Flame size={12} className="mr-1 inline" />战绩与连胜统计见「我的主页」</p>
    </div>
  );
}

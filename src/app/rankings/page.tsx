"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Medal, Trophy } from "lucide-react";
import { api } from "@/lib/client";
import { TierBadge } from "@/components/TierBadge";
import type { SessionUser } from "@/lib/auth";

interface Exam {
  id: string;
  name: string;
  exam_date: string | null;
  subjects: string[];
}
interface Entry {
  studentId: string;
  name: string;
  nickname: string;
  studentNoMasked: string;
  className: string;
  avatarUrl: string | null;
  score: number | null;
  rank: number | null;
  tier: string | null;
  absent: boolean;
}

export default function RankingsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [examId, setExamId] = useState("");
  const [board, setBoard] = useState<"total" | "subject">("total");
  const [subject, setSubject] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [examName, setExamName] = useState("");
  const [me, setMe] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("board") === "subject") setBoard("subject");
    api<{ exams: Exam[] }>("/api/exams").then((d) => setExams(d.exams)).catch(() => {});
    api<{ user: SessionUser | null }>("/api/auth/me").then((d) => setMe(d.user)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!examId) return;
    setLoading(true);
    const q = new URLSearchParams({ examId, board });
    if (board === "subject") q.set("subject", subject);
    api<{ data: { examName: string; entries: Entry[] } | null }>(`/api/rankings?${q}`)
      .then((d) => {
        setEntries(d.data?.entries ?? []);
        setExamName(d.data?.examName ?? "");
      })
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [examId, board, subject]);

  const currentExam = exams.find((e) => e.id === examId);
  const subjects = currentExam?.subjects ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">福布斯榜</h1>
          <p className="text-xs text-slate-400">{examName || "选择已发布考试批次"} · 同分并列，下一名次顺延</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className="input !w-auto" value={examId} onChange={(e) => { setExamId(e.target.value); setSubject(""); }}>
            <option value="">选择考试批次</option>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.name}{e.exam_date ? ` (${e.exam_date})` : ""}</option>)}
          </select>
          <div className="flex rounded-xl border border-white/10 bg-white/[0.06] p-0.5">
            <button onClick={() => setBoard("total")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${board === "total" ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-500/25" : "text-slate-300"}`}>
              <Trophy size={13} className="mr-1 inline" />首富榜
            </button>
            <button onClick={() => setBoard("subject")} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${board === "subject" ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-500/25" : "text-slate-300"}`}>
              <Medal size={13} className="mr-1 inline" />单科首富榜
            </button>
          </div>
          {board === "subject" && subjects.length > 0 && (
            <select className="input !w-auto" value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="">选择科目</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">加载中…</p>
        ) : !examId ? (
          <p className="p-8 text-center text-sm text-slate-400">请先选择考试批次</p>
        ) : board === "subject" && !subject ? (
          <p className="p-8 text-center text-sm text-slate-400">请选择科目</p>
        ) : entries.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400">暂无已发布榜单数据</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white/5 text-left text-xs text-slate-400">
                <tr>
                  <th className="px-4 py-3 w-16">名次</th>
                  <th className="px-4 py-3">学生</th>
                  <th className="px-4 py-3">段位</th>
                  <th className="px-4 py-3 text-right">{board === "total" ? "总分" : subject}</th>
                  <th className="px-4 py-3 text-right hidden sm:table-cell">学号</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {entries.map((e) => {
                  const isMe = me?.id === e.studentId;
                  return (
                    <tr key={e.studentId} className={isMe ? "bg-amber-400/15" : "hover:bg-white/5"}>
                      <td className="px-4 py-3 font-bold tabular-nums">
                        {e.rank && e.rank <= 3 ? (
                          <span className={e.rank === 1 ? "text-amber-400" : "text-slate-200"}>
                            {["🥇", "🥈", "🥉"][e.rank - 1]} {e.rank}
                          </span>
                        ) : e.rank ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Link href={`/students/${e.studentId}`} className="flex items-center gap-2 font-medium hover:text-amber-300">
                          <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-xs font-bold">
                            {e.avatarUrl ? <img src={e.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" /> : (e.nickname || e.name).slice(0, 1)}
                          </span>
                          <span>{e.nickname || e.name}{isMe && <span className="ml-1 text-[10px] text-amber-300">(我)</span>}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3"><TierBadge tier={e.tier as any} /></td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{e.absent ? "缺考" : e.score}</td>
                      <td className="px-4 py-3 text-right text-xs text-slate-400 hidden sm:table-cell">{e.studentNoMasked}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Crown, Medal, Trophy } from "lucide-react";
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
  total?: number | null;
  average?: number | null;
  subjectCount?: number;
}

const PLACE_STYLES = {
  1: {
    ribbon: "from-amber-200 via-amber-400 to-orange-500 text-slate-950 shadow-amber-500/40",
    card: "border-amber-400/50 bg-gradient-to-b from-amber-400/[0.18] via-white/[0.06] to-white/[0.02] shadow-[0_0_55px_-12px_rgba(251,191,36,0.65)] md:-mt-8 md:pb-8",
    ring: "ring-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.55)]",
    icon: "text-amber-300",
    value: "text-2xl",
    name: "text-lg",
    avatar: "h-20 w-20 text-2xl",
    order: "order-1 md:order-2",
  },
  2: {
    ribbon: "from-slate-100 via-slate-300 to-slate-400 text-slate-900 shadow-slate-400/30",
    card: "border-white/15 bg-gradient-to-b from-white/[0.1] via-white/[0.04] to-white/[0.015] md:mt-4",
    ring: "ring-slate-300/80",
    icon: "text-slate-200",
    value: "text-xl",
    name: "text-base",
    avatar: "h-16 w-16 text-xl",
    order: "order-2 md:order-1",
  },
  3: {
    ribbon: "from-orange-200 via-orange-400 to-amber-700 text-amber-950 shadow-orange-500/30",
    card: "border-orange-400/35 bg-gradient-to-b from-orange-400/[0.14] via-white/[0.04] to-white/[0.015] md:mt-6",
    ring: "ring-orange-300/80",
    icon: "text-orange-300",
    value: "text-xl",
    name: "text-base",
    avatar: "h-16 w-16 text-xl",
    order: "order-3 md:order-3",
  },
} as const;

function fmt(v: number | null | undefined, fallback = "—") {
  if (v === null || v === undefined) return fallback;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function PodiumCard({
  entry,
  place,
  isMe,
  board,
  subject,
}: {
  entry: Entry;
  place: 1 | 2 | 3;
  isMe: boolean;
  board: "total" | "subject";
  subject: string;
}) {
  const s = PLACE_STYLES[place];
  const displayName = entry.nickname || entry.name;
  const stats: [string, string | number][] =
    board === "total"
      ? [
          ["总分", fmt(entry.score ?? entry.total)],
          ["均分", fmt(entry.average)],
          ["科目", entry.subjectCount ?? "—"],
        ]
      : [
          ["分数", fmt(entry.score)],
          ["总分", fmt(entry.total)],
          ["均分", fmt(entry.average)],
        ];

  return (
    <div className={`relative ${s.order}`}>
      {/* 名次横幅 */}
      <div className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-1/2 md:left-5 md:translate-x-0">
        <span
          className={`inline-flex -skew-x-12 items-center gap-1.5 rounded-[4px] bg-gradient-to-r px-3.5 py-1 text-[11px] font-black tracking-[0.18em] shadow-lg ${s.ribbon}`}
        >
          <span className="inline-flex skew-x-12 items-center gap-1">
            {place === 1 ? <Crown size={12} /> : <Medal size={12} />}
            TOP {place}
          </span>
        </span>
      </div>

      <Link
        href={`/students/${entry.studentId}`}
        className={`group relative block overflow-hidden rounded-2xl border px-4 pb-5 pt-9 text-center backdrop-blur-xl transition-transform duration-300 hover:-translate-y-1 sm:px-5 ${s.card} ${
          isMe ? "ring-1 ring-amber-300/70" : ""
        }`}
      >
        {/* 顶部光晕 */}
        <div
          className={`pointer-events-none absolute -top-16 left-1/2 h-32 w-40 -translate-x-1/2 rounded-full blur-2xl ${
            place === 1 ? "bg-amber-400/25" : place === 2 ? "bg-slate-200/10" : "bg-orange-400/15"
          }`}
        />

        <div className="relative flex flex-col items-center gap-2">
          <div
            className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600 font-black text-white ring-2 ${s.ring} ${s.avatar}`}
          >
            {entry.avatarUrl ? (
              <img src={entry.avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              displayName.slice(0, 1)
            )}
            {place === 1 && (
              <span className="absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950 shadow-md">
                <Crown size={13} />
              </span>
            )}
          </div>

          <div className="min-w-0 max-w-full">
            <p className={`truncate font-extrabold tracking-tight text-white ${s.name}`}>
              {displayName}
              {isMe && <span className="ml-1 align-middle text-[10px] font-bold text-amber-300">(我)</span>}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {board === "subject" && subject ? subject : entry.className || "本班"}
            </p>
          </div>

          <TierBadge tier={entry.tier as any} />
        </div>

        {/* 三项核心数据（对应战绩面板 RATING / RWS / ADR 的位置） */}
        <div className="relative mt-4 grid grid-cols-3 gap-1 border-t border-white/10 pt-3.5">
          {stats.map(([label, value], i) => (
            <div key={label} className={i > 0 ? "border-l border-white/10" : ""}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">{label}</p>
              <p className={`mt-1 font-black tabular-nums text-white ${s.value}`}>{value}</p>
            </div>
          ))}
        </div>
      </Link>
    </div>
  );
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

  // 领奖台：取前 3 名（同分并列时按接口排序取前 3 个），其余进表格
  const podium = entries.slice(0, 3);
  const podiumIds = new Set(podium.map((p) => p.studentId));
  const rest = entries.filter((e) => !podiumIds.has(e.studentId));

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

      {loading ? (
        <div className="card p-8 text-center text-sm text-slate-400">加载中…</div>
      ) : !examId ? (
        <div className="card p-8 text-center text-sm text-slate-400">请先选择考试批次</div>
      ) : board === "subject" && !subject ? (
        <div className="card p-8 text-center text-sm text-slate-400">请选择科目</div>
      ) : entries.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-400">暂无已发布榜单数据</div>
      ) : (
        <>
          {/* 电竞战绩风 TOP 3 领奖台 */}
          <section className="hero-panel relative overflow-hidden rounded-3xl border border-white/10 px-3 pb-6 pt-8 shadow-card sm:px-6 sm:pt-10">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />
            <div className="mx-auto grid max-w-4xl grid-cols-1 items-end gap-4 pt-4 md:grid-cols-3 md:gap-5">
              {podium.length >= 2 && (
                <PodiumCard entry={podium[1]} place={2} isMe={me?.id === podium[1].studentId} board={board} subject={subject} />
              )}
              {podium.length >= 1 && (
                <PodiumCard entry={podium[0]} place={1} isMe={me?.id === podium[0].studentId} board={board} subject={subject} />
              )}
              {podium.length >= 3 && (
                <PodiumCard entry={podium[2]} place={3} isMe={me?.id === podium[2].studentId} board={board} subject={subject} />
              )}
            </div>
          </section>

          {/* 其余名次 */}
          {rest.length > 0 && (
            <div className="card overflow-hidden">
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
                    {rest.map((e) => {
                      const isMe = me?.id === e.studentId;
                      return (
                        <tr key={e.studentId} className={isMe ? "bg-amber-400/15" : "hover:bg-white/5"}>
                          <td className="px-4 py-3 font-bold tabular-nums text-slate-300">{e.rank ?? "—"}</td>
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
            </div>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { Award, Crown, History, Lock, Settings, Swords, TrendingUp } from "lucide-react";
import { TierBadge } from "@/components/TierBadge";
import type { ProfileData } from "@/lib/profile-service";

export function ProfileView({ profile }: { profile: ProfileData }) {
  if (profile.blocked) {
    return (
      <div className="card mx-auto max-w-md p-10 text-center">
        <Lock className="mx-auto text-slate-400" size={28} />
        <h1 className="mt-3 text-lg font-bold">该同学未开放主页</h1>
        <p className="mt-1 text-sm text-slate-500">隐私设置由本人管理，可稍后再来。</p>
      </div>
    );
  }

  const shownSubjects = profile.subjects.filter((s) => s.score !== null || s.tier !== null || s.rank !== null);
  const best = [...shownSubjects].filter((s) => s.rank !== null).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))[0];
  const isStaff = false;

  return (
    <div className="space-y-5">
      {/* 顶部个人卡片 */}
      <section className="card relative overflow-hidden p-6">
        <div className="absolute right-0 top-0 h-28 w-28 rounded-bl-full bg-gradient-to-br from-amber-100 to-transparent" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-slate-800 to-amber-700 text-2xl font-bold text-white overflow-hidden">
            {profile.avatarUrl ? <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" /> : profile.displayName.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold">{profile.displayName}</h1>
              {profile.totalTier === "魔王S" && <span className="pill bg-amber-100 text-amber-800"><Crown size={12} /> 魔王S</span>}
              {profile.isSelf && <Link href="/settings" className="btn-ghost !px-2.5 !py-1 text-xs"><Settings size={12} /> 隐私设置</Link>}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>{profile.className}</span>
              {profile.studentNoMasked && <span>学号 {profile.studentNoMasked}</span>}
              {profile.realName && <span>姓名 {profile.realName}</span>}
              {profile.currentExam && <span>当前批次：{profile.currentExam.name}</span>}
            </div>
            {profile.signature && <p className="mt-2 text-sm text-slate-600">「{profile.signature}」</p>}
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">总分段位</div>
            <div className="mt-1"><TierBadge tier={profile.totalTier} size="lg" /></div>
          </div>
        </div>
      </section>

      {/* 核心数据 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="总分" value={profile.totalScore ?? "—"} />
        <Stat label="总分排名" value={profile.totalRank ? `第 ${profile.totalRank} 名` : "—"} />
        <Stat label="单科最高" value={best ? `${best.subject}${best.rank === 1 ? " 🥇" : ""}` : "—"} />
        <Stat label="PK 战绩" value={profile.pkStats ? `${profile.pkStats.win}胜 ${profile.pkStats.lose}负` : "未公开"} />
      </div>

      {!profile.isSelf && !isStaff && (
        <p className="rounded-xl bg-slate-100 px-4 py-2 text-xs text-slate-500">
          访客视角：仅展示本人允许公开的信息；完整学号、各科分数与明细由本人自主控制。
        </p>
      )}

      {/* 我的成绩 */}
      {shownSubjects.length > 0 && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><Award size={17} className="text-amber-600" /> 成绩与单科段位</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {shownSubjects.map((s) => (
              <div key={s.subject} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5">
                <div>
                  <div className="text-sm font-medium">{s.subject}</div>
                  <div className="text-[11px] text-slate-400">{s.rank ? `第 ${s.rank} 名` : "暂无排名"}</div>
                </div>
                <div className="flex items-center gap-2">
                  {s.score !== null && <span className="font-bold tabular-nums">{s.absent ? "缺考" : s.score}</span>}
                  <TierBadge tier={s.tier} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {profile.comparison && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><TrendingUp size={17} className="text-blue-600" /> 平均分对比</h2>
          <p className="mt-2 text-sm text-slate-600">
            班级均分 <b>{profile.comparison.averageScore}</b>（{profile.comparison.classSize} 人）· 与均分差{" "}
            <b className={profile.comparison.diff !== null && profile.comparison.diff >= 0 ? "text-rose-600" : "text-emerald-600"}>
              {profile.comparison.diff === null ? "—" : (profile.comparison.diff >= 0 ? `+${profile.comparison.diff}` : profile.comparison.diff)}
            </b>
          </p>
        </section>
      )}

      {/* PK 战绩与明细 */}
      {profile.pkStats && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><Swords size={17} className="text-rose-600" /> PK 战绩</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="胜 / 平 / 负" value={`${profile.pkStats.win} / ${profile.pkStats.draw} / ${profile.pkStats.lose}`} />
            <Stat label="胜率" value={`${profile.pkStats.winRate}%`} />
            <Stat label="连胜" value={`${profile.pkStats.streak}`} />
            <Stat label="以下克上" value={`${profile.pkStats.upsets}`} />
          </div>
          {profile.pkBattles.length > 0 && (
            <div className="mt-4 divide-y divide-slate-100 text-sm">
              {profile.pkBattles.map((b: any) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-slate-600">{String(b.examName)} · vs <b>{String(b.opponent)}</b> · {b.type === "total" ? "总分" : String(b.subject)}</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">{b.myScore} : {b.foeScore}</span>
                    <span className={`pill ${b.result === "win" ? "bg-emerald-100 text-emerald-700" : b.result === "lose" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
                      {b.result === "win" ? "胜" : b.result === "lose" ? "负" : "平"}
                    </span>
                    {b.upset && <span className="pill bg-amber-100 text-amber-800">⚡ 以下克上</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 历史趋势 */}
      {profile.history.length > 0 && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><History size={17} className="text-slate-600" /> 历史趋势</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-400"><tr><th className="py-2">考试</th><th className="py-2">总分</th><th className="py-2">排名</th><th className="py-2">段位</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {profile.history.map((h) => (
                  <tr key={h.examId}>
                    <td className="py-2.5 font-medium">{h.examName}</td>
                    <td className="py-2.5 tabular-nums">{h.totalScore ?? "缺考"}</td>
                    <td className="py-2.5 tabular-nums">{h.totalRank ? `第 ${h.totalRank} 名` : "—"}</td>
                    <td className="py-2.5"><TierBadge tier={h.totalTier} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 荣誉墙 */}
      {profile.honors.length > 0 && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><Crown size={17} className="text-amber-600" /> 荣誉墙</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {profile.honors.map((h) => (
              <div key={h.title} className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2">
                <div className="text-sm font-semibold">{h.icon} {h.title}</div>
                <div className="text-[11px] text-amber-800/80">{h.detail}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="mt-1 text-base font-bold tabular-nums sm:text-lg">{value}</div>
    </div>
  );
}

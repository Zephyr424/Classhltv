"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Crown, Medal, Swords, Trophy } from "lucide-react";
import { api } from "@/lib/client";
import { TierBadge } from "@/components/TierBadge";
import { TIERS } from "@/lib/ranks";

interface Exam {
  id: string;
  name: string;
  exam_date: string | null;
  subjects: string[];
  published_at: string | null;
}

export default function HomePage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ exams: Exam[] }>("/api/exams")
      .then((d) => setExams(d.exams))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const latest = exams[0];

  return (
    <div className="space-y-6">
      <section className="hero-panel relative overflow-hidden rounded-3xl border border-white/10 px-6 py-9 text-white shadow-card sm:px-10 sm:py-12">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-amber-400/25 blur-3xl animate-float-glow" />
        <div className="absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-fuchsia-500/25 blur-3xl animate-float-glow" />
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/70 to-transparent" />
        <div className="relative">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-xs text-amber-200">
            <Crown size={13} /> FORBES OF THE CLASS
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
            <span className="text-glow">班级成绩「福布斯榜」</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-300">
            首富榜 · 单科首富榜 · PK 竞技场。五档段位，成绩说话，段位不决定胜负。
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/rankings" className="btn-gold !px-5">查看首富榜 <ArrowRight size={15} /></Link>
            <Link href="/pk" className="btn border border-white/20 bg-white/10 text-white hover:bg-white/15">进入 PK 榜</Link>
            <Link href="/me" className="btn border border-white/20 bg-white/10 text-white hover:bg-white/15">我的主页</Link>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <Link href="/rankings" className="card p-5 transition hover:-translate-y-0.5 hover:border-amber-400/60">
          <Trophy className="text-amber-400" size={22} />
          <h2 className="mt-3 font-bold">首富榜</h2>
          <p className="mt-1 text-xs text-slate-400">总分排名，同分并列名次顺延</p>
        </Link>
        <Link href="/rankings?board=subject" className="card p-5 transition hover:-translate-y-0.5 hover:border-amber-400/60">
          <Medal className="text-cyan-400" size={22} />
          <h2 className="mt-3 font-bold">单科首富榜</h2>
          <p className="mt-1 text-xs text-slate-400">切换科目，查看单科段位</p>
        </Link>
        <Link href="/pk" className="card p-5 transition hover:-translate-y-0.5 hover:border-amber-400/60">
          <Swords className="text-rose-400" size={22} />
          <h2 className="mt-3 font-bold">PK 榜</h2>
          <p className="mt-1 text-xs text-slate-400">1v1 自动结算，以下克上有标记</p>
        </Link>
      </div>

      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">已发布考试批次</h2>
          <span className="text-xs text-slate-400">仅展示老师已发布的批次</span>
        </div>
        {loading ? (
          <p className="mt-4 text-sm text-slate-400">加载中…</p>
        ) : exams.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">暂无已发布批次，等待老师导入并发布成绩。</p>
        ) : (
          <div className="mt-4 divide-y divide-white/5">
            {exams.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <div className="font-medium">{e.name}</div>
                  <div className="text-xs text-slate-400">
                    {e.exam_date || "未设日期"} · {e.subjects?.length || 0} 个科目
                  </div>
                </div>
                <Link href={`/rankings?examId=${e.id}`} className="btn-ghost !px-3 !py-1.5 text-xs">
                  查看榜单 <ArrowRight size={13} />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-bold">段位体系（按有效人数动态比例）</h2>
        <p className="mt-1 text-xs text-slate-400">47 人基准：魔王S 为总分第 1–3 名；缺考暂无段位；同分并列跨段位整组归入较高段位。</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {[...TIERS].reverse().map((t) => <TierBadge key={t} tier={t} size="lg" />)}
        </div>
      </section>
    </div>
  );
}

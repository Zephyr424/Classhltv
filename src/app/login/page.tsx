"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Crown, Eye, EyeOff, LockKeyhole, Sparkles, User } from "lucide-react";
import { api } from "@/lib/client";

export default function LoginPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const d = await api<{ mustChangePassword: boolean }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ name, password }),
      });
      router.push(d.mustChangePassword ? "/settings?force=1" : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative mx-auto max-w-md pt-8 pb-4">
      <div className="pointer-events-none absolute -left-16 top-10 h-52 w-52 rounded-full bg-fuchsia-500/25 blur-3xl animate-float-glow" />
      <div className="pointer-events-none absolute -right-12 top-40 h-44 w-44 rounded-full bg-amber-400/20 blur-3xl animate-float-glow" />

      <div className="card relative overflow-hidden p-7 sm:p-8">
        <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400" />
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-amber-300 via-orange-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-500/30">
            <Crown size={22} />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              <span className="text-glow">classhltv</span>
            </h1>
            <p className="text-xs text-slate-400">班级成绩福布斯榜 · 输入名字登录</p>
          </div>
        </div>

        <form onSubmit={submit} className="mt-7 space-y-4">
          <div>
            <label className="label">名字</label>
            <div className="relative">
              <User size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                className="input !pl-9"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="输入姓名 / 昵称"
                required
                autoFocus
                autoComplete="username"
              />
            </div>
          </div>
          <div>
            <label className="label">密码</label>
            <div className="relative">
              <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                className="input !pl-9 !pr-10"
                type={showPwd ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入密码"
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-amber-300"
                aria-label="切换密码显示"
              >
                {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>
          )}
          <button className="btn-gold w-full !py-2.5" disabled={busy}>
            <Sparkles size={15} /> {busy ? "登录中…" : "进入福布斯榜"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          老师也可输入「班主任」或账号名登录 · 忘记密码请联系班主任重置
        </p>
      </div>
    </div>
  );
}

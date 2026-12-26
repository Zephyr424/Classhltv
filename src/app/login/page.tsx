"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Crown } from "lucide-react";
import { api } from "@/lib/client";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const d = await api<{ mustChangePassword: boolean }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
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
    <div className="mx-auto max-w-sm pt-10">
      <div className="card p-7">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-yellow-600 text-white">
            <Crown size={18} />
          </span>
          <div>
            <h1 className="text-lg font-bold">登录 classhltv</h1>
            <p className="text-xs text-slate-400">学号 / 老师账号登录</p>
          </div>
        </div>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="label">账号（学号）</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          </div>
          <div>
            <label className="label">密码</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? "登录中…" : "登录"}</button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-400">忘记密码请联系班主任后台重置</p>
      </div>
    </div>
  );
}

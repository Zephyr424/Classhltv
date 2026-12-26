"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { upload } from "@vercel/blob/client";
import { api } from "@/lib/client";
import type { SessionUser } from "@/lib/auth";
import type { PrivacySettings } from "@/lib/profile-service";

const PRIVACY_ITEMS: { key: keyof PrivacySettings; label: string; desc: string }[] = [
  { key: "allow_profile", label: "允许同学查看我的主页", desc: "关闭后访客无法进入，本人仍可查看" },
  { key: "show_total_tier", label: "显示总分段位", desc: "默认公开" },
  { key: "show_total_rank", label: "显示总分排名", desc: "默认公开" },
  { key: "show_total_score", label: "显示总分具体分数", desc: "默认不公开" },
  { key: "show_subject_scores", label: "显示各科具体分数", desc: "默认不公开" },
  { key: "show_subject_tiers", label: "显示各科段位与单科排名", desc: "默认不公开" },
  { key: "show_pk_summary", label: "显示 PK 摘要（胜平负/胜率）", desc: "默认公开" },
  { key: "show_pk_detail", label: "显示 PK 明细", desc: "默认不公开" },
  { key: "show_history", label: "显示历史趋势", desc: "默认不公开" },
  { key: "show_honors", label: "显示荣誉墙", desc: "默认公开" },
  { key: "show_comparison", label: "显示平均分对比与分差", desc: "默认不公开" },
];

export default function SettingsPage() {
  const router = useRouter();
  const [force, setForce] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [nickname, setNickname] = useState("");
  const [signature, setSignature] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForce(new URLSearchParams(window.location.search).get("force") === "1");
    api<{ user: SessionUser | null }>("/api/auth/me").then((d) => {
      setUser(d.user);
      setNickname(d.user?.nickname || "");
      setSignature(d.user?.signature || "");
    }).catch(() => {});
    api<{ profile: { privacy: PrivacySettings } }>("/api/me")
      .then((d) => setPrivacy(d.profile?.privacy ?? null))
      .catch(() => {});
  }, []);

  async function toggle(key: keyof PrivacySettings, value: boolean) {
    setPrivacy((p) => (p ? { ...p, [key]: value } : p));
    setErr("");
    try {
      await api("/api/privacy", { method: "PATCH", body: JSON.stringify({ [key]: value }) });
      setMsg("已保存");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存失败");
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setMsg("");
    setBusy(true);
    try {
      await api("/api/profile", { method: "PATCH", body: JSON.stringify({ nickname, signature }) });
      setMsg("个人资料已保存");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存失败");
    } finally { setBusy(false); }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setMsg("");
    setBusy(true);
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      setOldPassword(""); setNewPassword("");
      setMsg("密码已修改");
      if (user?.must_change_password) {
        setUser({ ...user, must_change_password: false });
        router.refresh();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "修改失败");
    } finally { setBusy(false); }
  }

  async function uploadAvatar(file: File) {
    setErr(""); setMsg("");
    try {
      const blob = await upload(`avatars/${user?.id || "me"}-${Date.now()}.png`, file, {
        access: "public",
        handleUploadUrl: "/api/blob/upload-token",
      });
      await api("/api/profile", { method: "PATCH", body: JSON.stringify({ avatar_url: blob.url }) });
      setMsg("头像已更新");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "头像上传失败（需配置 Vercel Blob）");
    }
  }

  if (!user) return <p className="py-12 text-center text-sm text-slate-400">加载中…（未登录请 <a href="/login" className="underline">登录</a>）</p>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">个人设置</h1>
        <p className="text-xs text-slate-400">隐私开关由本人自主管理，老师不介入展示配置</p>
      </div>

      {force && user.must_change_password && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          首次登录或更换初始密码后，请先修改密码。
        </div>
      )}
      {msg && <div className="rounded-xl bg-emerald-400/10 border border-emerald-400/30 px-4 py-2.5 text-sm text-emerald-300">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-300">{err}</div>}

      <section className="card p-5">
        <h2 className="font-bold">修改密码</h2>
        <form onSubmit={changePassword} className="mt-4 grid gap-3 sm:grid-cols-3">
          <div><label className="label">当前密码</label><input className="input" type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} required /></div>
          <div><label className="label">新密码（至少 8 位）</label><input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required /></div>
          <div className="flex items-end"><button className="btn-primary w-full" disabled={busy}>修改密码</button></div>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="font-bold">名片资料</h2>
        <form onSubmit={saveProfile} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">昵称（敏感词校验）</label><input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} /></div>
            <div><label className="label">签名（敏感词校验）</label><input className="input" value={signature} onChange={(e) => setSignature(e.target.value)} maxLength={80} /></div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="btn-ghost cursor-pointer text-xs">
              上传头像（Vercel Blob）
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} />
            </label>
            <button className="btn-primary" disabled={busy}>保存资料</button>
          </div>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="font-bold">访客可见范围</h2>
        <p className="mt-1 text-xs text-slate-400">完整学号固定不对访客公开；以下开关仅影响同学/访客视角，本人始终可见完整数据。</p>
        {!privacy ? (
          <p className="mt-4 text-sm text-slate-400">加载中…</p>
        ) : (
          <div className="mt-4 divide-y divide-white/5">
            {PRIVACY_ITEMS.map((item) => (
              <label key={item.key} className="flex cursor-pointer items-center justify-between gap-4 py-3">
                <div>
                  <div className="text-sm font-medium">{item.label}</div>
                  <div className="text-xs text-slate-400">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-amber-600"
                  checked={Boolean(privacy[item.key])}
                  onChange={(e) => toggle(item.key, e.target.checked)}
                />
              </label>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Crown, LogOut, Settings, Swords, Trophy, User, Users } from "lucide-react";
import { api } from "@/lib/client";
import type { SessionUser } from "@/lib/auth";

const NAV = [
  { href: "/", label: "首页", icon: Crown },
  { href: "/rankings", label: "首富榜", icon: Trophy },
  { href: "/pk", label: "PK榜", icon: Swords },
  { href: "/me", label: "我的主页", icon: User },
  { href: "/settings", label: "设置", icon: Settings },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    api<{ user: SessionUser | null }>("/api/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoaded(true));
  }, [pathname]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  const isStaff = user?.role === "teacher" || user?.role === "admin";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070b18]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-amber-300 via-orange-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-500/30">
              <Crown size={17} />
            </span>
            <span className="text-base text-glow">classhltv</span>
            <span className="hidden text-xs font-normal text-slate-400 sm:inline">班级成绩福布斯榜</span>
          </Link>
          <nav className="flex items-center gap-1 overflow-x-auto">
            {NAV.map((n) => {
              const active = pathname === n.href || (n.href !== "/" && pathname.startsWith(n.href));
              const Icon = n.icon;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium sm:text-sm ${
                    active ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-500/25" : "text-slate-300 hover:bg-white/10"
                  }`}
                >
                  <Icon size={14} />
                  {n.label}
                </Link>
              );
            })}
            {isStaff && (
              <Link
                href="/teacher"
                className={`flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium sm:text-sm ${
                  pathname.startsWith("/teacher") ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white" : "text-amber-300 hover:bg-amber-400/10"
                }`}
              >
                <Users size={14} />
                老师后台
              </Link>
            )}
            {loaded && user ? (
              <button onClick={logout} className="ml-1 flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-400 hover:bg-white/10 hover:text-white" title="退出登录">
                <LogOut size={14} />
                <span className="hidden sm:inline">{user.nickname || user.name}</span>
              </button>
            ) : loaded ? (
              <Link href="/login" className="btn-primary ml-1 shrink-0 !px-3 !py-1.5 text-xs">登录</Link>
            ) : null}
          </nav>
        </div>
      </header>
      {loaded && user?.must_change_password && pathname !== "/settings" && (
        <div className="bg-amber-400/10 border-b border-amber-400/30 text-amber-200 text-xs sm:text-sm px-4 py-2 text-center">
          首次登录需修改初始密码 → <Link href="/settings?force=1" className="font-semibold underline">立即修改</Link>
        </div>
      )}
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}

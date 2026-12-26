"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProfileView } from "@/components/ProfileView";
import { api } from "@/lib/client";
import type { ProfileData } from "@/lib/profile-service";

export default function MePage() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "guest">("loading");

  useEffect(() => {
    api<{ profile: ProfileData }>("/api/me")
      .then((d) => { setProfile(d.profile); setState("ok"); })
      .catch(() => setState("guest"));
  }, []);

  if (state === "loading") return <p className="py-12 text-center text-sm text-slate-400">加载中…</p>;
  if (state === "guest") {
    return (
      <div className="card mx-auto max-w-md p-10 text-center">
        <h1 className="text-lg font-bold">请先登录</h1>
        <p className="mt-1 text-sm text-slate-500">登录后查看个人成绩、段位与 PK 战绩</p>
        <Link href="/login" className="btn-primary mt-5">去登录</Link>
      </div>
    );
  }
  return <ProfileView profile={profile!} />;
}

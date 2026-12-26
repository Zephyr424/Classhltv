"use client";

import { useEffect, useState } from "react";
import { ProfileView } from "@/components/ProfileView";
import { api } from "@/lib/client";
import type { ProfileData } from "@/lib/profile-service";

export default function StudentPage({ params }: { params: { id: string } }) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ profile: ProfileData }>(`/api/students/${params.id}`)
      .then((d) => setProfile(d.profile))
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"));
  }, [params.id]);

  if (error) return <p className="py-12 text-center text-sm text-rose-600">{error}</p>;
  if (!profile) return <p className="py-12 text-center text-sm text-slate-400">加载中…</p>;
  return <ProfileView profile={profile} />;
}

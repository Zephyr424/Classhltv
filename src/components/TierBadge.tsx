import type { Tier } from "@/lib/ranks";

export function TierBadge({ tier, size = "sm" }: { tier: Tier | null | undefined; size?: "sm" | "lg" }) {
  const cls = tier ? `tier-${tier}` : "tier-none";
  return (
    <span className={`pill ${cls} ${size === "lg" ? "text-base px-3.5 py-1" : ""}`}>
      {tier === "魔王S" && <span>👑</span>}
      {tier ?? "暂无段位"}
    </span>
  );
}

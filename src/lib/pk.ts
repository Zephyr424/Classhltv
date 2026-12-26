import { TIER_RANK, type Tier } from "@/lib/ranks";

export type PkResult = "win" | "lose" | "draw" | "void";
export type AbsentRule = "lose" | "void";
export type PkMode = "post" | "pre";
export type PkStatus = "pending" | "settled" | "void";

/** 胜负只由成绩自动判定，不允许人工修改；同分判平 */
export function settlePk(
  challengerScore: number | null,
  opponentScore: number | null,
  challengerAbsent: boolean,
  opponentAbsent: boolean,
  absentRule: AbsentRule = "lose",
): PkResult {
  if (challengerAbsent && opponentAbsent) return "void";
  if (challengerAbsent) return absentRule === "void" ? "void" : "lose";
  if (opponentAbsent) return absentRule === "void" ? "void" : "win";
  if (challengerScore === null || opponentScore === null) return "void";
  if (challengerScore > opponentScore) return "win";
  if (challengerScore < opponentScore) return "lose";
  return "draw";
}

export interface PkLike {
  challenger_id: string;
  opponent_id: string;
  result: PkResult | null;
  status: PkStatus;
  challenger_tier?: Tier | null;
  opponent_tier?: Tier | null;
}

export interface PkStats {
  win: number;
  draw: number;
  lose: number;
  total: number;
  winRate: number;
  streak: number;
  upsets: number;
}

export function computePkStats(battles: PkLike[], userId: string, chronological = false): PkStats {
  const settled = battles.filter((b) => b.status === "settled" && b.result && b.result !== "void");
  const ordered = chronological ? [...settled].reverse() : settled;
  let win = 0;
  let draw = 0;
  let lose = 0;
  let upsets = 0;

  for (const b of ordered) {
    const isChallenger = b.challenger_id === userId;
    const result = b.result!;
    const mine = isChallenger ? result : result === "win" ? "lose" : result === "lose" ? "win" : "draw";
    if (mine === "win") win++;
    else if (mine === "lose") lose++;
    else draw++;

    const myTier = isChallenger ? b.challenger_tier : b.opponent_tier;
    const foeTier = isChallenger ? b.opponent_tier : b.challenger_tier;
    if (
      mine === "win" &&
      myTier &&
      foeTier &&
      TIER_RANK[myTier] < TIER_RANK[foeTier]
    ) {
      upsets++;
    }
  }
  const total = win + draw + lose;
  let streak = 0;
  for (const b of ordered) {
    const isChallenger = b.challenger_id === userId;
    const r = b.result!;
    const mine = isChallenger ? r : r === "win" ? "lose" : r === "lose" ? "win" : "draw";
    if (mine === "win") streak++;
    else break;
  }
  return {
    win,
    draw,
    lose,
    total,
    winRate: total ? Math.round((win / total) * 1000) / 10 : 0,
    streak,
    upsets,
  };
}

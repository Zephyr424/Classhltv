/** 5 档段位体系：C < B < A < S < 魔王S；按有效参与人数动态比例分配 */

export const TIERS = ["C", "B", "A", "S", "魔王S"] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_RANK: Record<Tier, number> = {
  C: 0,
  B: 1,
  A: 2,
  S: 3,
  魔王S: 4,
};

/** 47 人基准：魔王S 1-3、S 4-9、A 10-19、B 20-32、C 33-47 */
export const BASE_COUNTS: Record<Tier, number> = {
  魔王S: 3,
  S: 6,
  A: 10,
  B: 13,
  C: 15,
};
export const BASE_TOTAL = 47;
export const RULE_VERSION = "dynamic-v1";

export function allocateCounts(validCount: number): Record<Tier, number> {
  const result: Record<Tier, number> = { C: 0, B: 0, A: 0, S: 0, 魔王S: 0 };
  if (validCount <= 0) return result;
  const raw = TIERS.map((t) => (validCount * BASE_COUNTS[t]) / BASE_TOTAL);
  const floors = raw.map(Math.floor);
  let left = validCount - floors.reduce((a, b) => a + b, 0);
  const order = TIERS.map((t, i) => ({ i, frac: raw[i] - floors[i] })).sort(
    (a, b) => b.frac - a.frac || BASE_COUNTS[TIERS[b.i]] - BASE_COUNTS[TIERS[a.i]],
  );
  for (let k = 0; k < left; k++) floors[order[k % order.length].i]++;
  TIERS.forEach((t, i) => (result[t] = floors[i]));
  return result;
}

export interface RankableItem {
  id: string;
  value: number | null;
  absent?: boolean;
}

export interface RankedResult {
  id: string;
  value: number;
  rank: number; // 并列同名次，下一名次顺延（1,1,3）
  tier: Tier;
}

/**
 * 同分并列跨段位时整组归入较高段位，从最低档扣减人数；
 * 缺考/无效值不参与排名、不占段位。
 */
export function assignRanks(items: RankableItem[]): RankedResult[] {
  const valid = items.filter(
    (it): it is RankableItem & { value: number } =>
      !it.absent && it.value !== null && Number.isFinite(it.value),
  );
  if (!valid.length) return [];

  // 按分数降序分组
  const groups = new Map<number, string[]>();
  for (const it of valid) {
    const arr = groups.get(it.value) ?? [];
    arr.push(it.id);
    groups.set(it.value, arr);
  }
  const sortedValues = [...groups.keys()].sort((a, b) => b - a);

  const remaining = { ...allocateCounts(valid.length) };
  const highToLow: Tier[] = ["魔王S", "S", "A", "B", "C"];
  const out: RankedResult[] = [];
  let higherCount = 0;

  for (const value of sortedValues) {
    const ids = groups.get(value)!;
    let tier: Tier = "C";
    for (const t of highToLow) {
      if (remaining[t] > 0) {
        tier = t;
        break;
      }
    }
    remaining[tier] -= ids.length; // 允许为负：整组归入较高段位，最低档相应扣减
    const rank = higherCount + 1;
    for (const id of ids) out.push({ id, value, rank, tier });
    higherCount += ids.length;
  }
  return out;
}

export function tierLabel(tier: Tier | null | undefined): string {
  return tier ?? "暂无段位";
}

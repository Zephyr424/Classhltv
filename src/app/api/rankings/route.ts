import { handle, ok } from "@/lib/api";
import { getLeaderboardData } from "@/lib/rank-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const url = new URL(req.url);
    const examId = url.searchParams.get("examId") || "";
    const board = url.searchParams.get("board") === "subject" ? "subject" : "total";
    const subject = url.searchParams.get("subject") || "";
    if (!examId) return ok({ entries: [], examName: "" });
    const data = await getLeaderboardData(examId, board, subject);
    return ok({ data });
  });
}

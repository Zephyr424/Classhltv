import { handle, ok } from "@/lib/api";
import { getPublishedExams } from "@/lib/rank-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => ok({ exams: await getPublishedExams() }));
}

import { z } from "zod";
import { handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { confirmParseJob } from "@/lib/import-service";

export const runtime = "nodejs";
export const maxDuration = 60;

const Schema = z.object({
  jobId: z.string().uuid(),
  mapping: z.unknown().optional(),
  acknowledgedWarnings: z.boolean().default(false),
});

export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const { jobId, mapping, acknowledgedWarnings } = Schema.parse(await req.json());
    const result = await confirmParseJob(jobId, teacher, mapping, acknowledgedWarnings);
    return ok(result);
  });
}

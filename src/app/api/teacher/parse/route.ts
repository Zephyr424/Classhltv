import { z } from "zod";
import { handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { runParseJob } from "@/lib/import-service";

export const runtime = "nodejs";
export const maxDuration = 60;

const Schema = z.object({ jobId: z.string().uuid() });

export async function POST(req: Request) {
  return handle(async () => {
    await requireTeacher();
    const { jobId } = Schema.parse(await req.json());
    const job = await runParseJob(jobId);
    return ok({
      job: {
        id: job.id,
        status: job.status,
        mapping_json: job.mapping_json,
        preview_json: job.preview_json,
        error: job.error,
      },
    });
  });
}

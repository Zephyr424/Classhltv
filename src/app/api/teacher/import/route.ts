import { z } from "zod";
import { fail, handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { createParseJob, MAX_API_BODY_BYTES } from "@/lib/import-service";

export const runtime = "nodejs";
export const maxDuration = 30;

const BlobSchema = z.object({
  fileUrl: z.string().url(),
  fileName: z.string().min(1),
  examName: z.string().max(120).optional(),
  examDate: z.string().max(30).optional(),
  examId: z.string().uuid().optional(),
});

export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      const body = BlobSchema.parse(await req.json());
      const res = await createParseJob({ ...body, teacher });
      return ok({ job: publicJob(res.job), reused: res.reused });
    }

    if (!contentType.includes("multipart/form-data")) {
      return fail("请使用 multipart/form-data 上传或提交 Blob URL", 400);
    }
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return fail("缺少 Excel 文件", 400);
    if (file.size > MAX_API_BODY_BYTES) {
      return fail("文件超过 4.5 MB，请先配置 Vercel Blob 并使用客户端直传", 413);
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const res = await createParseJob({
      buffer,
      fileName: file.name,
      examName: String(form.get("examName") || "").trim() || undefined,
      examDate: String(form.get("examDate") || "").trim() || undefined,
      examId: String(form.get("examId") || "").trim() || undefined,
      teacher,
    });
    return ok({ job: publicJob(res.job), reused: res.reused });
  });
}

function publicJob(job: Awaited<ReturnType<typeof createParseJob>>["job"]) {
  return {
    id: job.id,
    exam_id: job.exam_id,
    file_name: job.file_name,
    status: job.status,
    error: job.error,
    file_hash: job.file_hash,
  };
}

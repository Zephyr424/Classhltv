import { z } from "zod";
import { handle, ok } from "@/lib/api";
import { requireTeacher } from "@/lib/auth";
import { importStudents } from "@/lib/import-service";

export const runtime = "nodejs";

const Schema = z.object({
  entries: z.array(
    z.object({
      name: z.string().min(1).max(40),
      student_no: z.string().min(1).max(40),
      nickname: z.string().max(20).optional(),
      class_name: z.string().max(40).optional(),
    }),
  ).min(1).max(200),
});

export async function POST(req: Request) {
  return handle(async () => {
    const teacher = await requireTeacher();
    const { entries } = Schema.parse(await req.json());
    const credentials = await importStudents(teacher, entries);
    return ok({ count: credentials.length, credentials });
  });
}

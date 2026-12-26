import { handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getStudentProfile } from "@/lib/profile-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    return ok({ profile: await getStudentProfile(user.id, user) });
  });
}

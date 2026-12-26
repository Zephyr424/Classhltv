import { handle, ok } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getStudentProfile } from "@/lib/profile-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const viewer = await getCurrentUser();
    return ok({ profile: await getStudentProfile(params.id, viewer) });
  });
}

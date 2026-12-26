import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { fail, handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(async () => {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return fail("未配置 Vercel Blob", 503);
    await requireUser();
    const body = (await req.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!/\.xlsx$/i.test(pathname) && !/^avatars\//.test(pathname)) {
          throw new Error("仅支持 .xlsx 成绩表或头像图片");
        }
        return {
          allowedContentTypes: pathname.endsWith(".xlsx")
            ? ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"]
            : ["image/png", "image/jpeg", "image/webp"],
          maximumSizeInBytes: 5 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(result);
  });
}

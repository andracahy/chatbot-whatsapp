import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";
import { MEDIA_DIR } from "@/lib/baileys/media";

// Stream file media milik sebuah pesan (terproteksi sesi).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { id } = await params;

  const msg = await prisma.message.findUnique({ where: { id } });
  if (!msg?.mediaPath) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const data = await readFile(path.join(MEDIA_DIR, msg.mediaPath));
    const headers: Record<string, string> = {
      "Content-Type": msg.mediaMime ?? "application/octet-stream",
      "Cache-Control": "private, max-age=31536000",
    };
    if (msg.mediaName) {
      headers["Content-Disposition"] =
        `inline; filename="${encodeURIComponent(msg.mediaName)}"`;
    }
    return new Response(new Uint8Array(data), { headers });
  } catch {
    return new Response("File hilang", { status: 404 });
  }
}

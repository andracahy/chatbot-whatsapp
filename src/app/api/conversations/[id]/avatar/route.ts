import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "@/lib/session";
import { MEDIA_DIR } from "@/lib/baileys/media";
import { getBotManager } from "@/lib/baileys/bot-manager";

export const runtime = "nodejs"; // butuh akses BotManager (socket) + fs

// Stream foto profil (avatar) ter-cache milik percakapan (terproteksi sesi).
// Cache-bust lewat query ?v=<avatarUpdatedAt> dari client.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { id } = await params;

  const conv = await prisma.conversation.findUnique({
    where: { id },
    select: { avatarPath: true },
  });
  // On-demand: bila belum ada / stale, coba ambil sekarang (best-effort).
  let avatarPath = conv?.avatarPath ?? null;
  if (!avatarPath) {
    avatarPath = await getBotManager()
      .ensureAvatar(id)
      .catch(() => null);
  }
  if (!avatarPath) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const data = await readFile(path.join(MEDIA_DIR, avatarPath));
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return new Response("File hilang", { status: 404 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";
import { toVoiceOgg } from "@/lib/baileys/audio";

export const runtime = "nodejs"; // Buffer + Baileys butuh Node runtime

const MAX = 32 * 1024 * 1024; // 32MB

// Kirim media manual dari dashboard (multipart/form-data: file, caption?).
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File wajib" }, { status: 400 });
  }
  if (file.size > MAX) {
    return NextResponse.json({ error: "File terlalu besar (maks 32MB)" }, { status: 413 });
  }
  const caption = (form?.get("caption") as string) || undefined;
  const isVoice = form?.get("ptt") === "1";
  const seconds = Number(form?.get("seconds")) || undefined;

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) {
    return NextResponse.json({ error: "Percakapan tidak ditemukan" }, { status: 404 });
  }

  let mime = file.type || "application/octet-stream";
  let buffer: Buffer = Buffer.from(await file.arrayBuffer());

  // Voice note: transcode rekaman browser (WebM/Opus) → OGG/Opus (format WA).
  // Best-effort: bila ffmpeg gagal, kirim apa adanya dgn mimetype ogg.
  if (isVoice) {
    try {
      buffer = await toVoiceOgg(buffer);
    } catch (err) {
      console.error("[voice] transcode gagal, kirim mentah:", err);
    }
    mime = "audio/ogg; codecs=opus";
  }

  try {
    await getBotManager().sendMedia(
      conv.botId,
      conv.remoteJid,
      buffer,
      mime,
      file.name,
      caption,
      isVoice ? { ptt: true, seconds } : undefined,
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengirim" },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true });
}

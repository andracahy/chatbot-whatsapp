import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";

const schema = z.object({ text: z.string().min(1).max(4096) });

// Balas manual: kirim teks via bot pemilik percakapan.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Teks tidak valid" }, { status: 400 });
  }

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) {
    return NextResponse.json(
      { error: "Percakapan tidak ditemukan" },
      { status: 404 },
    );
  }

  try {
    await getBotManager().sendText(conv.botId, conv.remoteJid, parsed.data.text);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengirim" },
      { status: 502 },
    );
  }

  // Pesan terkirim akan masuk lewat messages.upsert (fromMe) -> emit realtime.
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";

// Tandai percakapan sudah dibaca: reset unreadCount + read receipt (centang biru).
export async function PUT(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const conv = await prisma.conversation
    .update({ where: { id }, data: { unreadCount: 0 } })
    .catch(() => null);
  if (!conv) {
    return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  }

  // Read receipt best-effort ke pesan terakhir customer.
  try {
    const last = await prisma.message.findFirst({
      where: { conversationId: id, fromMe: false },
      orderBy: { timestamp: "desc" },
      select: { waMessageId: true, senderJid: true },
    });
    if (last) {
      await getBotManager().markRead(
        conv.botId,
        conv.remoteJid,
        last.waMessageId,
        conv.type === "GROUP" ? last.senderJid : undefined,
      );
    }
  } catch {
    // abaikan
  }
  return NextResponse.json({ ok: true });
}

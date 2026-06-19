import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";
import { emitMessageUpdate } from "@/lib/realtime";
import { toMessageView } from "@/lib/types";

const editSchema = z.object({ text: z.string().min(1).max(4096) });

// Ambil pesan + percakapan, validasi hanya pesan keluar (fromMe) yang boleh.
async function loadOwn(convId: string, msgId: string) {
  const msg = await prisma.message.findFirst({
    where: { id: msgId, conversationId: convId },
    include: { conversation: true },
  });
  if (!msg || !msg.fromMe) return null;
  return msg;
}

// Edit teks pesan terkirim (window WA ~15 mnt).
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; msgId: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id, msgId } = await params;

  const parsed = editSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  const msg = await loadOwn(id, msgId);
  if (!msg || msg.type !== "TEXT") {
    return NextResponse.json(
      { error: "Hanya pesan teks keluar yang bisa diedit" },
      { status: 400 },
    );
  }
  try {
    await getBotManager().editMessage(
      msg.conversation.botId,
      msg.conversation.remoteJid,
      msg.waMessageId,
      parsed.data.text,
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal" },
      { status: 502 },
    );
  }
  const updated = await prisma.message.update({
    where: { id: msgId },
    data: { text: parsed.data.text, editedAt: new Date() },
  });
  emitMessageUpdate(msg.conversation.botId, toMessageView(updated));
  return NextResponse.json({ ok: true });
}

// Tarik (revoke) pesan terkirim.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; msgId: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id, msgId } = await params;

  const msg = await loadOwn(id, msgId);
  if (!msg) {
    return NextResponse.json(
      { error: "Hanya pesan keluar yang bisa ditarik" },
      { status: 400 },
    );
  }
  try {
    await getBotManager().revokeMessage(
      msg.conversation.botId,
      msg.conversation.remoteJid,
      msg.waMessageId,
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal" },
      { status: 502 },
    );
  }
  const updated = await prisma.message.update({
    where: { id: msgId },
    data: { revoked: true, text: null },
  });
  emitMessageUpdate(msg.conversation.botId, toMessageView(updated));
  return NextResponse.json({ ok: true });
}

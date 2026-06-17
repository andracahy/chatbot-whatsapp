import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";

// Minta ulang QR / reconnect bot yang DISCONNECTED atau LOGGED_OUT.
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const bot = await prisma.bot.findUnique({ where: { id } });
  if (!bot) {
    return NextResponse.json({ error: "Bot tidak ditemukan" }, { status: 404 });
  }

  await prisma.bot.update({ where: { id }, data: { status: "CONNECTING" } });
  getBotManager()
    .connect(id)
    .catch(() => undefined);

  return NextResponse.json({ ok: true });
}

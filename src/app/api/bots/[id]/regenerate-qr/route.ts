import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";

// Paksa QR baru (teardown socket lama tanpa logout). QR dipush via Socket.IO.
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const bot = await prisma.bot.findUnique({
    where: { id },
    select: { status: true },
  });
  if (!bot) {
    return NextResponse.json({ error: "Bot tidak ditemukan" }, { status: 404 });
  }
  if (bot.status === "CONNECTED") {
    return NextResponse.json({ error: "Bot sudah terhubung" }, { status: 400 });
  }
  getBotManager().reconnectFresh(id).catch(() => undefined);
  return NextResponse.json({ ok: true });
}

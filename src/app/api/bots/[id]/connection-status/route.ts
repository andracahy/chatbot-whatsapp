import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUserId, unauthorized } from "@/lib/session";
import { getBotManager } from "@/lib/baileys/bot-manager";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await getSessionUserId())) return unauthorized();
  const { id } = await params;

  const bot = await prisma.bot.findUnique({
    where: { id },
    select: { status: true, phoneNumber: true },
  });
  if (!bot) {
    return NextResponse.json({ error: "Bot tidak ditemukan" }, { status: 404 });
  }
  return NextResponse.json({
    status: bot.status,
    phoneNumber: bot.phoneNumber,
    online: getBotManager().isOnline(id),
    canRegenerateQr: bot.status !== "CONNECTED",
  });
}
